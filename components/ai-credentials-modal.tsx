"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import {
  Cpu,
  Eye,
  EyeOff,
  FlaskConical,
  Loader2,
  Save,
  Settings2,
  CheckCircle2,
  XCircle,
  FolderOpen,
} from "lucide-react";
import type { AICredentials } from "@/lib/ai-client";

interface AICredentialsModalProps {
  credentials: AICredentials;
  onSave: (creds: AICredentials) => void;
}

export function AICredentialsModal({ credentials, onSave }: AICredentialsModalProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<AICredentials>({
    ...credentials,
    useMaxTokens: credentials.useMaxTokens ?? true,
  });
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    latencyMs: number;
    error?: string;
  } | null>(null);

  function handleChange<K extends keyof AICredentials>(
    key: K,
    value: AICredentials[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setTestResult(null);
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      // Call server-side proxy to avoid CORS restrictions in the browser
      const res = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credentials: form }),
      });
      const result = await res.json();
      setTestResult(result);
      if (result.ok) {
        toast({
          title: "Connection successful",
          description: `Endpoint responded in ${result.latencyMs}ms.`,
        });
      } else {
        toast({
          title: "Connection failed",
          description: result.error ?? "Unknown error",
          variant: "destructive",
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      setTestResult({ ok: false, latencyMs: 0, error: msg });
      toast({
        title: "Connection failed",
        description: msg,
        variant: "destructive",
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    setLoading(true);
    try {
      // Save to backend file
      const res = await fetch("/api/credentials/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      if (!res.ok) {
        const { error } = await res.json();
        throw new Error(error ?? `HTTP ${res.status}`);
      }

      const { path } = await res.json();

      // Update parent state
      onSave(form);
      setOpen(false);
      toast({
        title: "Credentials saved",
        description: `Saved to ${path}`,
      });
    } catch (err) {
      toast({
        title: "Failed to save credentials",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleLoad() {
    setLoading(true);
    try {
      const res = await fetch("/api/credentials/load");

      if (!res.ok) {
        const { error } = await res.json();
        throw new Error(error ?? `HTTP ${res.status}`);
      }

      const { credentials: loaded, savedAt } = await res.json();
      setForm({ ...loaded, useMaxTokens: loaded.useMaxTokens ?? true });
      setTestResult(null);
      toast({
        title: "Credentials loaded",
        description: `Loaded from AI Models/AI-model-auth (saved ${new Date(
          savedAt
        ).toLocaleString()})`,
      });
    } catch (err) {
      toast({
        title: "Failed to load credentials",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 border-border/60 text-muted-foreground hover:border-[var(--glow-cyan)] hover:text-[var(--glow-cyan)] text-xs h-7"
        >
          <Settings2 className="w-3.5 h-3.5" />
          Configure AI
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-lg bg-card border-[var(--terminal-border)] text-foreground font-mono">
        <DialogHeader className="pb-0">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-7 h-7 rounded border border-[var(--glow-cyan)]/40 bg-[var(--glow-cyan)]/10 flex items-center justify-center">
              <Cpu className="w-4 h-4 text-[var(--glow-cyan)]" />
            </div>
            <DialogTitle className="text-sm text-foreground tracking-wide">
              AI Model Provider Credentials
            </DialogTitle>
          </div>
          <DialogDescription className="text-[11px] text-muted-foreground leading-relaxed">
            Configure your local or remote AI endpoint. Compatible with any OpenAI-style API
            (Ollama, LM Studio, vLLM, etc.). Credentials are stored in your browser session only.
          </DialogDescription>
        </DialogHeader>

        <Separator className="bg-border/40" />

        <div className="space-y-4 py-1">
          {/* API Base URL */}
          <div className="space-y-1.5">
            <Label htmlFor="baseUrl" className="text-[11px] text-muted-foreground uppercase tracking-widest">
              API Base URL
            </Label>
            <Input
              id="baseUrl"
              value={form.baseUrl}
              onChange={(e) => handleChange("baseUrl", e.target.value)}
              placeholder="http://localhost:11434/v1/completions"
              className="font-mono text-xs bg-[var(--terminal-bg)] border-border/60 focus:border-[var(--glow-cyan)] h-8 placeholder:text-muted-foreground/30"
            />
            <p className="text-[10px] text-muted-foreground/50">
              e.g. http://your-vm-ip:port/v1/completions or /api/generate
            </p>
          </div>

          {/* API Key */}
          <div className="space-y-1.5">
            <Label htmlFor="apiKey" className="text-[11px] text-muted-foreground uppercase tracking-widest">
              API Key / Bearer Token
            </Label>
            <div className="relative">
              <Input
                id="apiKey"
                type={showKey ? "text" : "password"}
                value={form.apiKey}
                onChange={(e) => handleChange("apiKey", e.target.value)}
                placeholder="sk-... or ollama (leave blank if not required)"
                className="font-mono text-xs bg-[var(--terminal-bg)] border-border/60 focus:border-[var(--glow-cyan)] h-8 pr-8 placeholder:text-muted-foreground/30"
              />
              <button
                type="button"
                onClick={() => setShowKey((p) => !p)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-muted-foreground transition-colors"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Model Name */}
          <div className="space-y-1.5">
            <Label htmlFor="modelName" className="text-[11px] text-muted-foreground uppercase tracking-widest">
              Model Name
            </Label>
            <Input
              id="modelName"
              value={form.modelName}
              onChange={(e) => handleChange("modelName", e.target.value)}
              placeholder="qwen2.5-coder:7b or openai/gpt-4o-mini"
              className="font-mono text-xs bg-[var(--terminal-bg)] border-border/60 focus:border-[var(--glow-cyan)] h-8 placeholder:text-muted-foreground/30"
            />
          </div>

          {/* Max Tokens */}
          <div className="space-y-1.5">
            <Label htmlFor="maxTokens" className="text-[11px] text-muted-foreground uppercase tracking-widest">
              Max Tokens
            </Label>
            <div className="flex items-center gap-3">
              <Input
                id="maxTokens"
                type="number"
                min={1}
                max={4096}
                value={form.maxTokens}
                disabled={!form.useMaxTokens}
                onChange={(e) => handleChange("maxTokens", parseInt(e.target.value) || 100)}
                className="font-mono text-xs bg-[var(--terminal-bg)] border-border/60 focus:border-[var(--glow-cyan)] h-8 w-32 disabled:opacity-40 disabled:cursor-not-allowed"
              />
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.useMaxTokens}
                  onChange={(e) => handleChange("useMaxTokens", e.target.checked)}
                  className="w-3.5 h-3.5 accent-[var(--glow-cyan)] cursor-pointer"
                />
                <span className="text-[11px] text-muted-foreground">Enable</span>
              </label>
            </div>
            <p className="text-[10px] text-muted-foreground/50">
              Uncheck to omit max_tokens from the request (some models require this)
            </p>
          </div>

          {/* Test result indicator */}
          {testResult && (
            <div
              className={`flex items-center gap-2 text-[11px] p-2 rounded border ${
                testResult.ok
                  ? "bg-[var(--glow-green)]/10 border-[var(--glow-green)]/40 text-[var(--glow-green)]"
                  : "bg-[var(--glow-red)]/10 border-[var(--glow-red)]/40 text-[var(--glow-red)]"
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {testResult.ok
                  ? `Connected — ${testResult.latencyMs}ms`
                  : testResult.error ?? "Connection failed"}
              </span>
            </div>
          )}
        </div>

        <Separator className="bg-border/40" />

        {/* Action buttons */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleLoad}
              disabled={loading || testing}
              className="gap-1.5 border-border/60 text-muted-foreground hover:border-[var(--glow-amber)] hover:text-[var(--glow-amber)] text-xs h-7"
            >
              {loading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <FolderOpen className="w-3 h-3" />
              )}
              Load
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleTestConnection}
              disabled={testing || loading || !form.baseUrl}
              className="gap-1.5 border-border/60 text-muted-foreground hover:border-[var(--glow-cyan)] hover:text-[var(--glow-cyan)] text-xs h-7"
            >
              {testing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <FlaskConical className="w-3 h-3" />
              )}
              Test
            </Button>
          </div>

          <Button
            size="sm"
            onClick={handleSave}
            disabled={loading || testing || !form.baseUrl || !form.modelName}
            className="gap-1.5 bg-[var(--glow-green)]/20 border border-[var(--glow-green)]/50 text-[var(--glow-green)] hover:bg-[var(--glow-green)]/30 text-xs h-7"
          >
            {loading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Save className="w-3 h-3" />
            )}
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
