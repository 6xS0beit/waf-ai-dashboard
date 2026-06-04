"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { NginxLogsPanel } from "@/components/nginx-logs-panel";
import { AIAnalysisEngine } from "@/components/ai-analysis-engine";
import { Fail2banBlocklist } from "@/components/fail2ban-blocklist";
import { AICredentialsModal } from "@/components/ai-credentials-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toaster } from "@/components/ui/toaster";
import { useToast } from "@/hooks/use-toast";
import {
  Activity,
  Ban,
  Send,
  ShieldAlert,
  BarChart3,
  Zap,
  Hand,
} from "lucide-react";
import type {
  AICredentials,
  AIAnalysisResponse,
  BlocklistEntry,
  NginxLogEntry,
} from "@/lib/ai-client";

const DEFAULT_CREDS: AICredentials = {
  baseUrl: "",
  apiKey: "",
  modelName: "",
  maxTokens: 100,
  useMaxTokens: true,
};

const DEFAULT_LOG_PATH = "/var/log/nginx/access.log";
const MAX_LOGS = 500;
const MAX_DECISIONS = 50;
const POLL_INTERVAL_MS = 2000;

// Browser-compatible UUID generator (crypto.randomUUID not available in all contexts)
function generateUUID(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function Dashboard() {
  const { toast } = useToast();

  const [credentials, setCredentials] = useState<AICredentials>(DEFAULT_CREDS);
  const [logPath, setLogPath] = useState(DEFAULT_LOG_PATH);
  const [logs, setLogs] = useState<NginxLogEntry[]>([]);
  const [decisions, setDecisions] = useState<AIAnalysisResponse[]>([]);
  const [blocklist, setBlocklist] = useState<BlocklistEntry[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  // "manual" = user picks a single log and sends it manually
  // "auto"   = sensor sends each suspicious log individually, one at a time
  const [sensorMode, setSensorMode] = useState<"manual" | "auto">("manual");
  const sensorModeRef = useRef<"manual" | "auto">("manual");
  useEffect(() => { sensorModeRef.current = sensorMode; }, [sensorMode]);
  const [currentAnalysisLog, setCurrentAnalysisLog] = useState<string>();
  const [testPayload, setTestPayload] = useState("");
  const [logError, setLogError] = useState<string>();

  const streamIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const offsetRef = useRef<number>(0);
  const analysisQueueRef = useRef<NginxLogEntry[]>([]);
  const isAnalyzingRef = useRef(false);

  const credentialsRef = useRef<AICredentials>(credentials);
  useEffect(() => {
    credentialsRef.current = credentials;
  }, [credentials]);

  // ── AI analysis queue processor ──────────────────────────────────────────
  const processQueue = useCallback(async (creds: AICredentials) => {
    if (isAnalyzingRef.current) return;
    if (analysisQueueRef.current.length === 0) return;

    isAnalyzingRef.current = true;
    setIsAnalyzing(true);

    const entry = analysisQueueRef.current.shift()!;
    setCurrentAnalysisLog(`${entry.method} ${entry.path}`);

    try {
      // Call server-side proxy to avoid CORS — the Next.js API route forwards
      // the request to the external AI endpoint from the server, not the browser.
      const analysisRes = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Truncate UA to 120 chars — long UAs add no analytical value and
          // can overflow the model context or corrupt the SSE stream.
          prompt: `${entry.method} ${entry.path} | IP: ${entry.ip} | Status: ${entry.statusCode} | UA: ${(entry.userAgent ?? "").slice(0, 120)}`,
          credentials: creds,
        }),
      });

      if (!analysisRes.ok) {
        const { error } = await analysisRes.json();
        throw new Error(error ?? `HTTP ${analysisRes.status}`);
      }

      const result: AIAnalysisResponse = await analysisRes.json();

      setDecisions((prev) => {
        const next = [result, ...prev];
        return next.length > MAX_DECISIONS ? next.slice(0, MAX_DECISIONS) : next;
      });

      // Save analysis to disk
      try {
        await fetch("/api/analysis/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ logEntry: entry, analysis: result }),
        });
      } catch {
        // Non-fatal — don't block the UI
      }

      if (result.action === "ban") {
        const banEntry: BlocklistEntry = {
          id: generateUUID(),
          ip: entry.ip,
          attackType: result.attackType,
          timestamp: new Date().toISOString().replace("T", " ").slice(0, 19),
          status: "banned",
          confidence: result.confidence,
        };
        setBlocklist((prev) => [banEntry, ...prev]);
        toast({
          title: `IP Banned: ${entry.ip}`,
          description: `${result.attackType} — ${result.confidence}% confidence`,
          variant: "destructive",
        });
      }
    } catch {
      // silently skip on network error to avoid spamming
    } finally {
      isAnalyzingRef.current = false;
      setIsAnalyzing(false);
      setCurrentAnalysisLog(undefined);
      if (analysisQueueRef.current.length > 0) {
        processQueue(creds);
      }
    }
  }, [toast]);

  // ── Log file polling ──────────────────────────────────────────────────────
  const pollLogs = useCallback(async (path: string) => {
    try {
      const res = await fetch(
        `/api/logs?path=${encodeURIComponent(path)}&offset=${offsetRef.current}`
      );
      if (!res.ok) {
        const { error } = await res.json();
        setLogError(error ?? `HTTP ${res.status}`);
        return;
      }
      setLogError(undefined);
      const { entries, offset } = (await res.json()) as {
        entries: NginxLogEntry[];
        offset: number;
      };
      offsetRef.current = offset;

      if (entries.length === 0) return;

      setLogs((prev) => {
        const next = [...prev, ...entries];
        return next.length > MAX_LOGS ? next.slice(-MAX_LOGS) : next;
      });

      const creds = credentialsRef.current;
      // In Auto mode, enqueue each suspicious log individually — one at a time.
      // In Manual mode, the user picks which log to send via the UI.
      if (sensorModeRef.current === "auto" && creds.baseUrl && creds.modelName) {
        const suspicious = entries.filter((e) => e.isSuspicious);
        if (suspicious.length > 0) {
          analysisQueueRef.current.push(...suspicious);
          processQueue(creds);
        }
      }
    } catch (err) {
      setLogError(
        err instanceof Error ? err.message : "Failed to reach log API"
      );
    }
  }, [processQueue]);

  const logPathRef = useRef(logPath);
  useEffect(() => {
    logPathRef.current = logPath;
  }, [logPath]);

  const startStream = useCallback(() => {
    if (streamIntervalRef.current) return;
    // Immediately poll once, then on interval
    pollLogs(logPathRef.current);
    streamIntervalRef.current = setInterval(() => {
      pollLogs(logPathRef.current);
    }, POLL_INTERVAL_MS);
  }, [pollLogs]);

  const stopStream = useCallback(() => {
    if (streamIntervalRef.current) {
      clearInterval(streamIntervalRef.current);
      streamIntervalRef.current = null;
    }
  }, []);

  const toggleStream = useCallback(() => {
    setIsStreaming((prev) => {
      if (prev) {
        stopStream();
      } else {
        startStream();
      }
      return !prev;
    });
  }, [startStream, stopStream]);

  // When path changes while streaming, reset offset and restart
  const handlePathChange = useCallback((newPath: string) => {
    setLogPath(newPath);
    logPathRef.current = newPath;
    offsetRef.current = 0;
    setLogs([]);
    setLogError(undefined);
    if (streamIntervalRef.current) {
      stopStream();
      // restart with new path immediately
      setTimeout(() => {
        pollLogs(newPath);
        streamIntervalRef.current = setInterval(() => {
          pollLogs(newPath);
        }, POLL_INTERVAL_MS);
      }, 0);
    }
  }, [stopStream, pollLogs]);

  // Cleanup on unmount
  useEffect(() => {
    return () => { stopStream(); };
  }, [stopStream]);

  // ── Manual test payload ──────────────────────────────────────────────────
  async function handleTestPayload() {
    if (!testPayload.trim()) return;
    const entry: NginxLogEntry = {
      id: generateUUID(),
      timestamp: new Date().toISOString().replace("T", " ").slice(0, 19),
      ip: "127.0.0.1",
      method: "GET",
      path: testPayload.trim(),
      statusCode: 200,
      userAgent: "ManualTest/1.0",
      size: 0,
      isSuspicious: true,
    };
    setLogs((prev) => {
      const next = [...prev, entry];
      return next.length > MAX_LOGS ? next.slice(-MAX_LOGS) : next;
    });

    if (credentials.baseUrl && credentials.modelName) {
      analysisQueueRef.current.push(entry);
      processQueue(credentials);
    } else {
      toast({
        title: "No AI credentials configured",
        description: 'Open "Configure AI" to set your endpoint first.',
        variant: "destructive",
      });
    }
    setTestPayload("");
  }

  // ── Manual log analysis (Manual mode) ───────────────────────────────────
  function handleManualAnalyze(entry: NginxLogEntry) {
    if (!credentials.baseUrl || !credentials.modelName) {
      toast({
        title: "No AI credentials configured",
        description: 'Open "Configure AI" to set your endpoint first.',
        variant: "destructive",
      });
      return;
    }
    analysisQueueRef.current.push(entry);
    processQueue(credentials);
  }

  // ── Unban ────────────────────────────────────────────────────────────────
  function handleUnban(id: string) {
    setBlocklist((prev) =>
      prev.map((e) => (e.id === id ? { ...e, status: "unbanned" as const } : e))
    );
  }

  // ── Stats ────────────────────────────────────────────────────────────────
  const totalAnalyzed = decisions.length;
  const activeThreats = decisions.filter((d) => d.verdict !== "CLEAN").length;
  const ipsBanned = blocklist.filter((e) => e.status === "banned").length;
  const credConfigured = !!credentials.baseUrl && !!credentials.modelName;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Toaster />

      {/* ── Top Navigation / Status Bar ───────────────────────────────────── */}
      <header className="shrink-0 border-b border-border/60 bg-card/80 backdrop-blur-sm sticky top-0 z-20">
        <div className="flex items-center justify-between px-4 h-12 gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[var(--glow-green)]" />
            <span className="text-sm font-bold tracking-widest uppercase text-[var(--glow-green)]">
              WAF Console
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-3">
            {[
              { label: "Nginx Sensor", active: isStreaming },
              { label: "AI Engine", active: credConfigured },
              { label: "Fail2ban", active: ipsBanned > 0 || credConfigured },
            ].map((s) => (
              <div key={s.label} className="flex items-center gap-1.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.active
                    ? "bg-[var(--glow-green)] glow-dot-green"
                    : "bg-muted-foreground/40"
                    }`}
                />
                <span className="text-[11px] text-muted-foreground tracking-wide">
                  {s.label}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <AICredentialsModal credentials={credentials} onSave={setCredentials} />

            {/* Manual / Auto mode toggle */}
            <div className="flex items-center rounded-md border border-border/60 overflow-hidden h-7">
              <button
                onClick={() => setSensorMode("manual")}
                className={`flex items-center gap-1 px-2 h-full text-[11px] transition-colors ${sensorMode === "manual"
                    ? "bg-[var(--glow-cyan)]/20 text-[var(--glow-cyan)]"
                    : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                <Hand className="w-3 h-3" />
                Manual
              </button>
              <div className="w-px h-full bg-border/60" />
              <button
                onClick={() => setSensorMode("auto")}
                className={`flex items-center gap-1 px-2 h-full text-[11px] transition-colors ${sensorMode === "auto"
                    ? "bg-[var(--glow-amber)]/20 text-[var(--glow-amber)]"
                    : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                <Zap className="w-3 h-3" />
                Auto
              </button>
            </div>

            <Button
              size="sm"
              onClick={toggleStream}
              className={`h-7 text-xs gap-1.5 ${isStreaming
                ? "bg-[var(--glow-red)]/20 border border-[var(--glow-red)]/50 text-[var(--glow-red)] hover:bg-[var(--glow-red)]/30"
                : "bg-[var(--glow-green)]/20 border border-[var(--glow-green)]/50 text-[var(--glow-green)] hover:bg-[var(--glow-green)]/30"
                }`}
            >
              <Activity className="w-3 h-3" />
              {isStreaming ? "Stop Sensor" : "Start Sensor"}
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col gap-4 p-4 min-h-0">
        {/* ── Stats row ───────────────────────────────────────────────────── */}
        <div className="grid grid-cols-3 gap-3 shrink-0">
          {[
            {
              label: "Total Logs Analyzed",
              value: totalAnalyzed.toLocaleString(),
              icon: BarChart3,
              color: "var(--glow-cyan)",
            },
            {
              label: "Active Threats Detected",
              value: activeThreats.toLocaleString(),
              icon: ShieldAlert,
              color: "var(--glow-amber)",
            },
            {
              label: "IPs Banned (Fail2ban)",
              value: ipsBanned.toLocaleString(),
              icon: Ban,
              color: "var(--glow-red)",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg border border-border/60 bg-card p-3 flex items-center gap-3"
            >
              <div
                className="w-8 h-8 rounded flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: `color-mix(in oklch, ${stat.color} 15%, transparent)`,
                  border: `1px solid color-mix(in oklch, ${stat.color} 40%, transparent)`,
                }}
              >
                <stat.icon className="w-4 h-4" style={{ color: stat.color }} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest truncate">
                  {stat.label}
                </p>
                <p
                  className="text-xl font-bold leading-none mt-0.5"
                  style={{ color: stat.color }}
                >
                  {stat.value}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Test payload bar ────────────────────────────────────────────── */}
        <div className="shrink-0 flex items-center gap-2 rounded-lg border border-border/60 bg-card px-3 py-2">
          <span className="text-[11px] text-muted-foreground uppercase tracking-widest shrink-0">
            Test Payload
          </span>
          <span className="text-muted-foreground/40 text-xs shrink-0">$</span>
          <Input
            value={testPayload}
            onChange={(e) => setTestPayload(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleTestPayload()}
            placeholder="/index.php?id=1' OR '1'='1 — press Enter or Send"
            className="flex-1 font-mono text-xs bg-transparent border-0 focus-visible:ring-0 h-7 px-0 placeholder:text-muted-foreground/20 text-[var(--glow-amber)]"
          />
          <Button
            size="sm"
            onClick={handleTestPayload}
            disabled={!testPayload.trim()}
            className="h-7 text-xs gap-1.5 bg-[var(--glow-amber)]/15 border border-[var(--glow-amber)]/40 text-[var(--glow-amber)] hover:bg-[var(--glow-amber)]/25 shrink-0"
          >
            <Send className="w-3 h-3" />
            Send
          </Button>
        </div>

        {/* ── 3-panel grid ───────────────────────────────────────────────── */}
        <div
          className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-3"
          style={{ minHeight: "480px" }}
        >
          <NginxLogsPanel
            logs={logs}
            isStreaming={isStreaming}
            logPath={logPath}
            logError={logError}
            onToggleStream={toggleStream}
            onPathChange={handlePathChange}
            sensorMode={sensorMode}
            onManualAnalyze={handleManualAnalyze}
            isAnalyzing={isAnalyzing}
          />
          <AIAnalysisEngine
            decisions={decisions}
            isAnalyzing={isAnalyzing}
            currentLog={currentAnalysisLog}
            modelName={credentials.modelName || undefined}
          />
          <Fail2banBlocklist entries={blocklist} onUnban={handleUnban} />
        </div>
      </main>
    </div>
  );
}

