import { always } from "@antithesishq/bombadil";
import { actions, extract, weighted } from "@antithesishq/bombadil/browser";
import { defaultActions } from "@antithesishq/bombadil/browser/defaults";
import { clicks, lastAction } from "@antithesishq/bombadil/browser/defaults/actions";
export * from "@antithesishq/bombadil/browser/defaults/properties";

const emptySearch = extract(({ document }) =>
  document.querySelector<HTMLInputElement>('input[type="text"]:focus')?.value === ""
);
const queries = actions(() =>
  ["CSCE1100", "MATH1200", "MUSI1300", "Studio", "Lee Example", "Fixture", "Nora Fixture", "Fixture, Ada", "CSCE 1101", "missing"].map(
    (Regexp) => ({ TypeText: { text: { Regexp } } })
  )
).when(emptySearch);

const suggestions = clicks.filter(action => {
  if (typeof action === "string" || !("Click" in action)) return false;
  const target = action.Click.fingerprint;
  return target.role === "option" || /CSCE|MATH|MUSI|ART 1400|Fixture|Example/.test(target.textContent ?? "");
});

const keyboard = actions(() => [38, 40, 13, 27].map(code => ({ PressKey: { code } })))
  .when(extract(({ document }) => !!document.querySelector('[role="combobox"]:focus[aria-expanded="true"]')));

const noResults = actions(() => [13, 27].map(code => ({ PressKey: { code } })))
  .when(extract(({ document }) => !!document.querySelector('.course-search:focus-within [role="status"]')));

const controls = clicks.filter(action => {
  if (typeof action === "string" || !("Click" in action)) return false;
  const target = action.Click.fingerprint;
  return target.inputType === "checkbox" ||
    /bookmark|share|compare|courses|professors|clear|download pdf/i.test(target.accessibleName ?? target.textContent ?? "");
});

const start = extract(({ window, document }) => ({
  path: window.location.pathname,
  focused: !!document.querySelector("input:focus"),
  searching: !!document.querySelector('input:focus[aria-busy="true"]'),
  ready: !!document.querySelector("main h1") && !!document.querySelector('nav button[aria-label^="Switch to"]'),
}));

const openingClick = clicks.filter(action => {
  if (!start.current.ready || typeof action === "string" || !("Click" in action)) return false;
  const target = action.Click.fingerprint;
  const label = target.accessibleName ?? target.textContent ?? "";
  const path = start.current.path;
  if (path === "/") return target.role === "combobox";
  if (path === "/cart") return /Browse Courses|Remove saved course|Download PDF/.test(label);
  if (path === "/search") return target.href?.startsWith("/course/") ?? false;
  if (path === "/compare") return /Courses|Professors|side search/.test(label);
  if (path === "/encrypted-demo") return label === "Search token";
  if (path.startsWith("/course/")) return /Save bookmark|Remove bookmark/.test(label);
  if (path.startsWith("/instructor/")) return target.inputType === "checkbox" || target.href?.startsWith("/compare") === true;
  return label.startsWith("Switch to");
});

const randomActions = weighted([
  [5, controls],
  [4, keyboard],
  [4, noResults],
  [1, "Wait"],
  [4, defaultActions],
  [6, queries],
  [6, suggestions],
]);

export const explore = weighted([
  [1, randomActions.when(() => start.current.ready)],
  [10, openingClick.when(() => !start.current.focused && (lastAction.current === null || lastAction.current === "Wait"))],
  [10, actions(() => ["Wait"]).when(() => !start.current.ready || start.current.searching)],
]);

const page = extract(({ document }) => ({
  error: document.querySelector('nav [role="alert"], main .course-search [role="alert"], .compare-page [role="alert"]')?.textContent ||
    document.querySelector<HTMLElement>("main")?.innerText.match(/Course not found|Instructor not found|Failed to decrypt|Too many course data requests/)?.[0] ||
    Array.from(document.querySelectorAll("button")).find(b => b.textContent === "Go Home")?.textContent || null,
  saved: document.querySelector('nav a[href="/cart"]')?.getAttribute("aria-label") ?? "",
  heading: document.querySelector("main h1")?.textContent ?? "",
  items: document.querySelectorAll('button[aria-label="Remove saved course"]').length,
  terms: Array.from(document.querySelectorAll("fieldset"), group =>
    Array.from(group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'), box => box.checked)
  ),
  gpas: Array.from(document.querySelectorAll('[aria-label^="Average GPA: "]'), badge =>
    badge.getAttribute("aria-label")!.slice("Average GPA: ".length)
  ),
}));

export const noLoadErrors = always(() => page.current.error === null);
export const savedCountMatchesCart = always(() => {
  const { heading, items, saved } = page.current;
  if (heading !== "Saved Courses" && heading !== "No saved courses yet") return true;
  return (items === 0) === (heading === "No saved courses yet") &&
    saved === `Saved courses with ${items} item${items === 1 ? "" : "s"}`;
});
export const allSemestersMatchesSelection = always(() =>
  page.current.terms.every(([all, ...terms]) => !terms.length || all === terms.every(Boolean))
);
export const validGradeAverages = always(() =>
  page.current.gpas.every(gpa => gpa === "N/A" || /^(?:[0-3]\.\d{2}|4\.00)$/.test(gpa))
);

const theme = extract(({ document }) => ({
  dark: document.documentElement.classList.contains("dark"),
  toggle: document.querySelector('nav button[aria-label^="Switch to"]')?.getAttribute("aria-label") ?? null,
}));

export const themeControlMatchesPage = always(() =>
  theme.current.toggle === null || theme.current.toggle === (theme.current.dark ? "Switch to light mode" : "Switch to dark mode")
);

const search = extract(({ document }) =>
  Array.from(document.querySelectorAll('[role="combobox"]'), input => {
    const list = document.getElementById(input.getAttribute("aria-controls") ?? "");
    const options = Array.from(list?.querySelectorAll('[role="option"]') ?? []);
    return {
      expanded: input.getAttribute("aria-expanded") === "true",
      focused: document.activeElement === input,
      active: input.getAttribute("aria-activedescendant"),
      selected: options.filter(option => option.getAttribute("aria-selected") === "true").map(option => option.id),
      labels: options.map(option => option.textContent.trim()),
    };
  })
);

export const searchSelection = always(() => search.current.every(({ expanded, focused, active, selected, labels }) =>
  (!expanded || focused) && expanded === (labels.length > 0) && labels.every(Boolean) && new Set(labels).size === labels.length &&
  (active === null ? selected.length === 0 : selected.length === 1 && selected[0] === active)
));

const panels = extract(({ document }) => Array.from(document.querySelectorAll(".compare-page section"), side => ({
  pressed: Array.from(side.querySelectorAll('button[aria-pressed="true"]'), button => button.textContent),
  heading: side.querySelector("h2")?.textContent ?? "",
  summary: side.querySelector("h3")?.textContent ?? "",
})));

export const compareModes = always(() => panels.current.every(({ pressed, heading, summary }) =>
  pressed.length === 1 && heading === "Compare " + pressed[0].toLowerCase() &&
  (!summary || summary.includes(" — ") === (pressed[0] === "Courses"))
));
