export const SYSTEM_THEME_SCRIPT = `document.documentElement.classList.toggle("dark", window.matchMedia("(prefers-color-scheme: dark)").matches);`;

export const THEME_TRANSITION_MS = 500;

let clearTransition: number | undefined;

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => unknown;
};

export function setDarkTheme(dark: boolean) {
  const root = document.documentElement;
  if (root.classList.contains("dark") === dark) return;

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const doc = document as ViewTransitionDocument;

  if (!reduceMotion && typeof doc.startViewTransition === "function") {
    doc.startViewTransition(async () => {
      root.classList.toggle("dark", dark);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    return;
  }

  root.classList.add("theme-switching");
  root.classList.toggle("dark", dark);
  window.clearTimeout(clearTransition);
  clearTransition = window.setTimeout(
    () => root.classList.remove("theme-switching"),
    THEME_TRANSITION_MS + 50,
  );
}
