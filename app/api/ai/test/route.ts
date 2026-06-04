import { NextRequest, NextResponse } from "next/server";
import { httpsPost } from "@/lib/https-proxy";

export async function POST(request: NextRequest) {
  try {
    const { credentials } = await request.json();

    if (!credentials?.baseUrl || !credentials?.modelName) {
      return NextResponse.json(
        { ok: false, latencyMs: 0, error: "Missing baseUrl or modelName" },
        { status: 400 }
      );
    }

    const startTime = Date.now();

    const testBody: Record<string, unknown> = {
      model: credentials.modelName,
      messages: [{ role: "user", content: "ping" }],
      temperature: 1.0,
      top_p: 0.95,
    };

    if (credentials.useMaxTokens) {
      testBody.max_tokens = 1;
    }

    const result = await httpsPost(credentials.baseUrl, credentials.apiKey ?? "", testBody);

    const latencyMs = Date.now() - startTime;

    if (result.status >= 400) {
      return NextResponse.json({
        ok: false,
        latencyMs,
        error: `HTTP ${result.status}: ${result.body.slice(0, 300)}`,
      });
    }

    return NextResponse.json({ ok: true, latencyMs });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      latencyMs: 0,
      error: err instanceof Error ? err.message : "Unknown network error",
    });
  }
}
