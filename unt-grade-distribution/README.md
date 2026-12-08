# UNT Grade Distribution

Next.js app for browsing UNT grade distributions by course and instructor. Pages read the encrypted static data in `public/encrypted/` (see [ENCRYPT_README.md](ENCRYPT_README.md)). The [architecture guide](../DOCUMENTATION.md) follows a lookup through the code.

## MCP server

The deployment serves a read-only Streamable HTTP MCP endpoint at `https://untgrades.app/api/mcp`. Its tools, inputs and paging limits are listed in [`public/llms.txt`](public/llms.txt), which a test keeps in sync with the endpoint. Set `NEXT_PUBLIC_DATA_KEY` in the Vercel project to the key the deployed data was encrypted with.

## Request protection

**Configure the shared Redis REST counter before deploying. Production fails closed with 503 without it.** See [RATE_LIMITS.md](RATE_LIMITS.md).

## Getting started

```bash
npm install
npm run dev
```

Set `NEXT_PUBLIC_DATA_KEY` in `.env` to the key the local blobs were encrypted with. Run the full check suite with `../scripts/ci-local.sh`.
