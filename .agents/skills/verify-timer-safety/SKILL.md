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

`PASS` means the invariant held across the model's reachable states. `COUNTEREXAMPLE` means the named historical or deliberately broken variant violated the invariant. `FINDING` means the current model violated the invariant. The runner exits successfully when it sees the expected outcomes, including the existing crossfade finding.

Use the pstack `/statechart` skill to read each result. Give it the evidence model and the config for the result. Follow the shortest path in the report.

## Coverage

The [TLA+ model](model/TimerSafety.tla) chooses one scenario per run. It checks the order of events and models each synchronous callback as one step. The bounds are two copy attempts, one hydration in either system theme, one upload with an optional valid JSON prefix, one replacement debounce effect, and two successive theme requests.

| Source and action | Safety invariant and user impact |
| --- | --- |
| [ShareButton.handleCopy and copyWithTextarea](../../../unt-grade-distribution/src/components/ShareButton.tsx) | `NoFalseCopySuccess` requires a successful clipboard operation before “Copied!” appears. `LatestCopyResult` keeps an earlier completion from replacing the latest reported outcome. `NoOldCopyReset` keeps an earlier timer from clearing a more recent confirmation. |
| [ThemeToggle](../../../unt-grade-distribution/src/components/ThemeToggle.tsx) and [useTheme](../../../unt-grade-distribution/src/hooks/useTheme.ts) | `ThemeMatchesSnapshot` expects a placeholder before the browser snapshot and the matching control when React adopts it. The historical timer left the placeholder after the snapshot was ready. |
| [readBoundedJson](../../../unt-grade-distribution/src/lib/request-body.ts) | `ExpiredUploadIs408` requires cancellation and a 408 when an expired read settles. A valid-looking partial upload must never become a successful request. Both deadline implementations satisfy this rule. |
| [useDebounce](../../../unt-grade-distribution/src/hooks/useDebounce.ts) | `NoObsoleteDebounce` requires the effect that publishes a value to be the active one. Removing its cleanup lets old input publish after the replacement effect starts. |
| [setDarkTheme](../../../unt-grade-distribution/src/lib/theme.ts) and [fallback CSS](../../../unt-grade-distribution/src/app/globals.css) | `NoObsoleteFallbackCleanup` requires that only the latest fallback timer remove the transition class. `SettledThemeMatchesRequest` requires the last requested theme after all pending callback updates apply. The current view transition path violates the latter. |

The crossfade trace starts light. Request dark, request light before the dark callback applies, then let the dark callback run. The light request returns early because the DOM is already light. The earlier callback then leaves the DOM dark. The `respect-latest` variant models the intended ordering for comparison.

The model treats timers as events when their callbacks can run. It assumes serialized JavaScript callbacks and stream cancellation that settles pending reads. Browser paint, the exact animation durations, OS clipboard contents, and progress when the event loop stalls are outside the model. Test-only sleeps and unrelated fetch deadlines are outside the coverage.

## Replay and update

Run the code replays with the app's locked npm dependencies installed.

```sh
cd unt-grade-distribution
node --import tsx --test src/components/ShareButton.test.tsx src/components/ThemeToggle.test.tsx src/lib/request-body.test.ts ../.agents/skills/verify-timer-safety/scripts/replay.test.mjs
```

The last theme replay checks that the known failure can still occur. If the theme code starts honoring the latest request, update the replay to assert the new result. Update the corresponding model action and expected result together.

The source sync commit is `629cf37f2172200db486af4832446fc3a0d6d088`. Compare the covered source files with that commit after a change. Confirm each changed callback, schedule guard, or cleanup against the corresponding model action. Replay unexpected traces against the code before changing the model. Use a scratch copy to reintroduce a broken guard, run the model variant and code replay, then repeat on the intended source. Move the sync commit only after both checks describe the new code. Use `/maintain-formal-verification-skill` for later updates.
