"use client";

import { useRef, useState } from "react";

interface ShareButtonProps {
  url: string;
  compact?: boolean;
}

function copyWithTextarea(value: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = value;
  document.body.appendChild(textarea);
  try {
    textarea.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

export default function ShareButton({ url, compact = false }: ShareButtonProps) {
  const [copyResult, setCopyResult] = useState<{ url: string; copied: boolean }>();
  const latestAttempt = useRef(0);
  const copied = copyResult?.url === url ? copyResult.copied : undefined;

  async function handleCopy() {
    const attempt = ++latestAttempt.current;
    const fullUrl = `${window.location.origin}${url}`;
    let success = true;
    try {
      await navigator.clipboard.writeText(fullUrl);
    } catch {
      if (attempt !== latestAttempt.current) return;
      success = copyWithTextarea(fullUrl);
    }
    if (attempt === latestAttempt.current) setCopyResult({ url, copied: success });
  }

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
        <svg aria-hidden="true" className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      ) : (
        <svg aria-hidden="true" className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>
      )}
      <span aria-live="polite">{copied === undefined ? "Share" : copied ? "Copied!" : "Copy failed"}</span>
    </button>
  );
}
