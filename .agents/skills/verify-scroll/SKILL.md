---
name: verify-scroll
description: Verify long course pages remain painted while scrolling, including Safari/WebKit, after layout, background, theme, or chart changes.
---

1. Run `scripts/ci-local.sh`, then `npm --prefix unt-grade-distribution run test:e2e` (first `npx playwright install --with-deps chromium firefox webkit` in `unt-grade-distribution`).
2. Look at the screenshots in `unt-grade-distribution/test-results`, especially the last section after the theme switch. On a failure, open the retained trace.
3. Linux and SwiftShader runs do not prove native macOS GPU behavior. When the change touches backgrounds, theme switching, or charts, open a real course in Safari and Chrome on a Mac. Scroll slowly and quickly to the last section and back, switch themes, and confirm the text and bars stay painted.

Never weaken a pixel or visibility check to make a rendering failure pass. Report every browser engine you could not run as unverified, and name the projects that did run.
