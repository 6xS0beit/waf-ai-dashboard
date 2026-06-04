"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Shield, ShieldOff, Unlock } from "lucide-react";
import type { BlocklistEntry } from "@/lib/ai-client";

interface Fail2banBlocklistProps {
  entries: BlocklistEntry[];
  onUnban: (id: string) => void;
}

const statusBadge: Record<
  BlocklistEntry["status"],
  { label: string; color: string; border: string }
> = {
  banned: {
    label: "BANNED",
    color: "text-[var(--glow-red)]",
    border: "border-[var(--glow-red)]",
  },
  pending: {
    label: "PENDING",
    color: "text-[var(--glow-amber)]",
    border: "border-[var(--glow-amber)]",
  },
  unbanned: {
    label: "UNBANNED",
    color: "text-muted-foreground",
    border: "border-border",
  },
};

export function Fail2banBlocklist({ entries, onUnban }: Fail2banBlocklistProps) {
  const bannedCount = entries.filter((e) => e.status === "banned").length;

  return (
    <div className="flex flex-col h-full rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-bg)] overflow-hidden">
      {/* Panel header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--terminal-border)] bg-card/60 shrink-0">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[var(--glow-red)]" />
          <span className="text-xs font-semibold uppercase tracking-widest text-[var(--glow-red)]">
            Fail2ban Blocklist
          </span>
        </div>
        <span className="text-[10px] text-muted-foreground">
          /var/log/ai_malicious_ips.log
        </span>
      </div>

      {/* Column headers */}
      <div className="grid grid-cols-[1fr_1fr_1fr_80px_56px] gap-x-2 px-3 py-1.5 border-b border-[var(--terminal-border)] bg-card/40 text-[10px] text-muted-foreground/60 uppercase tracking-widest shrink-0">
        <span>Malicious IP</span>
        <span>Attack Type</span>
        <span>Timestamp</span>
        <span>Status</span>
        <span className="text-right">Action</span>
      </div>

      {/* Blocklist rows */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="divide-y divide-border/30">
          {entries.length === 0 && (
            <div className="text-center text-muted-foreground/40 text-xs py-10">
              No IPs in blocklist.
              <br />
              Bans triggered by AI engine will appear here.
            </div>
          )}
          {entries.map((entry) => {
            const sb = statusBadge[entry.status];
            return (
              <div
                key={entry.id}
                className={`grid grid-cols-[1fr_1fr_1fr_80px_56px] gap-x-2 items-center px-3 py-2 text-[11px] font-mono hover:bg-white/5 transition-colors ${
                  entry.status === "unbanned" ? "opacity-40" : ""
                }`}
              >
                {/* IP */}
                <span
                  className={`${
                    entry.status === "banned"
                      ? "text-[var(--glow-red)]"
                      : "text-muted-foreground"
                  } flex items-center gap-1.5`}
                >
                  {entry.status === "banned" ? (
                    <ShieldOff className="w-3 h-3 shrink-0" />
                  ) : (
                    <Shield className="w-3 h-3 shrink-0 text-muted-foreground/40" />
                  )}
                  {entry.ip}
                </span>

                {/* Attack type */}
                <span className="text-[var(--glow-amber)] truncate">
                  {entry.attackType}
                </span>

                {/* Timestamp */}
                <span className="text-muted-foreground/60 text-[10px]">
                  {entry.timestamp}
                </span>

                {/* Status badge */}
                <Badge
                  variant="outline"
                  className={`text-[9px] h-4 px-1 font-bold border-current ${sb.color} ${sb.border} w-fit`}
                >
                  {sb.label}
                </Badge>

                {/* Unban button */}
                <div className="flex justify-end">
                  {entry.status === "banned" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onUnban(entry.id)}
                      className="h-5 text-[9px] px-1.5 border-border/50 text-muted-foreground hover:border-[var(--glow-amber)] hover:text-[var(--glow-amber)] gap-1"
                    >
                      <Unlock className="w-2.5 h-2.5" />
                      Unban
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </ScrollArea>

      {/* Footer */}
      <div className="flex items-center justify-between px-3 py-1.5 border-t border-[var(--terminal-border)] bg-card/40 text-[10px] text-muted-foreground shrink-0">
        <span>{entries.length} total entries</span>
        <span className="text-[var(--glow-red)]">{bannedCount} active bans</span>
      </div>
    </div>
  );
}
