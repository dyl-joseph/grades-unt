# Encrypted static-data workflow

CSV exports are encrypted offline into one blob per course plus `public/encrypted/manifest.json`. The site fetches the manifest and only the blobs it needs, then decrypts them in the browser.

## Build the data

Put the source CSVs in `prisma/data/` (git-ignored), then run:

```bash
MASTER_PASSPHRASE="your-strong-passphrase" npm run encrypt
```

Commit the regenerated `public/encrypted/`. The encryptor reads every CSV in `prisma/data/`, merges sections of the same course, and stops with the file, row and missing columns if a CSV lacks a required column or a row has no `YEAR`/`TERM`.

Other source shapes convert into that CSV first:

- Relational table exports (`courses_rows.csv`, `instructors_rows.csv`, `sections_rows.csv`) go in `prisma/data/relational/`, then run `npm run convert:relational`.
- Long-form exports with one row per grade bucket: `npm run pivot:grades -- --input path/to/export.csv --out prisma/data/grades.csv` (or `--sheet-url` for a public Google Sheet).

## SPOT evaluations

UNT's SPOT section report comes from a public information request and identifies instructors only by `Username` and `Emp ID`. **Never commit the report or copy those columns anywhere.** Convert it, which keeps only identifier-free columns:

```bash
npm run convert:spot -- --input "path/to/PIR Request - SPOT - 2026 Spring.xlsx"
```

The next `npm run encrypt` merges `prisma/data/spot/*.csv` into matching sections and logs how many ratings it attached. A low count usually means that semester's grade CSV is missing.

## Key

Pages decrypt with `NEXT_PUBLIC_DATA_KEY`, which must equal the `MASTER_PASSPHRASE` used to encrypt. That key ships to every browser, so the encryption only resists scraping; it is not secrecy. To rotate the key, re-encrypt with a new passphrase and replace `public/encrypted/`.
