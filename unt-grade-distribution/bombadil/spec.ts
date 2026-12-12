import { always } from "@antithesishq/bombadil";
import { actions, extract, weighted } from "@antithesishq/bombadil/browser";
import { defaultActions } from "@antithesishq/bombadil/browser/defaults";
import { clicks } from "@antithesishq/bombadil/browser/defaults/actions";
export * from "@antithesishq/bombadil/browser/defaults/properties";

const emptySearch = extract(({ document }) =>
  document.querySelector<HTMLInputElement>('input[type="text"]:focus')?.value === ""
);
const queries = actions(() =>
  ["CSCE1100", "MATH1200", "Fixture, Ada", "Fixture, Nora", "missing"].map(
    (Regexp) => ({ TypeText: { text: { Regexp } } })
  )
).when(emptySearch);

const suggestions = clicks.filter(action => {
  if (typeof action === "string" || !("Click" in action)) return false;
  const target = action.Click.fingerprint;
  return target.role === "option" || /CSCE|MATH|Fixture/.test(target.textContent ?? "");
});

export const explore = weighted([
  [1, "Wait"],
  [4, defaultActions],
  [6, queries],
  [6, suggestions],
]);

const page = extract(({ document }) => ({
  error: document.querySelector('main [role="alert"], nav [role="alert"]')?.textContent ||
    Array.from(document.querySelectorAll("button")).find(b => b.textContent === "Go Home")?.textContent || null,
  saved: document.querySelector('nav a[href="/cart"]')?.getAttribute("aria-label") ?? "",
  heading: document.querySelector("main h1")?.textContent ?? "",
  items: document.querySelectorAll('button[aria-label="Remove saved course"]').length,
  terms: Array.from(document.querySelectorAll("fieldset"), group =>
    Array.from(group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'), box => box.checked)
  ),
  comparisons: Array.from(document.querySelectorAll('section:has(input[aria-label$="side search"]) h3 + p'), summary => ({
    title: summary.previousElementSibling?.textContent ?? "",
    text: summary.textContent,
  })),
  gpas: Array.from(document.querySelectorAll('[aria-label^="Average GPA: "]'), badge =>
    badge.getAttribute("aria-label")!.slice("Average GPA: ".length)
  ),
}));

export const noLoadErrors = always(() => page.current.error === null);
export const savedCountMatchesCart = always(() => {
  const { heading, items, saved } = page.current;
  if (heading !== "Saved Courses" && heading !== "No saved courses yet") return true;
  return (items === 0) === (heading === "No saved courses yet") &&
    saved.startsWith(`Saved courses with ${items} item`);
});
export const allSemestersMatchesSelection = always(() =>
  page.current.terms.every(([all, ...terms]) => !terms.length || all === terms.every(Boolean))
);
export const validGradeAverages = always(() =>
  page.current.gpas.every(gpa => gpa === "N/A" || /^(?:[0-3]\.\d{2}|4\.00)$/.test(gpa))
);

const grades = new Map([
  ["CSCE 1100 — Verification Algorithms", { sections: 2, students: 8, gpa: "3.13" }],
  ["MATH 1200 — Verification Algebra", { sections: 1, students: 2, gpa: "2.00" }],
  ["Ada Fixture", { sections: 2, students: 6, gpa: "3.17" }],
  ["Nora Fixture", { sections: 1, students: 4, gpa: "2.50" }],
]);

export const overallGpa = always(() => {
  const expected = grades.get(page.current.heading);
  return !expected || page.current.gpas[0] === expected.gpa;
});

export const correctComparisons = always(() =>
  page.current.comparisons.every(({ title, text }) => {
    const expected = grades.get(title);
    return expected !== undefined && text ===
      `${expected.sections} sections · ${expected.students} students · GPA ${expected.gpa}`;
  })
);
