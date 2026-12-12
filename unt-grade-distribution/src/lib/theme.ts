import { flushSync } from "react-dom";

export const THEME_TRANSITION_MS = 500;

const listeners = new Set<() => void>();

export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isDarkTheme() {
  return document.documentElement.classList.contains("dark");
}

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  for (const listener of listeners) listener();
}

let clearTransition: number | undefined;
let latestRequest = 0;

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => unknown;
};

export function setDarkTheme(dark: boolean) {
  const request = ++latestRequest;
  const root = document.documentElement;
  if (root.classList.contains("dark") === dark) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as ViewTransitionDocument;

  if (!reduceMotion && typeof doc.startViewTransition === "function") {
    doc.startViewTransition(() => {
      if (request === latestRequest) flushSync(() => applyTheme(dark));
    });
    return;
  }

  root.classList.add("theme-switching");
  applyTheme(dark);
  window.clearTimeout(clearTransition);
  clearTransition = window.setTimeout(
    () => root.classList.remove("theme-switching"),
    THEME_TRANSITION_MS + 50,
  );
}
