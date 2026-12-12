const { readFile, writeFile } = require("node:fs/promises");
const { test, expect } = require("@playwright/test");

const coursePath = "/course/CSCE/1100";
const courseHeading = "CSCE 1100 — Verification Algorithms";

test.beforeEach(async ({ request }) => {
  const manifest = JSON.parse(await readFile("public/encrypted/manifest.json", "utf8"));
  expect(manifest.map(({ preview }) => preview.prefix).sort()).toEqual(["ART", "CSCE", "MATH", "MUSI"]);
  const served = await request.get("/encrypted/manifest.json");
  expect(served.ok()).toBe(true);
  expect(await served.json()).toEqual(manifest);
});

test("@doctor serves and decrypts the fresh course fixture", async ({ page }) => {
  await page.goto(coursePath);
  await expect(page.getByRole("heading", { name: courseHeading })).toBeVisible();
  await expect(page.getByText("8 total students", { exact: true })).toBeVisible();
});

test("@search selects a course by keyboard and an instructor from the navbar", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search courses or instructors" });
  await search.fill("CSCE1100");
  await expect(page.getByRole("option", { name: /CSCE 1100/ })).toBeVisible();
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: courseHeading })).toBeVisible();
  await search.fill("Fixture, Ada");
  await page.getByRole("option", { name: "Fixture, Ada" }).click();
  await expect(page.getByRole("heading", { name: "Ada Fixture" })).toBeVisible();
});

test("@grades filters semesters and follows instructor and course links", async ({ page }) => {
  await page.goto(coursePath);
  await expect(page.getByText("Section 002", { exact: true })).toBeVisible();
  await page.locator("#course-summary-semesters").getByRole("checkbox", { name: "Fall 2025" }).uncheck();
  await expect(page.getByText("Section 002", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Section 001", { exact: true })).toBeVisible();
  await expect(page.locator("#course-distribution-semester").getByRole("checkbox", { name: "Fall 2025" })).toBeChecked();
  await page.locator("#course-distribution-semester").getByRole("checkbox", { name: "Fall 2025" }).uncheck();
  await expect(page.getByRole("heading", { name: "Grade Distribution" }).locator("..")).toContainText("3.75");
  await page.getByRole("link", { name: "Fixture, Ada" }).click();
  await expect(page.getByRole("heading", { name: "Ada Fixture" })).toBeVisible();
  await expect(page.getByRole("link", { name: "CSCE 1100" })).toBeVisible();
  await page.locator("#instructor-summary-semesters").getByRole("checkbox", { name: "Spring 2026" }).uncheck();
  await expect(page.getByRole("link", { name: "CSCE 1100" })).toHaveCount(0);
  await page.locator("#instructor-distribution-semester").getByRole("checkbox", { name: "All semesters" }).uncheck();
  await expect(page.getByText("0 sections", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "MATH 1200" }).click();
  await expect(page.getByRole("heading", { name: "MATH 1200 — Verification Algebra" })).toBeVisible();
});

test("@grades Back and Forward never expose grades for a different URL", async ({ page }) => {
  await page.addInitScript(() => {
    window.gradeHistory = [];
    window.addEventListener("popstate", () => {
      window.gradeHistory.push({
        path: location.pathname,
        gpa: document.querySelector("main .gpa-value")?.textContent ?? null,
      });
    });
  });

  const gpa = page.locator("main .gpa-value").first();
  await page.goto(coursePath);
  await expect(gpa).toHaveText("3.13");
  await page.getByRole("link", { name: "Fixture, Ada" }).click();
  await expect(gpa).toHaveText("3.17");
  await page.goBack();
  await expect(gpa).toHaveText("3.13");
  await page.goForward();
  await expect(gpa).toHaveText("3.17");

  const snapshots = await page.evaluate(() => window.gradeHistory);
  expect(snapshots.map(({ path }) => path)).toEqual([coursePath, "/instructor/Fixture%2CAda"]);
  expect([null, "3.13"]).toContain(snapshots[0].gpa);
  expect([null, "3.17"]).toContain(snapshots[1].gpa);
});

test("@saved persists bookmarks, exports every grade and removes individual courses", async ({ page }, info) => {
  await page.goto(coursePath);
  await page.getByRole("button", { name: "Save bookmark" }).click();
  await page.getByRole("link", { name: "Saved courses with 1 item", exact: true }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "CSCE 1100", exact: true })).toBeVisible();
  await page.goto("/course/MUSI/1300");
  await page.getByRole("button", { name: "Save bookmark" }).click();
  await page.getByRole("link", { name: "Saved courses with 2 items" }).click();
  await expect(page.getByText(/Combined GPA/)).toContainText("3.13");
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe("unt-grades-saved-courses.pdf");
  const pdf = info.outputPath(download.suggestedFilename());
  await download.saveAs(pdf);
  const bytes = await readFile(pdf, "latin1");
  expect(bytes).toMatch(/^%PDF-/);
  const cells = Array.from(bytes.matchAll(/\(([^()]*)\) Tj/g), match => match[1]);
  expect(cells.slice(cells.indexOf("Course"))).toEqual([
    "Course", "Title", "GPA", "Sections", "Enrolled", "%A", "%B", "%C", "%D", "%F", "%P", "%NP", "%W", "%I",
    "CSCE 1100", "Verification Algorithms", "3.13", "2", "8", "37.5%", "37.5%", "25%", "0%", "0%", "0%", "0%", "0%", "0%",
    "MUSI 1300", "Verification Ensemble", "N/A", "1", "4", "0%", "0%", "0%", "0%", "0%", "25%", "25%", "25%", "25%",
  ]);
  await page.getByRole("button", { name: "Remove saved course" }).first().click();
  await expect(page.getByRole("link", { name: "Saved courses with 1 item", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "MUSI 1300", exact: true })).toBeVisible();
  await expect(page.getByText(/Combined GPA/)).toHaveCount(0);
  await page.getByRole("button", { name: "Remove saved course" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "No saved courses yet" })).toBeVisible();
});

test("@compare compares a preselected course with an instructor", async ({ page }) => {
  await page.goto(coursePath);
  await page.getByRole("link", { name: "Compare", exact: true }).click();
  await expect(page.getByRole("heading", { name: courseHeading })).toBeVisible();
  await page.getByRole("textbox", { name: "Right side search" }).fill("Fixture, Ada");
  await page.getByRole("button", { name: /Fixture, Ada/ }).click();
  await expect(page.getByRole("heading", { name: "Ada Fixture" })).toBeVisible();
  await expect(page.getByText(/2 sections · 8 students · GPA 3\.13/)).toBeVisible();
  await expect(page.getByText(/2 sections · 6 students · GPA 3\.17/)).toBeVisible();

  const right = page.locator("section").filter({ has: page.getByRole("textbox", { name: "Right side search" }) });
  await right.getByRole("button", { name: "Clear" }).click();
  await expect(right.getByRole("heading", { name: "Ada Fixture" })).toHaveCount(0);
  await right.getByRole("button", { name: "Courses", exact: true }).click();
  await expect(right.getByRole("heading", { name: "Compare courses" })).toBeVisible();
  await right.getByRole("button", { name: "Professors", exact: true }).click();
  await expect(right.getByRole("heading", { name: "Compare professors" })).toBeVisible();

  await page.goto("/instructor/Fixture%2CAda");
  await page.getByRole("link", { name: "Compare", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ada Fixture" })).toBeVisible();
  await page.getByRole("textbox", { name: "Right side search" }).fill("MATH1200");
  await page.getByRole("button", { name: /MATH 1200/ }).click();
  await expect(page.getByText(/2 students · GPA 2\.00/)).toBeVisible();

  await page.goto("/compare");
  await expect(page.getByRole("textbox", { name: "Left side search" })).toBeEmpty();
  await page.getByRole("textbox", { name: "Left side search" }).fill("CSCE1100");
  await page.getByRole("button", { name: /CSCE 1100/ }).click();
  await expect(page.getByRole("heading", { name: courseHeading })).toBeVisible();
});

test("@mcp lists tools and reads course and instructor grades over HTTP", async ({ request }, info) => {
  const headers = { Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" };
  let id = 0;
  async function rpc(method, params) {
    const response = await request.post("/api/mcp", {
      headers,
      data: { jsonrpc: "2.0", id: ++id, method, params },
    });
    const body = await response.text();
    await writeFile(info.outputPath(`${id}-${params.name || method.replace("/", "-")}.txt`), body);
    expect(response.status()).toBe(200);
    const event = body.split("\n").find(line => line.startsWith("data: "));
    const reply = JSON.parse(event ? event.slice(6) : body);
    expect(reply.id).toBe(id);
    expect(reply.error).toBeUndefined();
    expect(reply.result.isError).not.toBe(true);
    return reply.result;
  }
  const init = await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "verify-unt-grades", version: "1" } });
  expect(init.serverInfo.name).toBe("unt-grades");
  const initialized = await request.post("/api/mcp", { headers, data: { jsonrpc: "2.0", method: "notifications/initialized" } });
  expect(initialized.status()).toBe(202);
  const tools = await rpc("tools/list", {});
  expect(tools.tools.map(tool => tool.name)).toEqual(expect.arrayContaining(["search_grades", "get_course_grades", "get_instructor_courses"]));
  const search = await rpc("tools/call", { name: "search_grades", arguments: { query: "CSCE1100" } });
  expect(search.structuredContent.courses[0].path).toBe(coursePath);
  const grades = await rpc("tools/call", { name: "get_course_grades", arguments: { prefix: "CSCE", number: "1100", limit: 1 } });
  expect(grades.structuredContent).toMatchObject({ totalGrades: 8, totalSections: 2, nextOffset: 1, gpa: 3.13, aggregateGrades: { A: 3, B: 3, C: 2 } });
  expect(grades.structuredContent.sections).toMatchObject([
    { sectionNumber: "001", spot: { rating: 4.5, cei: 6, responses: 3 } },
  ]);
  const next = await rpc("tools/call", { name: "get_course_grades", arguments: { prefix: "CSCE", number: "1100", offset: grades.structuredContent.nextOffset, limit: 1 } });
  expect(next.structuredContent).toMatchObject({
    nextOffset: null, sections: [{ sectionNumber: "002", spot: { rating: 3.5, cei: null, responses: 1 } }],
  });
  const ensemble = await rpc("tools/call", { name: "get_course_grades", arguments: { prefix: "MUSI", number: "1300" } });
  expect(ensemble.structuredContent).toMatchObject({
    totalGrades: 4, gpa: null, aggregateGrades: { P: 1, NP: 1, W: 1, I: 1 },
  });
  const instructor = await rpc("tools/call", { name: "get_instructor_courses", arguments: { firstName: "Ada", lastName: "Fixture" } });
  expect(instructor.structuredContent.courses.map(course => course.path).sort()).toEqual([coursePath, "/course/MATH/1200"]);
});

test("@navigation follows terms, search suggestions and recovery links", async ({ page }) => {
  await page.route("https://chromedino.com/**", route => route.abort());
  await page.goto("/");
  await page.getByRole("link", { name: "Terms of Service" }).click();
  await expect(page.getByRole("heading", { name: "Terms of Service" })).toBeVisible();
  await page.getByRole("link", { name: "UNT Grades" }).click();
  const search = page.getByRole("combobox", { name: "Search courses or instructors" });
  await expect(page.getByRole("heading", { name: "Grade Explorer" })).toBeVisible();
  await search.fill("CSCE 1101");
  await expect(page.getByText(/No matching courses/)).toBeVisible();
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "No results found" })).toBeVisible();
  await page.getByRole("link", { name: /CSCE 1100/ }).click();
  await expect(page.getByRole("heading", { name: courseHeading })).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Back to search" }).click();
  await expect(page.getByRole("heading", { name: "Grade Explorer" })).toBeVisible();
  await page.goto("/missing-page");
  await page.getByRole("link", { name: "Back to Home" }).click();
  await expect(page.getByRole("heading", { name: "Grade Explorer" })).toBeVisible();
});

test("@preferences switches themes and copies the course URL", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(coursePath);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  await expect(page.getByText("Copied!", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
});

test("@saved toggles bookmarks and clears multiple courses", async ({ page }) => {
  await page.goto(coursePath);
  const save = page.getByRole("button", { name: "Save bookmark" });
  await save.click();
  await page.getByRole("button", { name: "Remove bookmark" }).click();
  await save.click();
  await page.goto("/course/MATH/1200");
  await save.click();
  await page.getByRole("link", { name: "Saved courses with 2 items" }).click();
  await expect(page.getByText(/Combined GPA/)).toContainText("2.90");
  await page.getByRole("button", { name: "Clear All" }).click();
  await page.reload();
  await page.getByRole("link", { name: "Browse Courses" }).click();
  await expect(page.getByRole("heading", { name: "Grade Explorer" })).toBeVisible();
});

test("@demo decrypts the fixture with the local passphrase", async ({ page }) => {
  test.skip(!require("node:fs").existsSync("src/app/encrypted-demo/page.tsx"), "Demo route is absent");
  const manifest = page.waitForResponse(response => response.url().endsWith("/encrypted/manifest.json"));
  await page.goto("/encrypted-demo");
  await manifest;
  const decrypt = page.getByRole("button", { name: "Search & Decrypt" });
  const error = page.locator('main [role="alert"]');
  await decrypt.click();
  await expect(error).toHaveText("enter a query");
  await page.getByLabel("Search token").fill("missing");
  await decrypt.click();
  await expect(error).toHaveText("no match");
  await page.getByLabel("Search token").fill("CSCE");
  await page.getByLabel("Passphrase").fill("wrong-key");
  await decrypt.click();
  await expect(error).toContainText(/decrypt|OperationError/i);
  await expect(page.locator("pre")).toHaveCount(0);
  await page.getByLabel("Passphrase").fill("verify-local");
  await decrypt.click();
  await expect(page.locator("pre")).toContainText("Verification Algorithms");
  await expect(error).toHaveCount(0);
});
