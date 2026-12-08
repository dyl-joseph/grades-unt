"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface ShareButtonProps {
  url: string;
  compact?: boolean;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

export default function ShareButton({ url, compact = false }: ShareButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copied = status === "copied";

  const resetTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const handleCopy = useCallback(async () => {
    const link = `${window.location.origin}${url}`;
    setStatus((await copyText(link)) ? "copied" : "failed");
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setStatus("idle"), 2000);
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
