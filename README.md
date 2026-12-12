# grades-unt

## Choosing classes is a gamble. It shouldn't be.

You do not always know what you are signing up for until it is too late. `grades-unt` makes UNT grade distributions easier to browse by course and instructor.

**Live site:** [untgrades.app](https://untgrades.app)

The Next.js app in `unt-grade-distribution/` reads **encrypted static data deployed with the site**; the browser decrypts each course with `NEXT_PUBLIC_DATA_KEY`. The [architecture guide](DOCUMENTATION.md) follows a lookup through the code. Agents can query the same data through the read-only [MCP endpoint](unt-grade-distribution/public/llms.txt). Requests are rate-limited, and production needs a shared Redis REST counter before deployment ([RATE_LIMITS.md](unt-grade-distribution/RATE_LIMITS.md)). Client-side encryption is not access control.

## Development workflow

1. Start from an up-to-date `main`.
2. Create a separate branch for each change, for example `feat/...`, `fix/...`, `perf/...`, or `docs/...`.
3. Commit with a conventional message.
4. Push the branch and open a PR into `main`.
5. Wait for automated checks and review before merging.

## Checks

Install Node 22 or 24, rustup and a C compiler. Run `npm ci --prefix unt-grade-distribution`, then `scripts/ci-local.sh`. The script checks the Rust APIs, Node code and production build.

CI runs the local checks, Redis integration, [standalone load test](unt-grade-distribution/README.md#testing-under-load) and scroll tests on every pull request, merge group and push to `main`. This includes PRs that target another PR's branch. Bombadil runs separately on pull requests and merge groups.

### Browser checks for every pull request

GitHub Actions runs Bombadil and the Playwright grade journeys on an isolated Linux runner. To reproduce locally with the build tools above, Bash and Chrome on Linux or Apple silicon, run this from the repository root.

```sh
npm --prefix unt-grade-distribution run test:bombadil
```

The command installs locked dependencies and Playwright Chromium in a temporary test environment. It encrypts synthetic grades and starts a local server. Set `VERIFY_PORT` if port 3197 is busy. To run one case, append `-- --grep "explores course"`.

The [route list](unt-grade-distribution/bombadil/explore.spec.mjs) must cover every App Router page. Each page runs at 390 × 844 and 1280 × 800. Playwright checks the heading and controls before [Bombadil](unt-grade-distribution/bombadil/browser.js) explores the page. The home page gets 40 seconds for browser startup. Other pages get 10 seconds each. Bombadil instruments JavaScript files only because rewriting the inline theme script causes a React hydration error.

The suite checks control visibility, overlap, keyboard selection, comparison modes, [grade totals and student evaluations](unt-grade-distribution/bombadil/grades.ts) against the encrypted fixture. Additional starting URLs exercise non-letter grades, mixed enrollments and instructor comparisons. [Grade journeys](.agents/skills/verify-unt-grades/tests/journeys.spec.cjs) and [edge cases](unt-grade-distribution/bombadil/edges.spec.mjs) verify specific outcomes such as the exported PDF, chart tooltips, and recovery after a failed request.

Each exploration must record at least two clicks, including one on its starting page. The GitHub Actions summary shows the controls clicked and action counts at each width. Download `bombadil-coverage` for the individual reports and visited routes. Random exploration cannot guarantee every interaction or detect every visual defect.

On failure, download the `bombadil-traces` artifact or open the local evidence directory printed at startup. After `npm ci` in `unt-grade-distribution`, run `npx bombadil browser inspect /path/to/bombadil.bin` or `npx playwright show-trace /path/to/trace.zip`.

## Maintainers

- [Dylan Joseph](https://github.com/dyl-joseph)
- [Gautham Nair](https://github.com/GauthamRNair)
- [Akhil Tumati](https://github.com/YouSoMoose)

## Initial contributors

- [Sai Are](https://github.com/FrostNinja397)

## Planned features

- **More historical coverage** — expand beyond the currently imported semesters as additional source exports become available.
- **Smarter client aggregates** — keep compare-page aggregation fast by precomputing or indexing more summary data in the encrypted manifest layer without reintroducing a live database dependency for public reads.
