---
name: verify-timer-safety
description: Model-check timer ordering for UNT Grades theme hydration, copy feedback, request-body deadlines, search debounce, and theme transitions. Use after changing these callbacks or their cancellation and completion rules.
---

## Run TLC

From the repository root, run with Bash and Java 11 or later.

```sh
.agents/skills/verify-timer-safety/scripts/run.sh
```

The [runner](scripts/run.sh) downloads and checks the pinned TLC 1.7.4 JAR. Set `TLA2TOOLS` for a local copy of the same JAR or `JAVA` for a specific Java binary. Each run prints its evidence directory. It contains the model, each config, and the TLC log with the shortest counterexample.

`PASS` means the invariant held across the model's reachable states. `COUNTEREXAMPLE` means the named historical or deliberately broken variant violated the invariant. The runner fails if a current invariant breaks or a negative control stops detecting its defect.

Use the pstack `/statechart` skill to read each result. Give it the evidence model and the config for the result. Follow the shortest path in the report.

## Coverage

The [TLA+ model](model/TimerSafety.tla) chooses one scenario per run. It checks the order of events and models each synchronous callback as one step. The bounds are two copy attempts, one hydration in either system theme, one upload with an optional valid JSON prefix, one replacement debounce effect, and two successive theme requests.

| Source and action | Safety invariant and user impact |
| --- | --- |
| [ShareButton.handleCopy and copyWithTextarea](../../../unt-grade-distribution/src/components/ShareButton.tsx) | `NoFalseCopySuccess` requires a successful clipboard operation before “Copied!” appears. `LatestCopyResult` keeps an earlier completion from replacing the latest reported outcome. `NoOldCopyReset` keeps an earlier timer from clearing a more recent confirmation. |
| [ThemeToggle](../../../unt-grade-distribution/src/components/ThemeToggle.tsx) and [useTheme](../../../unt-grade-distribution/src/hooks/useTheme.ts) | `ThemeMatchesSnapshot` expects a placeholder before the browser snapshot and the matching control when React adopts it. The historical timer left the placeholder after the snapshot was ready. |
| [readBoundedText](../../../unt-grade-distribution/src/lib/request-body.ts) | `ExpiredUploadIs408` requires cancellation and a 408 when an expired read settles. A valid-looking partial upload must never become a successful request. `ExpiredReadIsCancelled` also covers a response whose deadline elapsed before its reader opened. |
| [useDebounce](../../../unt-grade-distribution/src/hooks/useDebounce.ts) | `NoObsoleteDebounce` requires the effect that publishes a value to be the active one. Removing its cleanup lets old input publish after the replacement effect starts. |
| [setDarkTheme](../../../unt-grade-distribution/src/lib/theme.ts) and [fallback CSS](../../../unt-grade-distribution/src/app/globals.css) | `NoObsoleteFallbackCleanup` requires that only the latest fallback timer remove the transition class. `SettledThemeMatchesRequest` requires the last requested theme after all pending callbacks run. |

The crossfade model starts in either theme. Every request advances the sequence number, even if the page already has the requested theme. A queued callback may apply its theme only when its number still matches the latest request. The `legacy` variant drops this check. To reproduce the failure, request dark mode on a light page, request light mode again, then run the queued dark update.

The upload scenario assumes one readable body within the byte limit. It starts with a fresh deadline or an expired signal supplied by the [Redis client](../../../unt-grade-distribution/src/lib/rate-limit.ts). The legacy reader always started its own timer. The model stops at the reader's 408 error. The proxy maps Redis failures to 503. Removing the first deadline check lets an expired read start without cancellation. Removing the check after each read can accept a valid JSON prefix after cancellation.

The model treats timers as events when their callbacks can run. It assumes serialized JavaScript callbacks and stream cancellation that settles pending reads. Browser paint, the exact animation durations, OS clipboard contents, and progress when the event loop stalls are outside the model. Test-only sleeps and unrelated fetch deadlines are outside the coverage.

## Replay and update

Run the code replays with the app's locked npm dependencies installed and rustup available.

```sh
cd unt-grade-distribution
npm run build:api
node --import tsx --test src/components/ShareButton.test.tsx src/components/ThemeToggle.test.tsx src/lib/request-body.test.ts src/app/api/search-log/route.test.ts ../.agents/skills/verify-timer-safety/scripts/replay.test.mjs
```

The last replay checks both directions of the crossfade race. Run `npm run test:bombadil -- --grep @preferences` from the app directory to exercise system preference changes and manual theme switches in the browser.

The source sync commit is `a607adc6bda3bb334100b2b0e82301c15db182aa`. Compare the covered source files with that commit after a change. Confirm each changed callback, schedule guard, or cleanup against the corresponding model action. Replay unexpected traces against the code before changing the model. Use a scratch copy to reintroduce a broken guard, run the model variant and code replay, then repeat on the intended source. Move the sync commit only after both checks describe the new code. Use `/maintain-formal-verification-skill` for later updates.
