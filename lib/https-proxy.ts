/**
 * Shared proxy helper for server-side AI calls.
 *
 * Shells out to curl, writing the JSON payload to a temp file and passing
 * it with `-d @<file>`. This lets curl know the exact Content-Length upfront,
 * avoiding the stdin truncation bug where `-d @-` would cut the body at ~97
 * chars because curl sent the request before stdin was fully drained.
 */

import { spawn } from "child_process";
import { writeFileSync, unlinkSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

export interface ProxyResponse {
  status: number;
  body: string;
}

export async function httpsPost(
  url: string,
  apiKey: string,
  body: object,
  timeoutMs = 120_000
): Promise<ProxyResponse> {
  const payload = JSON.stringify(body);
  const maxTimeSec = Math.ceil(timeoutMs / 1000);
  const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpIn = join(tmpdir(), `waf-in-${uid}.json`);
  const tmpOut = join(tmpdir(), `waf-out-${uid}.txt`);

  // Write payload to a temp file so curl knows the exact byte length
  // and sends the correct Content-Length header without any truncation.
  writeFileSync(tmpIn, payload, "utf-8");

  try {
    const { exitCode, stderr } = await new Promise<{ exitCode: number; stderr: string }>(
      (resolve, reject) => {
        let stderr = "";
        const args = [
          "-s",
          url,
          "-H", `Authorization: Bearer ${apiKey}`,
          "-H", "Content-Type: application/json",
          "--max-time", String(maxTimeSec),
          "--connect-timeout", "20",
          "-d", `@${tmpIn}`,   // read body from temp file — exact size known
          "-o", tmpOut,        // write response body to separate temp file
        ];


        const proc = spawn("curl", args);
        proc.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
        proc.on("error", (e) => reject(new Error(`curl spawn failed: ${e.message}`)));
        proc.on("close", (code) => resolve({ exitCode: code ?? 0, stderr }));
      }
    );

    // Non-fatal exit codes: 0 = ok, 28 = timeout, 56 = SSE stream closed by server
    const nonFatal = [0, 28, 56];

    let responseBody = "";
    try {
      responseBody = readFileSync(tmpOut, "utf-8");
    } catch {
      // Output file missing = curl never wrote anything
    }

    if (!nonFatal.includes(exitCode) && !responseBody.trim()) {
      throw new Error(`curl exited with code ${exitCode}${stderr ? `: ${stderr.trim()}` : ""}`);
    }

    // Detect error responses — SSE streams always start with "data:"
    let httpStatus = 200;
    if (responseBody.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(responseBody.trim());
        if (parsed?.error || parsed?.detail) httpStatus = 400;
      } catch { /* partial body — keep 200 */ }
    }

    return { status: httpStatus, body: responseBody };
  } finally {
    try { unlinkSync(tmpIn); } catch { /* ignore */ }
    try { unlinkSync(tmpOut); } catch { /* ignore */ }
  }
}

