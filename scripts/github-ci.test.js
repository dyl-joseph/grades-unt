const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const repoRoot = path.resolve(__dirname, "..");
const workflowPath = path.join(repoRoot, ".github", "workflows", "ci.yml");
const workflow = fs.readFileSync(workflowPath, "utf8");

test("GitHub CI runs for pull requests into main", () => {
  assert.match(workflow, /^on:\n  pull_request:\n    branches:\n      - main/m);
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

test("GitHub CI installs the locked Playwright browser before Firefox tests", () => {
  const firefoxJob = workflow.match(/^  firefox-scroll:\n(?: {4}.*\n|\n)*/m)?.[0];
  assert.ok(firefoxJob, "The Firefox scroll job is missing");

  const installDependencies = firefoxJob.indexOf("npm ci --prefix unt-grade-distribution");
  const installBrowser = firefoxJob.indexOf("npm exec --prefix unt-grade-distribution --offline -- playwright install firefox");
  const testBrowser = firefoxJob.indexOf("npm --prefix unt-grade-distribution run test:e2e -- --project=firefox");

  assert.ok(installDependencies >= 0 && installDependencies < installBrowser && installBrowser < testBrowser);
  assert.match(firefoxJob, /name: scroll-regression-traces-firefox/);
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
