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

test("GitHub CI installs both package lockfiles before running the local gate", () => {
  assert.match(workflow, /cache-dependency-path:\s*\|\n\s+unt-grade-distribution\/package-lock\.json\n\s+extension\/package-lock\.json/);
  assert.match(workflow, /run: npm ci --prefix unt-grade-distribution/);
  assert.match(workflow, /run: npm ci --prefix extension/);
  assert.match(workflow, /run: scripts\/ci-local\.sh/);
});

test("GitHub CI builds without Vercel production secrets", () => {
  assert.match(workflow, /DATABASE_URL: postgresql:\/\/ci:ci@localhost:5432\/ci/);
  assert.match(workflow, /DIRECT_URL: postgresql:\/\/ci:ci@localhost:5432\/ci/);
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

test("GitHub CI exercises scrolling in all three browser engines", () => {
  assert.match(workflow, /browser-scroll:\n\s+name: Scroll regression[^\n]*\n\s+runs-on: ubuntu-24\.04/);
  assert.match(workflow, /playwright install --with-deps chromium firefox webkit/);
  assert.match(workflow, /run: npm --prefix unt-grade-distribution run test:e2e/);
  assert.match(workflow, /name: scroll-regression-traces/);
});
