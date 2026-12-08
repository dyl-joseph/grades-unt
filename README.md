# grades-unt

## Choosing classes is a gamble. It shouldn't be.

You do not always know what you are signing up for until it is too late. `grades-unt` makes UNT grade distributions easier to browse by course and instructor.

**Live site:** [untgrades.app](https://untgrades.app)

The Next.js app lives in `unt-grade-distribution/`; the Chrome extension lives in `extension/`.

## What the app uses today

The public website reads from **encrypted static data stored with the deployed site**, not live Postgres queries.

- Course and instructor data is generated from CSV exports during the data-prep workflow.
- The generated files live under `unt-grade-distribution/public/encrypted/`.
- The browser downloads `manifest.json` and only the encrypted blob needed for the selected course or instructor.
- Client-side WebCrypto decrypts the blob with `NEXT_PUBLIC_DATA_KEY`.

## MCP access for agents

The Vercel deployment exposes a read-only Streamable HTTP MCP endpoint at [`https://untgrades.app/api/mcp`](https://untgrades.app/api/mcp). Configure an MCP client to connect to that URL. See the [application README](unt-grade-distribution/README.md#mcp-server) for tool inputs and setup.

## Request protection

Website data files, compatibility APIs, MCP requests, and search logging are rate-limited. Production requires a shared Redis REST counter before deployment. See the [deployment and verification guide](unt-grade-distribution/RATE_LIMITS.md). Client-side encryption is not an access-control guarantee.

## Development workflow

1. Start from an up-to-date `main`.
2. Create a separate branch for each change, for example `feat/...`, `fix/...`, `perf/...`, or `docs/...`.
3. Commit with a conventional message.
4. Push the branch and open a PR into `main`.
5. Wait for automated checks and review before merging.

## Useful commands

```bash
cd unt-grade-distribution
npm install
npm test
npx tsc --noEmit
DATABASE_URL="postgresql://user:***@host:5432/db" DIRECT_URL="postgresql://user:***@host:5432/db" npm run build
```

## Maintainers

- [Dylan Joseph](https://github.com/dyl-joseph)
- [Gautham Nair](https://github.com/GauthamRNair)
- [Akhil Tumati](https://github.com/YouSoMoose)

## Initial contributors

- [Sai Are](https://github.com/FrostNinja397)

## Planned features

- **More historical coverage** — expand beyond the currently imported semesters as additional source exports become available.
- **Smarter client aggregates** — keep compare-page aggregation fast by precomputing or indexing more summary data in the encrypted manifest layer without reintroducing a live database dependency for public reads.
