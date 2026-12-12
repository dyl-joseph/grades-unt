#!/usr/bin/env bash
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
app=$(cd "$scripts/../../../../unt-grade-distribution" && pwd)
mkdir -p "$app/build/verification"
evidence=$(mktemp -d "$app/build/verification/run.XXXXXXXX")
scratch=$(mktemp -d "${TMPDIR:-/tmp}/unt-grades.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
echo "Evidence: $evidence"
echo "Scratch: $scratch"
cd "$scratch"
cp -R "$app/src" "$app/tools" .
cp "$app"/{package.json,package-lock.json,next.config.ts,postcss.config.mjs,tsconfig.json} .
cp "$scripts/../tests"/{playwright.config.cjs,journeys.spec.cjs} .
npm ci --no-audit --no-fund
if [[ ${1:-} == --bombadil ]]; then
  shift
  cp "$app"/bombadil/{explore.spec.mjs,spec.ts} .
  echo 'nextConfig.devIndicators = false;' >> next.config.ts
  ./node_modules/.bin/playwright install chromium
fi
mkdir -p prisma/data
cat > prisma/data/fixture.csv <<'CSV'
COURSE NAME,SECTION NUMBER,TEACHER NAME,YEAR,TERM,A,B,C,D,F,P,NP,W,I
CSCE 1100 - Verification Algorithms,001,"Fixture,Ada",2026,Spring,3,1,0,0,0,0,0,0,0
CSCE 1100 - Verification Algorithms,002,"Fixture,Nora",2025,Fall,0,2,2,0,0,0,0,0,0
MATH 1200 - Verification Algebra,003,"Fixture,Ada",2025,Fall,1,0,0,0,1,0,0,0,0
CSV
MASTER_PASSPHRASE=verify-local PBKDF2_ITERATIONS=1000 npm run encrypt
env -i HOME="$HOME" PATH="$PATH" TMPDIR="${TMPDIR:-/tmp}" \
  VERIFY_PORT="${VERIFY_PORT:-3197}" VERIFY_EVIDENCE="$evidence" \
  NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_DATA_KEY=verify-local \
  ./node_modules/.bin/playwright test "$@" 2>&1 | tee "$evidence/run.log"
