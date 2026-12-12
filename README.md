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

Run `scripts/ci-local.sh`. CI runs the same script, plus the Redis and browser suites.

### Browser checks for every pull request

GitHub Actions runs Bombadil and the Playwright grade journeys on an isolated Linux runner. To reproduce locally with Node 22 or 24, Bash, and Chrome on Linux or Apple silicon, run this from the repository root.

```sh
npm --prefix unt-grade-distribution run test:bombadil
```

The command installs locked dependencies and Playwright Chromium in a temporary test environment. It encrypts synthetic grades and starts a local server. Set `VERIFY_PORT` if port 3197 is busy. To run one case, append `-- --grep "explores course"`.

Bombadil allows 40 seconds for the home page to accommodate browser startup and 10 seconds for each of the other six starting pages. Each trace must contain a click. The [specification](unt-grade-distribution/bombadil/spec.ts) checks browser errors, grade averages, comparison totals, semester filters, and saved counts. It instruments external JavaScript files because rewriting the inline theme script causes a React hydration error. [Playwright journeys](.agents/skills/verify-unt-grades/tests/journeys.spec.cjs) cover specific outcomes such as copying a link, downloading a PDF, and querying MCP. A random run cannot guarantee every click sequence.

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
