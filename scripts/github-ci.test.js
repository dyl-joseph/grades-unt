const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const repoRoot = path.resolve(__dirname, "..");
const workflowPath = path.join(repoRoot, ".github", "workflows", "ci.yml");
const workflow = fs.readFileSync(workflowPath, "utf8");

test("GitHub CI runs on every pull request and merge group, plus pushes to main", () => {
  assert.match(workflow, /^on:\n  pull_request:\n  merge_group:\n  push:\n    branches:\n      - main\n\n/m);
  assert.doesNotMatch(workflow, /pull_request_target:/);
  assert.doesNotMatch(workflow, /^\s+paths(-ignore)?:/m);
});

test("GitHub CI uses read-only repository permissions", () => {
  assert.match(workflow, /^permissions:\n  contents: read/m);
});

test("GitHub CI installs the web app before running the local gate", () => {
  assert.match(workflow, /cache-dependency-path: unt-grade-distribution\/package-lock\.json/);
  assert.match(workflow, /run: npm ci --prefix unt-grade-distribution/);
  assert.match(workflow, /run: scripts\/ci-local\.sh/);
  assert.match(workflow, /run: npm --prefix unt-grade-distribution run test:load/);
});

test("GitHub CI builds without Vercel production secrets", () => {
  assert.doesNotMatch(workflow, /\$\{\{\s*secrets\.(VERCEL|DATABASE|DIRECT)_/);
});

test("GitHub CI uses maintained GitHub Actions", () => {
  for (const action of ["checkout", "setup-node"]) {
    const majors = [...workflow.matchAll(new RegExp(`uses: actions/${action}@v(\\d+)`, "g"))].map((match) => Number(match[1]));
    assert.ok(majors.length > 0 && majors.every((major) => major >= 4), `actions/${action} must be pinned to v4 or newer`);
  }
  assert.match(workflow, /node-version: 22/);
});


test("GitHub CI executes production Lua against an isolated Redis service", () => {
  assert.match(workflow, /services:\n\s+redis:\n\s+image: redis:7\.4/);
  assert.match(workflow, /REDIS_TEST_CONTAINER: \$\{\{ job\.services\.redis\.id \}\}/);
  assert.match(workflow, /run: npm --prefix unt-grade-distribution run test:redis/);
  assert.doesNotMatch(workflow, /secrets\.(RATE_LIMIT_REDIS|UPSTASH)/);
});

test("browser jobs receive the compiled addon after npm ci clears node_modules", () => {
  for (const name of ["chromium-scroll", "firefox-scroll", "browser-scroll"]) {
    const job = workflow.match(new RegExp(`^  ${name}:\\n(?: {4}.*\\n|\\n)*`, "m"))?.[0];
    assert.ok(job, `The ${name} job is missing`);
    assert.match(job, /needs: browser-api/);
    const install = job.indexOf("npm ci --prefix unt-grade-distribution");
    const download = job.indexOf("actions/download-artifact");
    const run = job.indexOf("run test:e2e");
    assert.ok(install >= 0 && install < download && download < run, name);
    assert.match(job, /path: unt-grade-distribution\/node_modules\/@unt-grades\/api/);
    assert.match(job, /SCROLL_PREBUILT_API: "1"/);
  }
});

test("GitHub CI prepares the pinned Chromium and Firefox browsers with the fixture build", () => {
  for (const browser of ["chromium", "firefox"]) {
    const job = workflow.match(new RegExp(`^  ${browser}-scroll:\\n(?: {4}.*\\n|\\n)*`, "m"))?.[0];
    assert.ok(job, `The ${browser} scroll job is missing`);
    const installDependencies = job.indexOf("npm ci --prefix unt-grade-distribution");
    const runTests = job.indexOf("npm --prefix unt-grade-distribution run test:e2e");
    assert.ok(installDependencies >= 0 && installDependencies < runTests);
    assert.match(job, new RegExp(`SCROLL_INSTALL_BROWSER: ${browser}\\n`));
    assert.match(job, /name: scroll-regression-traces-/);
  }
});

test("GitHub CI runs WebKit scroll tests in the locked Playwright image", () => {
  const scrollJob = workflow.match(/^  browser-scroll:\n(?: {4}.*\n|\n)*/m)?.[0];
  assert.ok(scrollJob, "The scroll regression job is missing");

  const lockfile = JSON.parse(fs.readFileSync(path.join(repoRoot, "unt-grade-distribution", "package-lock.json"), "utf8"));
  const version = lockfile.packages["node_modules/@playwright/test"].version;
  const image = scrollJob.match(/^ {6}image: (\S+)$/m)?.[1];
  assert.equal(image, `mcr.microsoft.com/playwright:v${version}-noble`);
  assert.match(scrollJob, /run: npm --prefix unt-grade-distribution run test:e2e -- --project=webkit/);
  assert.match(scrollJob, /name: scroll-regression-traces-webkit/);
});

test("Bombadil runs on every pull request and retains failure evidence", () => {
  const bombadil = fs.readFileSync(path.join(repoRoot, ".github/workflows/bombadil.yml"), "utf8");
  assert.match(bombadil, /^on:\n  pull_request:\n  merge_group:\n/m);
  assert.match(bombadil, /^permissions:\n  contents: read$/m);
  assert.match(bombadil, /run: npm --prefix unt-grade-distribution run test:bombadil/);
  assert.doesNotMatch(bombadil, /continue-on-error|pull_request_target/);
  assert.match(bombadil, /uses: actions\/upload-artifact@v\d+\n +if: failure\(\)/);
  assert.match(bombadil, /node scripts\/bombadil-summary\.js >> "\$GITHUB_STEP_SUMMARY"/);
  assert.match(bombadil, /name: bombadil-coverage[\s\S]+if-no-files-found: error/);
});

test("Bombadil summary counts actions across traces and exposes missing clicks", () => {
  const { summarize } = require("./bombadil-summary");
  const report = { path: "/", viewport: { width: 390, height: 844 }, visited: ["/", "/terms"] };
  const summary = summarize([
    { ...report, startingPageClicks: ["Search | choose"], actions: { Click: 3, TypeText: 2, PressKey: 1, ScrollUp: 1, ScrollDown: 2 } },
    { ...report, startingPageClicks: [], actions: { Wait: 100 } },
  ]);
  assert.match(summary, /2 traces recorded 3 clicks across 2 distinct paths/);
  assert.ok(summary.includes("390 × 844 | 3 | 2 | 1 | 3 | Search &#124; choose"));
  assert.ok(summary.includes("0 | 0 | 0 | 0 | No click recorded"));
});
