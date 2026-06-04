import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import type { NginxLogEntry } from "@/lib/ai-client";

// ── Nginx combined log format regex ──────────────────────────────────────────
// Example: 127.0.0.1 - frank [10/Oct/2000:13:55:36 -0700] "GET /index.html HTTP/1.1" 200 2326 "http://ref.er/" "Mozilla/5.0"
const COMBINED_RE =
  /^(\S+)\s+\S+\s+\S+\s+\[([^\]]+)\]\s+"(\S+)\s+(\S+)\s+\S+"\s+(\d{3})\s+(\d+|-)\s+"([^"]*)"\s+"([^"]*)"/;

// Common log format (no referrer/UA)
const COMMON_RE =
  /^(\S+)\s+\S+\s+\S+\s+\[([^\]]+)\]\s+"(\S+)\s+(\S+)\s+\S+"\s+(\d{3})\s+(\d+|-)/;

// ── Heuristic suspicious detection ───────────────────────────────────────────
const SUSPICIOUS_PATTERNS = [
  /union[\s+]+select/i,
  /or[\s+]+'?1'?\s*=\s*'?1/i,
  /('\s*(;|--|\|\|))/,
  /(%27|%22|%3C|%3E|%00|%0a|%0d)/i,
  /<script[\s>]/i,
  /javascript:/i,
  /onerror\s*=/i,
  /onload\s*=/i,
  /eval\s*\(/i,
  /base64_decode/i,
  /\.\.\/|\.\.%2[fF]/,
  /\/etc\/passwd/i,
  /\/bin\/sh|cmd\.exe/i,
  /wp-admin|phpmy|xmlrpc\.php/i,
  /\bexec\s*\(/i,
  /sleep\s*\(\d/i,
  /benchmark\s*\(/i,
  /\bload_file\b/i,
  /\binto\s+outfile\b/i,
];

function isSuspiciousPath(path: string, ua: string): boolean {
  return SUSPICIOUS_PATTERNS.some((re) => re.test(path) || re.test(ua));
}

function parseNginxLine(line: string): Omit<NginxLogEntry, "id"> | null {
  const combined = COMBINED_RE.exec(line);
  if (combined) {
    const [, ip, ts, method, path, status, size, , ua] = combined;
    return {
      timestamp: ts,
      ip,
      method,
      path,
      statusCode: parseInt(status, 10),
      userAgent: ua,
      size: size === "-" ? 0 : parseInt(size, 10),
      isSuspicious: isSuspiciousPath(path, ua),
    };
  }

  const common = COMMON_RE.exec(line);
  if (common) {
    const [, ip, ts, method, path, status, size] = common;
    return {
      timestamp: ts,
      ip,
      method,
      path,
      statusCode: parseInt(status, 10),
      userAgent: "",
      size: size === "-" ? 0 : parseInt(size, 10),
      isSuspicious: isSuspiciousPath(path, ""),
    };
  }

  return null;
}

/**
 * GET /api/logs?path=/var/log/nginx/access.log&offset=0
 *
 * Reads new bytes from `path` starting at `offset` (byte position).
 * Returns parsed log entries + the new byte offset to continue from.
 * This implements an efficient tail-follow without reading the whole file.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const logPath = searchParams.get("path");
  const offset = parseInt(searchParams.get("offset") ?? "0", 10);

  if (!logPath) {
    return NextResponse.json(
      { error: "Missing required query param: path" },
      { status: 400 }
    );
  }

  // Security: only allow absolute paths to log files; reject path traversal
  const normalized = logPath.replace(/\.\./g, "");
  if (!normalized.startsWith("/")) {
    return NextResponse.json(
      { error: "path must be an absolute path" },
      { status: 400 }
    );
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(normalized);
  } catch {
    return NextResponse.json(
      { error: `File not found or not accessible: ${normalized}` },
      { status: 404 }
    );
  }

  const fileSize = stat.size;

  // If file was rotated (smaller than last offset), reset to 0
  const readFrom = offset > fileSize ? 0 : offset;
  const bytesToRead = fileSize - readFrom;

  const entries: NginxLogEntry[] = [];

  if (bytesToRead > 0) {
    // Read only new bytes since last poll
    const fd = fs.openSync(normalized, "r");
    const buf = Buffer.alloc(bytesToRead);
    fs.readSync(fd, buf, 0, bytesToRead, readFrom);
    fs.closeSync(fd);

    const chunk = buf.toString("utf8");
    const lines = chunk.split("\n");

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parsed = parseNginxLine(trimmed);
      if (parsed) {
        entries.push({ id: crypto.randomUUID(), ...parsed });
      }
    }
  }

  return NextResponse.json({ entries, offset: fileSize });
}
