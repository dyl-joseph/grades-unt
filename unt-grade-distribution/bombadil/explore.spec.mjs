import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, globSync, writeFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { inspectLayout } from "./layout.ts";

const starts = [
  ["home", "", "/", "Grade Explorer"],
  ["course", "course/[prefix]/[number]", "/course/CSCE/1100", "CSCE 1100 — Verification Algorithms"],
  ["non-letter grades", "course/[prefix]/[number]", "/course/MUSI/1300", "MUSI 1300 — Verification Ensemble"],
  ["instructor", "instructor/[id]", "/instructor/Fixture%2CAda", "Ada Fixture"],
  ["mixed grades", "instructor/[id]", "/instructor/Example%2CLee", "Lee Example"],
  ["compare", "compare", "/compare?type=course&a=CSCE:1100", "Compare anything in one place."],
  ["compare instructor", "compare", "/compare?type=instructor&a=Fixture%2CNora", "Compare anything in one place."],
  ["cart", "cart", "/cart", "No saved courses yet"],
  ["search", "search", "/search?query=CSCE%201101", "No results found"],
  ["terms", "terms", "/terms", "Terms of Service"],
];
if (existsSync("src/app/encrypted-demo/page.tsx")) {
  starts.push(["demo", "encrypted-demo", "/encrypted-demo", "Encrypted data demo"]);
}

test("@bombadil every page has a starting URL", () => {
  const pages = globSync("**/page.{tsx,ts,jsx,js}", { cwd: "src/app" })
    .map(file => file.replace(/(?:^|\/)page\.[^.]+$/, ""));
  const covered = new Set(starts.map(([, dir]) => dir));
  expect([...covered].sort()).toEqual(pages.sort());
});

for (const [name, , path, heading] of starts) {
  test(`@bombadil explores ${name}`, async ({ baseURL, page, viewport }, info) => {
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(response.ok()).toBe(true);
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Switch to/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Support us on Ko-fi" })).toHaveAttribute("href", /^https:\/\/ko-fi\.com\//);
    if (name === "terms") {
      await expect(page.getByRole("link", { name: "chat.untgrades@gmail.com" })).toHaveAttribute("href", "mailto:chat.untgrades@gmail.com");
    }
    if (name === "compare") await expect(page.getByRole("heading", { name: /Verification Algorithms/ })).toBeVisible();
    if (name === "compare instructor") await expect(page.getByRole("heading", { name: "Nora Fixture" })).toBeVisible();
    if (name === "search") await expect(page.getByRole("link", { name: /CSCE 1100/ })).toBeVisible();
    await expect.poll(() => page.evaluate(inspectLayout)).toEqual({ overflow: 0, blocked: [], clipped: [] });

    await page.close();
    const trace = info.outputPath("bombadil.bin");
    const cli = "./node_modules/.bin/bombadil";
    const url = new URL(path, baseURL);
    const run = spawnSync(cli, [
      "browser", "test", url.href, "browser.js",
      "--width", String(viewport.width), "--height", String(viewport.height),
      "--instrument-javascript", "files", "--headless", "--exit-on-violation",
      "--time-limit", name === "home" ? "40s" : "10s",
      "--output-path", trace,
    ], { stdio: "inherit", timeout: 60_000 });
    if (run.error) throw run.error;
    expect(existsSync(trace), `Bombadil ended without a trace on ${path} (exit ${run.status})`).toBe(true);
    const states = execFileSync(cli, ["trace", "--json", trace], {
      encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
    });
    const actions = {};
    const clicks = new Set();
    const visited = new Set();
    let previous;
    for (const line of states.trim().split("\n")) {
      const { metadata } = JSON.parse(line);
      if (!metadata?.state) continue;
      const { action, state } = metadata;
      const route = new URL(state.url).pathname;
      visited.add(route);
      if (action) {
        const kind = typeof action === "string" ? action : Object.keys(action)[0];
        actions[kind] = (actions[kind] ?? 0) + 1;
      }
      if (action?.Click && previous === url.pathname) {
        const target = action.Click.fingerprint;
        clicks.add(target.accessible_name || target.text_content || target.input_type || target.tag);
      }
      previous = route;
    }
    const report = { path, viewport, actions, startingPageClicks: [...clicks], visited: [...visited] };
    writeFileSync(info.outputPath("coverage.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
    expect(run.status, `Bombadil failed on ${path}. See the violation and binary trace.`).toBe(0);
    expect(clicks.size, `No clicks recorded on ${path}`).toBeGreaterThan(0);
    expect(actions.Click, `Exploration stalled after its opening click on ${path}`).toBeGreaterThan(1);
  });
}

test("@layout detects obstructed, truncated and overflowing content", async ({ page }) => {
  await page.goto("/");
  const field = page.getByRole("combobox");
  await expect(field).toBeVisible();
  await field.evaluate(input => {
    const { x, y, width, height } = input.getBoundingClientRect();
    const cover = document.createElement("div");
    cover.style.cssText = `position:fixed;top:${y}px;left:${x}px;width:${width}px;height:${height}px;z-index:9999`;
    document.body.append(cover);
  });
  const obstructed = await page.evaluate(inspectLayout);
  expect(obstructed.blocked.join(" ")).toContain("Search courses or instructors");
  await page.addStyleTag({ content: "h1 { width: 20px; overflow: hidden; white-space: nowrap } body { min-width: 150vw }" });
  const layout = await page.evaluate(inspectLayout);
  expect(layout.clipped).toContain("Grade Explorer");
  expect(layout.overflow).toBeGreaterThan(0);
});

test("@layout detects overflowing content during and after a theme transition", async ({ page }) => {
  await page.goto("/terms");
  await expect(page.getByRole("button", { name: /^Switch to/ })).toBeVisible();
  const pause = await page.addStyleTag({ content: `
    ::view-transition-group(root), ::view-transition-old(root), ::view-transition-new(root) {
      animation-play-state: paused !important;
    }
  ` });
  await page.getByRole("button", { name: /^Switch to/ }).click();
  const transition = page.locator("html:active-view-transition");
  await expect(transition).toHaveCount(1);
  expect((await page.evaluate(inspectLayout)).overflow).toBe(0);
  await page.addStyleTag({ content: "body { min-width: 150vw }" });
  expect((await page.evaluate(inspectLayout)).overflow).toBeGreaterThan(0);
  await expect(transition).toHaveCount(1);
  await pause.evaluate(style => style.remove());
  await expect(transition).toHaveCount(0);
  expect((await page.evaluate(inspectLayout)).overflow).toBeGreaterThan(0);
});

test("@layout keeps search usable across navigation breakpoints", async ({ page }, info) => {
  await page.goto("/terms");
  for (const width of info.project.name === "mobile" ? [320, 639] : [640, 768, 1024]) {
    await page.setViewportSize({ width, height: 740 });
    const search = page.getByRole("combobox");
    await search.fill("Fixture");
    await expect(page.getByRole("option")).toHaveCount(2);
    await expect.poll(() => page.evaluate(inspectLayout)).toEqual({ overflow: 0, blocked: [], clipped: [] });
    await search.press("Escape");
    await search.clear();
  }
});
