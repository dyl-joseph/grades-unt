import { test, expect } from "@playwright/test";

const course = "/course/CSCE/1100";
const courseHeading = "CSCE 1100 — Verification Algorithms";

test("@preferences honors the latest system preference while a theme change is queued", async ({ page }, info) => {
  const initial = info.project.name === "mobile" ? "dark" : "light";
  const next = initial === "dark" ? "light" : "dark";
  await page.goto("/");
  const toggle = page.getByRole("button", { name: `Switch to ${next} mode` });
  await expect(toggle).toBeVisible();
  await page.evaluate(() => {
    const pending = [];
    document.startViewTransition = update => pending.push(update);
    const changes = [];
    const preference = matchMedia("(prefers-color-scheme: dark)");
    preference.addEventListener("change", event => changes.push(event.matches));
    window.themeEvents = { pending, changes };
  });
  await page.emulateMedia({ colorScheme: next });
  await expect.poll(() => page.evaluate(() => window.themeEvents.pending.length)).toBe(1);
  await page.emulateMedia({ colorScheme: initial });
  await expect.poll(() => page.evaluate(() => window.themeEvents.changes)).toEqual([next === "dark", initial === "dark"]);
  await page.evaluate(async () => {
    for (const update of window.themeEvents.pending) await update();
  });
  expect(await page.locator("html").evaluate(root => root.classList.contains("dark"))).toBe(initial === "dark");
  await expect(toggle).toBeVisible();
});

test("@preferences reports blocked clipboard access and retries the same link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(course);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    document.execCommand = () => false;
  });
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  const retry = page.getByRole("button", { name: "Copy failed", exact: true });
  await expect(retry).toBeVisible();
  await expect(page.locator("textarea")).toHaveCount(0);
  await page.evaluate(() => {
    delete navigator.clipboard;
    delete document.execCommand;
  });
  await retry.click();
  await expect(page.getByText("Copied!", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
});

test("@search wraps keyboard selection, dismisses and searches by first name", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox");
  await search.fill("Fixture");
  await expect(page.getByRole("option")).toHaveCount(2);
  await search.press("ArrowUp");
  await expect(page.getByRole("option", { selected: true })).toHaveText("Fixture, Nora");
  await search.press("ArrowDown");
  await expect(page.getByRole("option", { selected: true })).toHaveText("Fixture, Ada");
  await search.press("Escape");
  await expect(search).not.toBeFocused();
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await search.fill("Nora Fixture");
  await expect(page.getByRole("option")).toHaveText("Fixture, Nora");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Nora Fixture" })).toBeVisible();
  await expect(page.getByText("Section 002", { exact: true })).toBeVisible();
});

test("@search recovers when the manifest becomes available", async ({ page }) => {
  const manifest = "**/encrypted/manifest.json";
  await page.route(manifest, route => route.fulfill({ status: 503 }));
  await page.goto("/");
  const search = page.getByRole("combobox");
  await search.fill("CSCE");
  await expect(page.getByText(/Could not load search results/)).toBeVisible();
  await expect(search).toHaveAttribute("aria-invalid", "true");
  await page.unroute(manifest);
  await search.fill("MATH");
  await page.getByRole("option", { name: /MATH 1200/ }).click();
  await expect(page.getByRole("heading", { name: /Verification Algebra/ })).toBeVisible();
});

test("@search keeps late results dismissed until the user returns", async ({ page }) => {
  const gate = Promise.withResolvers();
  await page.route("**/encrypted/manifest.json", async route => {
    await gate.promise;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const search = page.getByRole("combobox");
  const option = page.getByRole("option", { name: /CSCE 1100/ });
  try {
    await expect(page.getByRole("button", { name: /^Switch to/ })).toBeVisible();
    await search.fill("CSCE");
    await expect(search).toHaveAttribute("aria-busy", "true");
    await search.press("Escape");
    await expect(search).not.toBeFocused();
  } finally {
    gate.resolve();
  }
  await expect(search).toHaveAttribute("aria-busy", "false");
  await expect(option).toHaveCount(0);
  await search.focus();
  await expect(option).toBeVisible();
  await search.press("Tab");
  await expect(option).toHaveCount(0);
  await search.click();
  await expect(option).toBeVisible();
  await page.getByRole("heading", { name: "Grade Explorer" }).click();
  await expect(option).toHaveCount(0);
  await search.click();
  await option.click();
  await expect(page.getByRole("heading", { name: courseHeading })).toBeVisible();
});

test("@search follows an instructor correction and omits the name from search logs", async ({ page }) => {
  await page.route("https://chromedino.com/**", route => route.abort());
  await page.goto("/search?query=Fixtur");
  await page.getByRole("link", { name: /Fixture, Ada/ }).click();
  await expect(page.getByRole("heading", { name: "Ada Fixture" })).toBeVisible();
  const logged = page.waitForRequest(request => new URL(request.url()).pathname === "/api/search-log");
  await page.getByRole("combobox").fill("Nora");
  await page.getByRole("option", { name: "Fixture, Nora" }).click();
  const payload = (await logged).postDataJSON();
  expect(payload).toMatchObject({ searchKind: "instructor", source: "site" });
  expect(JSON.stringify(payload)).not.toMatch(/Nora|Fixture/i);
  await expect(page.getByRole("heading", { name: "Nora Fixture" })).toBeVisible();
});

test("@search submits the visible query when a cached miss returns immediately", async ({ page }) => {
  await page.route("https://chromedino.com/**", route => route.abort());
  await page.goto("/");
  const search = page.getByRole("combobox");
  for (const query of ["CSCE 1101", "missing", "CSCE 1101"]) {
    await search.fill(query);
    await expect(page.getByText(/No matching courses/)).toBeVisible();
  }
  await search.press("Enter");
  await expect(page).toHaveURL(url => url.pathname === "/search" && url.searchParams.get("query") === "CSCE 1101");
  await expect(page.getByRole("link", { name: /CSCE 1100/ })).toBeVisible();
});

test("@search handles blank, repeated and long query parameters", async ({ page }) => {
  await page.route("https://chromedino.com/**", route => route.abort());
  await page.goto("/search");
  await expect(page.getByText("Nothing matched “that search”")).toBeVisible();
  await expect(page.getByText("Did you mean?")).toHaveCount(0);
  await page.goto("/search?query=CSCE%201101&query=MATH%201200");
  await expect(page.getByText("Nothing matched “CSCE 1101”")).toBeVisible();
  const query = "x".repeat(160);
  await page.goto(`/search?query=${query}`);
  await expect(page.getByText(`Nothing matched “${query}”`)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.getByRole("link", { name: "Back to search" }).click();
  await expect(page.getByRole("heading", { name: "Grade Explorer" })).toBeVisible();
});

test("@grades recovers from missing courses and instructors", async ({ page }) => {
  await page.goto("/course/CSCE/9999");
  await expect(page.getByText("Course not found")).toBeVisible();
  await page.getByRole("button", { name: "Go Home" }).click();
  await expect(page.getByRole("heading", { name: "Grade Explorer" })).toBeVisible();
  await page.goto("/instructor/Unknown%2CPerson");
  await expect(page.getByText("Instructor not found")).toBeVisible();
  await page.getByRole("combobox").fill("CSCE");
  await page.getByRole("option", { name: /CSCE 1100/ }).click();
  await expect(page.getByRole("heading", { name: courseHeading })).toBeVisible();
});

test("@grades shows a retry delay and reloads encrypted data", async ({ page }) => {
  const blobs = "**/encrypted/blobs/*.bin";
  await page.route(blobs, route => route.fulfill({ status: 429, headers: { "Retry-After": "12" } }));
  await page.goto(course);
  await expect(page.getByText("Too many course data requests. Please try again in 12 seconds.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save bookmark" })).toHaveCount(0);
  await page.unroute(blobs);
  await page.reload();
  await expect(page.getByText("8 total students")).toBeVisible();
});

test("@grades restores individual semesters and all sections independently", async ({ page }) => {
  await page.goto(course);
  const distribution = page.locator("#course-distribution-semester");
  const summary = page.locator("#course-summary-semesters");
  const allSections = summary.getByRole("checkbox", { name: "All semesters" });
  await allSections.uncheck();
  await expect(page.getByText(/^Section 00[12]$/)).toHaveCount(0);
  await distribution.getByRole("checkbox", { name: "Spring 2026" }).uncheck();
  await expect(page.getByLabel("Average GPA: 2.50", { exact: true })).toBeVisible();
  await summary.getByRole("checkbox", { name: "Spring 2026" }).check();
  await expect(page.getByText("Section 001")).toBeVisible();
  await expect(page.getByText("Section 002")).toHaveCount(0);
  await summary.getByRole("checkbox", { name: "Fall 2025" }).check();
  await expect(allSections).toBeChecked();
  await expect(page.getByText("Section 002")).toBeVisible();
  await expect(distribution.getByRole("checkbox", { name: "Spring 2026" })).not.toBeChecked();
});

test("@grades weights student evaluations by responses and omits unavailable ratings", async ({ page }) => {
  await page.goto(course);
  const rating = page.locator("main h1").locator("..").locator(".spot-rating");
  await expect(rating.locator(":scope > span")).toHaveText([
    "Student evaluations", "4.3/5 overall", "6.0/7 challenge", "4 responses",
  ]);
  const fall = page.locator(".section-card").filter({ hasText: "Section 002" });
  await expect(fall.locator(".spot-rating > span")).toHaveText(["Evals", "3.5/5 overall", "1 response"]);
  await page.locator("#course-summary-semesters").getByRole("checkbox", { name: "Fall 2025" }).uncheck();
  await expect(fall).toHaveCount(0);
  await expect(rating).toContainText("4 responses");
  await page.getByRole("link", { name: "Fixture, Ada" }).click();
  await expect(rating.locator(":scope > span")).toHaveText([
    "Student evaluations", "4.5/5 overall", "6.0/7 challenge", "3 responses",
  ]);
  await page.getByRole("link", { name: "MATH 1200" }).click();
  await expect(page.getByRole("heading", { name: /Verification Algebra/ })).toBeVisible();
  await expect(page.locator(".spot-rating")).toHaveCount(0);
});

test("@grades counts non-letter enrollments without treating them as failing grades", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox").fill("Ensemble");
  await page.getByRole("option", { name: /MUSI 1300/ }).click();
  await expect(page.getByText("4 total students")).toBeVisible();
  const overview = page.locator("main h1").locator("..");
  await expect(overview.getByLabel("Average GPA: N/A")).toBeVisible();
  await page.getByRole("button", { name: "Save bookmark" }).click();
  await page.getByRole("link", { name: "Saved courses with 1 item", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Saved Courses", exact: true })).toBeVisible();
  await expect(page.getByText("1 section", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Average GPA: N/A")).toBeVisible();
  await expect(page.getByText(/Combined GPA/)).toHaveCount(0);
  await page.getByRole("link", { name: /MUSI 1300/ }).click();
  await page.getByRole("link", { name: "Example, Lee" }).click();
  await expect(overview.getByLabel("Average GPA: 1.00")).toBeVisible();
  await page.getByRole("link", { name: "ART 1400" }).click();
  await expect(page.getByText("1 total student", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save bookmark" }).click();
  await page.getByRole("link", { name: "Saved courses with 2 items" }).click();
  await expect(page.getByText(/Combined GPA/)).toContainText("1.00");
  await page.getByRole("link", { name: /MUSI 1300/ }).click();
  await page.getByRole("link", { name: "Compare", exact: true }).click();
  await expect(page.getByText("1 section · 4 students · GPA N/A")).toBeVisible();
});

test("@saved opens a bookmarked course and shares an instructor link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(course);
  await page.getByRole("button", { name: "Save bookmark" }).click();
  await page.getByRole("link", { name: "Saved courses with 1 item", exact: true }).click();
  await page.getByRole("link", { name: /CSCE 1100/ }).click();
  await expect(page.getByRole("button", { name: "Remove bookmark" })).toBeVisible();
  const spring = page.locator("section").filter({ hasText: "Section 001" });
  await spring.getByRole("button", { name: "Share" }).click();
  await expect(spring.getByText("Copied!")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL("/instructor/Fixture%2CAda", page.url()).href
  );
});

test("@saved recovers from damaged storage and preserves valid bookmarks", async ({ page }) => {
  const savedCourse = page.getByRole("heading", { name: "CSCE 1100", level: 3, exact: true });
  await page.goto(course);
  await page.getByRole("button", { name: "Save bookmark" }).click();
  await page.getByRole("link", { name: "Saved courses with 1 item", exact: true }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(savedCourse).toBeVisible();
  await page.evaluate(() => {
    const key = "unt-grades-saved-courses";
    const stored = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify([null, { prefix: "MISSING" }, ...stored]));
  });
  await page.reload();
  await expect(savedCourse).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove saved course" })).toHaveCount(1);
  await page.evaluate(() => localStorage.setItem("unt-grades-saved-courses", "{"));
  await page.reload();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("unt-grades-saved-courses"))).toBe("[]");
  await expect(page.getByRole("heading", { name: "No saved courses yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download PDF" })).toHaveCount(0);
  await page.getByRole("link", { name: "Browse Courses" }).click();
  await expect(page.getByRole("heading", { name: "Grade Explorer" })).toBeVisible();
});

test("@compare recovers from a bad link and compares like selections", async ({ page }) => {
  await page.goto("/compare?type=course&a=CSCE:9999");
  const left = page.locator("section").filter({ hasText: "Left side" });
  const right = page.locator("section").filter({ hasText: "Right side" });
  await expect(left.getByRole("alert")).toHaveText("That selection could not be loaded.");
  await left.getByRole("button", { name: "Clear" }).click();
  await expect(left.getByRole("alert")).toHaveCount(0);
  const query = left.getByRole("textbox");
  const suggestion = left.getByRole("button", { name: /CSCE 1100/ });
  await query.fill("CSCE");
  await expect(suggestion).toBeVisible();
  await query.fill("missing");
  await expect(suggestion).toHaveCount(0);
  await expect(left.getByRole("status")).toHaveText("No results found.");
  await query.fill("CSCE");
  await expect(left.getByRole("status")).toHaveCount(0);
  await suggestion.click();
  await right.getByRole("button", { name: "Courses", exact: true }).click();
  await right.getByRole("textbox").fill("MATH");
  await right.getByRole("button", { name: /MATH 1200/ }).click();
  await expect(left.getByText(/8 students · GPA 3\.13/)).toBeVisible();
  await expect(right.getByText(/2 students · GPA 2\.00/)).toBeVisible();
  for (const [side, name] of [[left, "Ada"], [right, "Nora"]]) {
    await side.getByRole("button", { name: "Professors", exact: true }).click();
    await expect(side.getByText("No comparison loaded")).toBeVisible();
    await side.getByRole("textbox").fill(name);
    await side.getByRole("button", { name: new RegExp("Fixture, " + name) }).click();
  }
  await expect(left.getByText(/6 students · GPA 3\.17/)).toBeVisible();
  await expect(right.getByText(/4 students · GPA 2\.50/)).toBeVisible();
});

test("@charts exposes grade counts and percentages after filtering", async ({ page }) => {
  await page.goto(course);
  const chart = page.locator(".recharts-wrapper").first();
  const firstBar = chart.locator(".recharts-bar-rectangle path").first();
  await firstBar.hover();
  await expect(chart.getByText("Count: 3", { exact: true })).toBeVisible();
  await expect(chart.getByText("Percentage: 37.5%", { exact: true })).toBeVisible();
  await page.locator("#course-distribution-semester").getByRole("checkbox", { name: "Fall 2025" }).uncheck();
  await firstBar.hover();
  await expect(chart.getByText("Percentage: 75%", { exact: true })).toBeVisible();
  const overall = page.getByLabel("Average GPA: 3.13", { exact: true }).first();
  await overall.focus();
  await expect(overall.getByRole("tooltip")).toHaveText("Average GPA");
});
