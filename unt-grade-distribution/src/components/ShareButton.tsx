"use client";

import { useState, useCallback } from "react";

interface ShareButtonProps {
  url: string;
  compact?: boolean;
}

export default function ShareButton({ url, compact = false }: ShareButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copied = status === "copied";

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${url}`);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), 2000);
  }, [url]);

  return (
    <button
      onClick={handleCopy}
      className={`inline-flex select-none items-center gap-1.5 whitespace-nowrap rounded-lg border transition-all ${
        copied
          ? "border-ui-border bg-ui-selected text-ui-accent"
          : "border-ui-border bg-ui-surface text-ui-accent hover:border-ui-accent hover:text-ui-accent"
      } ${compact ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm"}`}
      title="Copy link to clipboard"
    >
      {copied ? (
        <>
          <svg className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          Copied!
        </>
      ) : (
        <>
          <svg className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          {status === "failed" ? "Copy failed" : "Share"}
        </>
      )}
    </button>
  );
}
