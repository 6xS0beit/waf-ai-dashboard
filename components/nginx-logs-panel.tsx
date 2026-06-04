"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AlertCircle, FolderOpen, Pause, Play, Terminal, Crosshair } from "lucide-react";
import type { NginxLogEntry } from "@/lib/ai-client";

interface NginxLogsPanelProps {
  logs: NginxLogEntry[];
  isStreaming: boolean;
  logPath: string;
  logError?: string;
  onToggleStream: () => void;
  onPathChange: (path: string) => void;
  sensorMode?: "manual" | "auto";
  onManualAnalyze?: (entry: NginxLogEntry) => void;
  isAnalyzing?: boolean;
}

function statusColor(code: number): string {
  if (code >= 500) return "text-[var(--glow-red)]";
  if (code >= 400) return "text-[var(--glow-amber)]";
  if (code >= 300) return "text-[var(--glow-cyan)]";
  return "text-[var(--glow-green)]";
}

function methodColor(method: string): string {
  switch (method) {
    case "GET":    return "text-[var(--glow-cyan)]";
    case "POST":   return "text-[var(--glow-amber)]";
    case "PUT":    return "text-[var(--glow-green)]";
    case "DELETE": return "text-[var(--glow-red)]";
    default:       return "text-muted-foreground";
  }
}

function highlightPath(path: string, isSuspicious: boolean): React.ReactNode {
  if (!isSuspicious) {
    return <span className="text-foreground/80">{path}</span>;
  }
  const patterns = [
    /(\b(union|select|insert|update|delete|drop|exec|xp_|1=1|or\s+'1'='1|script|onerror|onload|alert\(|eval\(|base64|\/etc\/passwd|\.\.\/|cmd\.exe|\/bin\/sh)\b)/gi,
    /(['";])/g,
    /(%27|%22|%3C|%3E|%00|%0a|%0d)/gi,
  ];
  const suspicious = patterns.some((p) => p.test(path));
  if (suspicious) {
    return (
      <span className="text-[var(--glow-amber)] bg-[var(--glow-amber)]/10 px-0.5 rounded">
        {path}
      </span>
    );
  }
  return <span className="text-foreground/80">{path}</span>;
}

export function NginxLogsPanel({
  logs,
  isStreaming,
  logPath,
  logError,
  onToggleStream,
  onPathChange,
  sensorMode = "manual",
  onManualAnalyze,
  isAnalyzing = false,
}: NginxLogsPanelProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [editingPath, setEditingPath] = useState(false);
  const [draftPath, setDraftPath] = useState(logPath);

  // Sync draft when logPath prop changes externally
  useEffect(() => {
    setDraftPath(logPath);
  }, [logPath]);

  useEffect(() => {
    if (autoScroll && isStreaming) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, autoScroll, isStreaming]);

  function commitPath() {
    const trimmed = draftPath.trim();
    if (trimmed && trimmed !== logPath) {
      onPathChange(trimmed);
    }
    setEditingPath(false);
  }

  return (
    <div className="flex flex-col h-full rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-bg)] overflow-hidden">
      {/* Panel header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--terminal-border)] bg-card/60 shrink-0 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-4 h-4 text-[var(--glow-green)] shrink-0" />
          <span className="text-xs font-semibold uppercase tracking-widest text-[var(--glow-green)] shrink-0">
            Nginx
          </span>
          {editingPath ? (
            <Input
              autoFocus
              value={draftPath}
              onChange={(e) => setDraftPath(e.target.value)}
              onBlur={commitPath}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitPath();
                if (e.key === "Escape") {
                  setDraftPath(logPath);
                  setEditingPath(false);
                }
              }}
              className="h-5 text-[11px] font-mono bg-transparent border-0 border-b border-[var(--glow-green)]/50 rounded-none focus-visible:ring-0 px-0 text-[var(--glow-cyan)] min-w-0 w-full"
            />
          ) : (
            <button
              onClick={() => setEditingPath(true)}
              title="Click to change log file path"
              className="flex items-center gap-1 min-w-0 group"
            >
              <span className="text-[11px] text-muted-foreground truncate group-hover:text-[var(--glow-cyan)] transition-colors">
                {logPath}
              </span>
              <FolderOpen className="w-3 h-3 text-muted-foreground/40 group-hover:text-[var(--glow-cyan)] shrink-0 transition-colors" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isStreaming && !logError && (
            <span className="flex items-center gap-1 text-xs text-[var(--glow-green)]">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--glow-green)] glow-dot-green" />
              LIVE
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            onClick={() => {
              setAutoScroll((p) => !p);
              onToggleStream();
            }}
          >
            {isStreaming ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </Button>
        </div>
      </div>

      {/* Error banner */}
      {logError && (
        <div className="flex items-start gap-2 px-3 py-2 bg-[var(--glow-red)]/10 border-b border-[var(--glow-red)]/30 text-[11px] text-[var(--glow-red)]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span className="break-all">{logError}</span>
        </div>
      )}

      {/* Terminal body */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3 space-y-0.5 font-mono text-[11px] leading-5">
          {logs.length === 0 && (
            <div className="text-muted-foreground text-center py-8 space-y-1">
              <p>
                {isStreaming
                  ? "Tailing log file — waiting for new entries..."
                  : "Press Play to start reading the log file."}
              </p>
              <p className="text-[10px] text-muted-foreground/50">
                {logPath}
              </p>
              <span className="terminal-cursor text-[var(--glow-green)]">_</span>
            </div>
          )}
          {/* Column Headers */}
          {logs.length > 0 && (
            <div className="flex flex-wrap gap-x-2 gap-y-0 items-baseline px-1 pb-1 border-b border-[var(--terminal-border)]/50 sticky top-0 bg-[var(--terminal-bg)] z-10">
              <span className="text-[var(--glow-green)]/80 text-[10px] font-bold uppercase tracking-wider w-[130px] shrink-0">
                Date
              </span>
              <span className="text-[var(--glow-green)]/80 text-[10px] font-bold uppercase tracking-wider w-[110px] shrink-0">
                IP
              </span>
              <span className="text-[var(--glow-green)]/80 text-[10px] font-bold uppercase tracking-wider w-12 shrink-0">
                Method
              </span>
              <span className="text-[var(--glow-green)]/80 text-[10px] font-bold uppercase tracking-wider flex-1 min-w-0">
                Resource
              </span>
              <span className="text-[var(--glow-green)]/80 text-[10px] font-bold uppercase tracking-wider shrink-0">
                HTTP Status
              </span>
            </div>
          )}
          {logs.map((entry) => (
            <div
              key={entry.id}
              className={`flex flex-wrap gap-x-2 gap-y-0 items-baseline hover:bg-white/5 px-1 rounded transition-colors ${
                entry.isSuspicious
                  ? "bg-[var(--glow-amber)]/5 border-l-2 border-[var(--glow-amber)] pl-2"
                  : ""
              }`}
            >
              <span className="text-muted-foreground/60 text-[10px] w-[130px] shrink-0 truncate">
                {entry.timestamp}
              </span>
              <span className="text-[var(--glow-cyan)]/80 w-[110px] shrink-0 truncate">
                {entry.ip}
              </span>
              <span className={`font-bold w-12 shrink-0 ${methodColor(entry.method)}`}>
                {entry.method}
              </span>
              <span className="flex-1 min-w-0 truncate">
                {highlightPath(entry.path, entry.isSuspicious ?? false)}
              </span>
              <span className={`shrink-0 ${statusColor(entry.statusCode)}`}>
                {entry.statusCode}
              </span>
              {entry.isSuspicious && sensorMode === "manual" && onManualAnalyze && (
                <button
                  onClick={() => onManualAnalyze(entry)}
                  disabled={isAnalyzing}
                  title="Send this log entry to the AI for analysis"
                  className="flex items-center gap-0.5 text-[9px] text-[var(--glow-cyan)] border border-[var(--glow-cyan)]/40 px-1 rounded shrink-0 hover:bg-[var(--glow-cyan)]/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Crosshair className="w-2.5 h-2.5" />
                  Analyze
                </button>
              )}
              {entry.isSuspicious && sensorMode === "auto" && (
                <span className="text-[9px] text-[var(--glow-amber)] border border-[var(--glow-amber)]/40 px-1 rounded shrink-0">
                  SUSPICIOUS
                </span>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* Footer stats */}
      <div className="flex items-center justify-between px-3 py-1.5 border-t border-[var(--terminal-border)] bg-card/40 text-[10px] text-muted-foreground shrink-0">
        <span>{logs.length} entries</span>
        <span className="text-[var(--glow-amber)]">
          {logs.filter((l) => l.isSuspicious).length} suspicious
        </span>
      </div>
    </div>
  );
}

