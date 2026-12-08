# grades-unt

## Choosing classes is a gamble. It shouldn't be.

You do not always know what you are signing up for until it is too late. `grades-unt` makes UNT grade distributions easier to browse by course and instructor.

**Live site:** [untgrades.app](https://untgrades.app)

The Next.js app lives in `unt-grade-distribution/`; the Chrome extension lives in `extension/`.

The public website reads **encrypted static data deployed with the site**, not live Postgres queries; the browser decrypts each course with `NEXT_PUBLIC_DATA_KEY`. Agents can query the same data through the read-only [MCP endpoint](unt-grade-distribution/public/llms.txt). Requests are rate-limited, and production needs a shared Redis REST counter before deployment ([RATE_LIMITS.md](unt-grade-distribution/RATE_LIMITS.md)). Client-side encryption is not access control.

## Development workflow

1. Start from an up-to-date `main`.
2. Create a separate branch for each change, for example `feat/...`, `fix/...`, `perf/...`, or `docs/...`.
3. Commit with a conventional message.
4. Push the branch and open a PR into `main`.
5. Wait for automated checks and review before merging.

## Checks

Run `scripts/ci-local.sh`. CI runs the same script, plus the Redis and browser suites.

## Maintainers

- [Dylan Joseph](https://github.com/dyl-joseph)
- [Gautham Nair](https://github.com/GauthamRNair)
- [Akhil Tumati](https://github.com/YouSoMoose)

## Initial contributors

- [Sai Are](https://github.com/FrostNinja397)

## Planned features

- **More historical coverage** — expand beyond the currently imported semesters as additional source exports become available.
- **Smarter client aggregates** — keep compare-page aggregation fast by precomputing or indexing more summary data in the encrypted manifest layer without reintroducing a live database dependency for public reads.
