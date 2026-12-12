---
name: verify-unt-grades
description: Verify UNT Grades search, course and instructor details, saved courses and PDF export, comparisons, or the MCP endpoint against an isolated local site with known encrypted grades.
---

## Launch

From the repo root, install the Chromium version pinned by the app's Playwright lockfile. Use Node 22 or 24, npm, Bash, rustup and a C compiler.

```sh
(cd unt-grade-distribution && npm ci && npx playwright install chromium)
.agents/skills/verify-unt-grades/scripts/run.sh
```

The runner copies the working tree's app source, tools, and build configuration to a fresh temporary directory. It installs locked dependencies, compiles the Node-API addon from the Rust sources, encrypts five synthetic sections and two student evaluations with the app's CSV tool, and starts Next.js in development mode at `http://127.0.0.1:3197`. The server uses local rate counters and receives only the fixture data key. No database, Redis service, Supabase credentials, or production key is required.

The doctor passing means the server serves this run's manifest and the browser can decrypt a course. Playwright refuses to reuse an existing server. To run alongside another session, choose a free port with `VERIFY_PORT=3198`. Each run owns its build directory and browser contexts.

## Doctor

Run the read-only fixture checks on their own after a surprising result.

```sh
.agents/skills/verify-unt-grades/scripts/run.sh --grep @doctor
```

The core journeys compare the served manifest, including its random blob IDs, with the one just written to disk. The doctor also opens CSCE 1100 and checks its title and eight students. A failing manifest check means the instance or data is wrong. Inspect the run log before interpreting downstream failures.

## Drive

Use the [feature map](features/README.md) to select a journey. Run `npm --prefix unt-grade-distribution run test:bombadil` to include the desktop and mobile explorations and edge cases. Each exploration writes a `coverage.json` beside its binary trace. To focus on one, pass its tag along with the doctor.

```sh
.agents/skills/verify-unt-grades/scripts/run.sh --grep '@doctor|@saved'
```

The [Playwright tests](tests/journeys.spec.cjs) drive visible controls and send requests to the real local MCP endpoint. For long-page rendering across browsers, use the existing [scroll verification skill](../verify-scroll/SKILL.md).

## Evidence

Open the `Evidence:` directory printed at startup under `unt-grade-distribution/build/verification/`. Each run has its own directory. Read `run.log` for case outcomes and `results/` for per-case traces, screenshots from browser journeys, downloaded PDFs, and MCP response files. Open the viewer with the app's Playwright installation, then drop the desired `trace.zip` into it.

```sh
cd unt-grade-distribution
npx playwright show-trace
```

Use the trace to inspect the action and its result. For a bookmark, check the reloaded cart and exported PDF. For MCP, inspect the returned structured content. Report the tags exercised and link their evidence. Hosted data availability, production rate limiting, and native Safari rendering require separate checks.

## Cleanup

Playwright stops the server it launched and closes its browser contexts. The runner removes its scratch directory on exit. Evidence stays in the printed directory after success or failure. If a run is interrupted, use the printed scratch path and selected port to identify its process before stopping it.

## Helpers

[run.sh](scripts/run.sh) is the entry point. It accepts Playwright test options, including `--grep`. The [runner configuration](tests/playwright.config.cjs) owns the server lifecycle and trace settings.
