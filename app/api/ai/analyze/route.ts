import { NextRequest, NextResponse } from "next/server";
import { httpsPost } from "@/lib/https-proxy";

// Allow this route up to 120 seconds (Vercel/Next.js default is 60s)
export const maxDuration = 120;

// Keep this as short as possible — the model server enforces a strict
// per-request body size limit (~543 bytes total JSON payload).
const SYSTEM_PROMPT = `WAF. Reply ONLY with JSON: {"verdict":"CLEAN|SQL_INJECTION|XSS|PATH_TRAVERSAL|COMMAND_INJECTION|BRUTE_FORCE|SCANNER|SUSPICIOUS","confidence":0-100,"attackType":"label","action":"allow|flag|ban"}`;

export async function POST(request: NextRequest) {
  try {
    const { prompt, credentials } = await request.json();

    if (!credentials?.baseUrl || !credentials?.modelName) {
      return NextResponse.json(
        { error: "Missing baseUrl or modelName in credentials" },
        { status: 400 }
      );
    }

    const startTime = Date.now();

    // Sanitise the prompt:
    // 1. Strip ASCII control characters (null bytes, BEL, BS, etc.) except \t \n \r
    // 2. Replace literal backslashes that would corrupt JSON string serialisation
    // eslint-disable-next-line no-control-regex
    const safePrompt = (prompt as string)
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ")  // strip control chars
      .replace(/\\/g, "")                                    // remove backslashes
      .trim();

    const requestBody: Record<string, unknown> = {
      model: credentials.modelName,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user",   content: safePrompt },
      ],
      temperature: 1.0,
      top_p: 0.95,
    };

    if (credentials.useMaxTokens) {
      requestBody.max_tokens = credentials.maxTokens ?? 200;
    }

    const upstream = await httpsPost(credentials.baseUrl, credentials.apiKey ?? "", requestBody, 120_000);

    const latencyMs = Date.now() - startTime;

    if (upstream.status >= 400) {
      return NextResponse.json(
        { error: `AI endpoint returned ${upstream.status}: ${upstream.body.slice(0, 300)}` },
        { status: 502 }
      );
    }

    let rawBody = upstream.body.trim();
    let rawText = "";

    if (rawBody.startsWith("data:")) {
      // SSE streaming format — reassemble by concatenating all delta content pieces
      const lines = rawBody.split("\n");
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const chunk = line.slice(5).trim();
        if (!chunk || chunk === "[DONE]") continue;
        try {
          const parsed = JSON.parse(chunk);
          const delta: string =
            parsed?.choices?.[0]?.delta?.content ??
            parsed?.choices?.[0]?.message?.content ??
            "";
          if (delta) rawText += delta;
        } catch {
          // malformed chunk — skip
        }
      }

    } else {
      // Non-streaming — parse the full JSON body normally
      if (!rawBody) {
        return NextResponse.json(
          { error: "AI endpoint returned an empty body. Ensure the model name is correct." },
          { status: 502 }
        );
      }
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(rawBody);
      } catch {
        return NextResponse.json(
          { error: `Invalid JSON from AI endpoint: ${rawBody.slice(0, 200)}` },
          { status: 502 }
        );
      }
      rawText =
        (data?.choices as Record<string, unknown>[])?.[0]?.message?.content as string ??
        (data?.choices as Record<string, unknown>[])?.[0]?.text as string ??
        data?.response as string ??
        "";
    }

    if (!rawText.trim()) {
      return NextResponse.json(
        { error: "AI model returned an empty response. Check the model name and prompt." },
        { status: 502 }
      );
    }

    let parsed: Record<string, unknown> = {};
    try {
      const jsonStr = rawText
        .replace(/```json?\n?/g, "")
        .replace(/```/g, "")
        .trim();
      parsed = JSON.parse(jsonStr);
    } catch {
      parsed = {
        verdict: "SUSPICIOUS",
        confidence: 50,
        attackType: "Parse Error",
        action: "flag",
      };
    }

    // Generate UUID server-side (always available in Node)
    const id = crypto.randomUUID();

    return NextResponse.json({
      id,
      verdict: parsed.verdict ?? "SUSPICIOUS",
      confidence: parsed.confidence ?? 50,
      attackType: parsed.attackType ?? "Unknown",
      action: parsed.action ?? "flag",
      rawResponse: rawText,
      latencyMs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 }
    );
  }
}
