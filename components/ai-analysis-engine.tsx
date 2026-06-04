"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Brain, Loader2, Zap, Info } from "lucide-react";
import type { AIAnalysisResponse, ThreatVerdict } from "@/lib/ai-client";

interface AIAnalysisEngineProps {
  decisions: AIAnalysisResponse[];
  isAnalyzing: boolean;
  currentLog?: string;
  modelName?: string;
}

const verdictConfig: Record<
  ThreatVerdict,
  { label: string; color: string; bg: string; border: string }
> = {
  CLEAN: {
    label: "Clean",
    color: "text-[var(--glow-green)]",
    bg: "bg-[var(--glow-green)]/10",
    border: "border-[var(--glow-green)]",
  },
  SQL_INJECTION: {
    label: "SQL Injection",
    color: "text-[var(--glow-red)]",
    bg: "bg-[var(--glow-red)]/10",
    border: "border-[var(--glow-red)]",
  },
  XSS: {
    label: "XSS",
    color: "text-[var(--glow-red)]",
    bg: "bg-[var(--glow-red)]/10",
    border: "border-[var(--glow-red)]",
  },
  PATH_TRAVERSAL: {
    label: "Path Traversal",
    color: "text-[var(--glow-red)]",
    bg: "bg-[var(--glow-red)]/10",
    border: "border-[var(--glow-red)]",
  },
  COMMAND_INJECTION: {
    label: "Command Injection",
    color: "text-[var(--glow-red)]",
    bg: "bg-[var(--glow-red)]/10",
    border: "border-[var(--glow-red)]",
  },
  BRUTE_FORCE: {
    label: "Brute Force",
    color: "text-[var(--glow-amber)]",
    bg: "bg-[var(--glow-amber)]/10",
    border: "border-[var(--glow-amber)]",
  },
  SCANNER: {
    label: "Scanner",
    color: "text-[var(--glow-amber)]",
    bg: "bg-[var(--glow-amber)]/10",
    border: "border-[var(--glow-amber)]",
  },
  SUSPICIOUS: {
    label: "Suspicious",
    color: "text-[var(--glow-amber)]",
    bg: "bg-[var(--glow-amber)]/10",
    border: "border-[var(--glow-amber)]",
  },
};

const actionConfig = {
  allow: { label: "ALLOW", color: "text-[var(--glow-green)]" },
  flag: { label: "FLAG", color: "text-[var(--glow-amber)]" },
  ban: { label: "TRIGGER BAN", color: "text-[var(--glow-red)]" },
};

export function AIAnalysisEngine({
  decisions,
  isAnalyzing,
  currentLog,
  modelName,
}: AIAnalysisEngineProps) {
  const [selectedDecision, setSelectedDecision] = useState<AIAnalysisResponse | null>(null);

  return (
    <>
    <div className="flex flex-col h-full rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-bg)] overflow-hidden">
      {/* Panel header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--terminal-border)] bg-card/60 shrink-0">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-[var(--glow-cyan)]" />
          <span className="text-xs font-semibold uppercase tracking-widest text-[var(--glow-cyan)]">
            AI Analysis Engine
          </span>
        </div>
        <div className="text-[10px] text-muted-foreground">
          {modelName ? (
            <span className="text-[var(--glow-cyan)]/60">{modelName}</span>
          ) : (
            <span className="text-muted-foreground/40">not configured</span>
          )}
        </div>
      </div>

      {/* Inference indicator */}
      <div
        className={`px-3 py-2 border-b border-[var(--terminal-border)] transition-all shrink-0 ${
          isAnalyzing
            ? "bg-[var(--glow-cyan)]/5"
            : "bg-transparent"
        }`}
      >
        <div className="flex items-center gap-2">
          {isAnalyzing ? (
            <Loader2 className="w-3.5 h-3.5 text-[var(--glow-cyan)] animate-spin shrink-0" />
          ) : (
            <Zap className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0" />
          )}
          <span
            className={`text-[11px] font-mono truncate ${
              isAnalyzing ? "text-[var(--glow-cyan)]" : "text-muted-foreground/40"
            }`}
          >
            {isAnalyzing
              ? `Inferring... ${currentLog ? `"${currentLog.slice(0, 60)}${currentLog.length > 60 ? "…" : ""}"` : ""}`
              : "Idle — waiting for suspicious entries"}
          </span>
        </div>
        {isAnalyzing && (
          <div className="mt-1.5 h-0.5 rounded-full bg-[var(--glow-cyan)]/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--glow-cyan)]"
              style={{
                width: "40%",
                animation: "indeterminate-slide 1.4s ease-in-out infinite",
              }}
            />
          </div>
        )}
      </div>

      {/* Decision feed */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-2 space-y-2">
          {decisions.length === 0 && !isAnalyzing && (
            <div className="text-center text-muted-foreground/40 text-xs py-10">
              No analysis results yet.
              <br />
              Configure credentials and start the sensor.
            </div>
          )}
          {[...decisions].reverse().map((d) => {
            const vc = verdictConfig[d.verdict] ?? verdictConfig.SUSPICIOUS;
            const ac = actionConfig[d.action] ?? actionConfig.flag;
            return (
              <div
                key={d.id}
                className={`rounded border ${vc.border} ${vc.bg} p-2.5 space-y-1.5 relative`}
              >
                {/* Info button - always visible */}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    console.log("[v0] Info button clicked for analysis:", d.id);
                    setSelectedDecision(d);
                  }}
                  className="absolute top-1 right-1 h-6 w-6 hover:bg-white/20 border border-[var(--glow-cyan)]/30 hover:border-[var(--glow-cyan)]"
                  title="View detailed response"
                >
                  <Info className="w-3.5 h-3.5 text-[var(--glow-cyan)]" />
                </Button>

                {/* Verdict + action row */}
                <div className="flex items-center justify-between gap-2 flex-wrap pr-6">
                  <Badge
                    variant="outline"
                    className={`text-[10px] h-5 px-1.5 font-bold border-current ${vc.color}`}
                  >
                    {vc.label}
                  </Badge>
                  <span className={`text-[10px] font-bold tracking-widest ${ac.color}`}>
                    {ac.label}
                  </span>
                </div>

                {/* Attack type */}
                <div className="text-[11px] text-muted-foreground">
                  <span className="text-foreground/50">Type: </span>
                  <span className={vc.color}>{d.attackType}</span>
                </div>

                {/* Confidence bar */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground/60">Confidence</span>
                    <span className={vc.color}>{d.confidence}%</span>
                  </div>
                  <div className="h-1 rounded-full bg-white/5 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        d.confidence > 80
                          ? "bg-[var(--glow-red)]"
                          : d.confidence > 50
                          ? "bg-[var(--glow-amber)]"
                          : "bg-[var(--glow-green)]"
                      }`}
                      style={{ width: `${d.confidence}%` }}
                    />
                  </div>
                </div>

                {/* Latency */}
                <div className="text-[10px] text-muted-foreground/40">
                  {d.latencyMs}ms
                </div>
              </div>
            );
          })}
        </div>
      </ScrollArea>

      {/* Footer */}
      <div className="flex items-center justify-between px-3 py-1.5 border-t border-[var(--terminal-border)] bg-card/40 text-[10px] text-muted-foreground shrink-0">
        <span>{decisions.length} analyzed</span>
        <span className="text-[var(--glow-red)]">
          {decisions.filter((d) => d.action === "ban").length} bans triggered
        </span>
      </div>
    </div>

      {/* Detail Dialog */}
      <Dialog 
        open={!!selectedDecision} 
        onOpenChange={(open) => {
          console.log("[v0] Dialog open state changed:", open);
          console.log("[v0] Selected decision:", selectedDecision?.id);
          if (!open) setSelectedDecision(null);
        }}
      >
        <DialogContent className="max-w-2xl bg-[var(--terminal-bg)] border-[var(--terminal-border)]">
          <DialogHeader>
            <DialogTitle className="text-[var(--glow-cyan)] font-mono">
              AI Analysis Details
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-xs">
              Parsed response from the AI model
            </DialogDescription>
          </DialogHeader>
          
          {selectedDecision && (
            <div className="space-y-4 font-mono text-xs">
              {/* Verdict & Action */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="text-muted-foreground text-[10px] uppercase tracking-wider">Verdict</span>
                  <div className="text-[var(--glow-cyan)] text-sm font-bold">{selectedDecision.verdict}</div>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground text-[10px] uppercase tracking-wider">Action</span>
                  <div className="text-[var(--glow-amber)] text-sm font-bold uppercase">{selectedDecision.action}</div>
                </div>
              </div>

              {/* Attack Type & Confidence */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="text-muted-foreground text-[10px] uppercase tracking-wider">Attack Type</span>
                  <div className="text-foreground">{selectedDecision.attackType}</div>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground text-[10px] uppercase tracking-wider">Confidence</span>
                  <div className="text-foreground">{selectedDecision.confidence}%</div>
                </div>
              </div>

              {/* Latency */}
              <div className="space-y-1">
                <span className="text-muted-foreground text-[10px] uppercase tracking-wider">Inference Latency</span>
                <div className="text-foreground">{selectedDecision.latencyMs}ms</div>
              </div>

              {/* Raw Response */}
              <div className="space-y-1">
                <span className="text-muted-foreground text-[10px] uppercase tracking-wider">Raw AI Response</span>
                <ScrollArea className="h-48 rounded border border-[var(--terminal-border)] bg-black/20 p-3">
                  <pre className="text-[11px] text-[var(--glow-green)]/80 whitespace-pre-wrap break-all">
                    {selectedDecision.rawResponse}
                  </pre>
                </ScrollArea>
              </div>

              {/* ID */}
              <div className="space-y-1">
                <span className="text-muted-foreground text-[10px] uppercase tracking-wider">Analysis ID</span>
                <div className="text-muted-foreground/60 text-[10px] break-all">{selectedDecision.id}</div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
