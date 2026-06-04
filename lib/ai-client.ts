
export interface AICredentials {
  baseUrl: string;
  apiKey: string;
  modelName: string;
  maxTokens: number;
  useMaxTokens: boolean;
}

export interface AIAnalysisRequest {
  prompt: string;
  credentials: AICredentials;
}

export interface AIAnalysisResponse {
  id: string;
  verdict: ThreatVerdict;
  confidence: number; // 0-100
  attackType: string;
  action: "allow" | "flag" | "ban";
  rawResponse: string;
  latencyMs: number;
}

export type ThreatVerdict =
  | "CLEAN"
  | "SQL_INJECTION"
  | "XSS"
  | "PATH_TRAVERSAL"
  | "COMMAND_INJECTION"
  | "BRUTE_FORCE"
  | "SCANNER"
  | "SUSPICIOUS";

export interface NginxLogEntry {
  id: string;
  timestamp: string;
  ip: string;
  method: string;
  path: string;
  statusCode: number;
  userAgent: string;
  size: number;
  isSuspicious?: boolean;
}

export interface BlocklistEntry {
  id: string;
  ip: string;
  attackType: string;
  timestamp: string;
  status: "banned" | "pending" | "unbanned";
  confidence: number;
}

/**
 * Sends a log entry to the AI model for threat analysis.
 * Uses the provided credentials to authenticate against your local/remote endpoint.
 */
export async function analyzeLogWithAI(
  request: AIAnalysisRequest
): Promise<AIAnalysisResponse> {
  const { prompt, credentials } = request;
  const startTime = Date.now();

  const systemPrompt = `You are a cybersecurity WAF analysis engine. 
Analyze the following HTTP request log entry and respond with a JSON object containing:
- verdict: one of CLEAN, SQL_INJECTION, XSS, PATH_TRAVERSAL, COMMAND_INJECTION, BRUTE_FORCE, SCANNER, SUSPICIOUS
- confidence: integer 0-100
- attackType: short human-readable label
- action: one of allow, flag, ban
Only respond with valid JSON, no explanation.`;

  const response = await fetch(credentials.baseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credentials.apiKey}`,
    },
    body: JSON.stringify({
      model: credentials.modelName,
      messages: [
        {
          role: "user",
          content: `${systemPrompt}\n\nLog entry: ${prompt}`,
        },
      ],
      max_tokens: credentials.maxTokens,
      temperature: 1.0,
      top_p: 0.95,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `AI endpoint returned ${response.status}: ${errorText}`
    );
  }

  const data = await response.json();
  const latencyMs = Date.now() - startTime;

  // Extract text from chat completions response shape
  const rawText: string =
    data?.choices?.[0]?.message?.content ??
    data?.choices?.[0]?.text ??
    data?.response ??
    "";

  let parsed: Partial<AIAnalysisResponse> = {};
  try {
    // Strip markdown code fences if model wraps JSON
    const jsonStr = rawText.replace(/```json?\n?/g, "").replace(/```/g, "").trim();
    parsed = JSON.parse(jsonStr);
  } catch {
    // If response is malformed, treat as suspicious
    parsed = {
      verdict: "SUSPICIOUS",
      confidence: 50,
      attackType: "Parse Error",
      action: "flag",
    };
  }

  return {
    id: crypto.randomUUID(),
    verdict: (parsed.verdict as ThreatVerdict) ?? "SUSPICIOUS",
    confidence: parsed.confidence ?? 50,
    attackType: parsed.attackType ?? "Unknown",
    action: parsed.action ?? "flag",
    rawResponse: rawText,
    latencyMs,
  };
}

/**
 * Tests connectivity to the AI endpoint by sending a minimal probe request.
 */
export async function testAIConnection(
  credentials: AICredentials
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const startTime = Date.now();
  try {
    const response = await fetch(credentials.baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${credentials.apiKey}`,
      },
      body: JSON.stringify({
        model: credentials.modelName,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
        temperature: 1.0,
        top_p: 0.95,
      }),
    });

    const latencyMs = Date.now() - startTime;

    if (!response.ok) {
      const text = await response.text();
      return {
        ok: false,
        latencyMs,
        error: `HTTP ${response.status}: ${text.slice(0, 200)}`,
      };
    }

    return { ok: true, latencyMs };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startTime,
      error: err instanceof Error ? err.message : "Unknown network error",
    };
  }
}
