import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";

const algorithms = "CSCE 1100 — Verification Algorithms";
const algebra = "MATH 1200 — Verification Algebra";
const ensemble = "MUSI 1300 — Verification Ensemble";
const studio = "ART 1400 — Verification Studio";

function count(n: number, label: string) {
  return `${n} ${label}${n === 1 ? "" : "s"}`;
}

const spring = "4.5/5 overall 6.0/7 challenge 3 responses";
const fall = "3.5/5 overall 1 response";
const evaluations = new Map([
  [algorithms, "4.3/5 overall 6.0/7 challenge 4 responses"],
  ["Ada Fixture", spring],
  ["Nora Fixture", fall],
]);

const sections = [
  { id: "001", course: algorithms, instructor: "Ada Fixture", term: "Spring 2026", students: 4, letters: 4, points: 15, spot: spring },
  { id: "002", course: algorithms, instructor: "Nora Fixture", term: "Fall 2025", students: 4, letters: 4, points: 10, spot: fall },
  { id: "003", course: algebra, instructor: "Ada Fixture", term: "Fall 2025", students: 2, letters: 2, points: 4 },
  { id: "004", course: ensemble, instructor: "Lee Example", term: "Summer 2025", students: 4, letters: 0, points: 0 },
  { id: "005", course: studio, instructor: "Lee Example", term: "Spring 2026", students: 1, letters: 1, points: 1 },
];

const grades = new Map<string, typeof sections>();
for (const row of sections) {
  for (const title of [row.course, row.instructor]) {
    grades.set(title, [...(grades.get(title) ?? []), row]);
  }
}

function totals(rows: typeof sections) {
  const students = rows.reduce((sum, row) => sum + row.students, 0);
  const letters = rows.reduce((sum, row) => sum + row.letters, 0);
  const points = rows.reduce((sum, row) => sum + row.points, 0);
  return { students, gpa: letters ? (points / letters).toFixed(2) : "N/A" };
}

const detail = extract(({ document, window }) => {
  const heading = document.querySelector("main h1");
  const distribution = Array.from(document.querySelectorAll("main h2"))
    .find(h => h.textContent === "Grade Distribution")?.nextElementSibling;
  const selected = (suffix: string) => Array.from(
    document.querySelectorAll<HTMLInputElement>(`fieldset[id$="${suffix}"] input:checked`),
    input => input.closest("label")?.textContent.trim() ?? ""
  ).filter(label => label !== "All semesters");
  const spot = (element: Element | null | undefined) => Array.from(
    element?.querySelectorAll(".spot-rating > span") ?? [], span => span.textContent.trim()
  ).join(" ");
  return {
    path: window.location.pathname,
    title: heading?.textContent ?? "",
    overall: heading?.parentElement?.querySelector(".gpa-value")?.textContent ?? "",
    spot: spot(heading?.parentElement),
    counts: Array.from(heading?.parentElement?.querySelectorAll("span") ?? [], span => span.textContent),
    distribution: selected("-distribution-semester"),
    distributionGpa: distribution?.querySelector(".gpa-value")?.textContent ?? "",
    distributionCount: distribution?.textContent.match(/(\d+) sections?/)?.[1] ?? "",
    summary: selected("-summary-semesters"),
    filters: Array.from(document.querySelectorAll("main fieldset"), fieldset =>
      Array.from(fieldset.querySelectorAll("label"), label => label.textContent.trim())
    ),
    cards: Array.from(document.querySelectorAll("main .section-card"), card => ({
      id: card.textContent.match(/Section (\d+)/)?.[1] ?? "",
      term: card.querySelector(".semester-label")?.textContent ?? "",
      spot: spot(card),
      instructor: card.querySelector("a")?.textContent ?? "",
      link: card.querySelector("a")?.getAttribute("href") ?? "",
      students: Array.from(card.children).find(child => /^\d+ students?$/.test(child.textContent))?.textContent ?? "",
      gpa: card.querySelector(".gpa-value")?.textContent ?? "",
    })),
  };
});

function instructorPath(name: string) {
  return "/instructor/" + encodeURIComponent(name.split(" ").reverse().join(","));
}

export const correctGradePage = always(() => {
  const { path, title, distributionGpa, cards } = detail.current;
  if (!distributionGpa && !cards.length) return true;
  const rows = grades.get(title);
  if (!rows) return false;
  return path === (rows[0].course === title
    ? "/course/" + title.split(" — ")[0].replace(" ", "/")
    : instructorPath(title));
});

export const semesterChoices = always(() => {
  const { title, filters } = detail.current;
  const rows = grades.get(title);
  if (!rows) return true;
  const terms = new Set(rows.map(row => row.term));
  return filters.length === 2 && filters.every(([all, ...options]) =>
    all === "All semesters" && options.length === terms.size && [...terms].every(term => options.includes(term))
  );
});

export const studentEvaluations = always(() => {
  const { title, spot, cards } = detail.current;
  const rows = grades.get(title);
  if (!rows) return true;
  const expected = evaluations.get(title);
  return spot === (expected ? `Student evaluations ${expected}` : "") && cards.every(card => {
    const rating = rows.find(row => row.id === card.id)?.spot;
    return card.spot === (rating ? `Evals ${rating}` : "");
  });
});

export const overallGpa = always(() => {
  const { title, overall, counts } = detail.current;
  const rows = grades.get(title);
  if (!rows) return true;
  const { students, gpa } = totals(rows);
  const courses = new Set(rows.map(row => row.course)).size;
  const total = rows[0].course === title ? count(students, "total student") : `${count(courses, "course")} taught`;
  return overall === gpa && counts.includes(count(rows.length, "section")) && counts.includes(total);
});

export const distributionMatchesSelection = always(() => {
  const { title, distribution, distributionGpa, distributionCount } = detail.current;
  const rows = grades.get(title)?.filter(row => distribution.includes(row.term));
  return !rows || (distributionGpa === totals(rows).gpa && distributionCount === String(rows.length));
});

export const sectionsMatchSelection = always(() => {
  const { title, summary, cards } = detail.current;
  const rows = grades.get(title)?.filter(row => summary.includes(row.term));
  return !rows || (cards.length === rows.length && rows.every(row => {
    const card = cards.find(card => card.id === row.id);
    return card?.term === row.term && card.instructor === row.instructor.split(" ").reverse().join(", ") &&
      card.link === instructorPath(row.instructor) &&
      card.students === count(row.students, "student") && card.gpa === totals([row]).gpa;
  }));
});

const saved = extract(({ document }) => ({
  combined: document.querySelector("main h1 + p .gpa-value")?.textContent ?? "",
  cards: Array.from(document.querySelectorAll('button[aria-label="Remove saved course"]'), button => {
    const card = button.parentElement;
    return {
      title: `${card?.querySelector("h3")?.textContent} — ${card?.querySelector("a p")?.textContent}`,
      gpa: card?.querySelector(".gpa-value")?.textContent ?? "",
      counts: Array.from(card?.querySelectorAll("span") ?? [], span => span.textContent),
    };
  }),
}));

export const savedGrades = always(() => {
  const { cards, combined } = saved.current;
  if (!cards.length) return true;
  const titles = new Set(cards.map(card => card.title));
  const rows = sections.filter(row => titles.has(row.course));
  const combinedGpa = totals(rows).gpa;
  return titles.size === cards.length && (combinedGpa === "N/A" ? "" : combinedGpa) === combined && cards.every(card => {
    const course = rows.filter(row => row.course === card.title);
    const { students, gpa } = totals(course);
    return course.length > 0 && card.gpa === gpa && card.counts.includes(count(course.length, "section")) &&
      card.counts.includes(count(students, "student"));
  });
});

const comparisons = extract(({ document }) =>
  Array.from(document.querySelectorAll('section:has(input[aria-label$="side search"]) h3'), heading => ({
    title: heading.textContent,
    text: heading.nextElementSibling?.textContent ?? "",
  }))
);

export const correctComparisons = always(() =>
  comparisons.current.every(({ title, text }) => {
    const rows = grades.get(title);
    if (!rows) return false;
    const { students, gpa } = totals(rows);
    return text === `${count(rows.length, "section")} · ${count(students, "student")} · GPA ${gpa}`;
  })
);
