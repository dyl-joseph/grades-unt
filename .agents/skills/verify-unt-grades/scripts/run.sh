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
mkdir rust
cp -R "$app"/rust/{Cargo.toml,Cargo.lock,build.rs,package.json,rust-toolchain.toml,src} rust/
cp "$app"/{package.json,package-lock.json,next.config.ts,postcss.config.mjs,tsconfig.json} .
cp "$scripts/../tests"/{playwright.config.cjs,journeys.spec.cjs} .
npm ci --no-audit --no-fund
npm run build:api
if [[ ${1:-} == --bombadil ]]; then
  shift
  cp "$app"/bombadil/*.{js,mjs,ts} .
  echo 'nextConfig.devIndicators = false;' >> next.config.ts
  ./node_modules/.bin/playwright install chromium
fi
mkdir -p prisma/data/spot
cat > prisma/data/fixture.csv <<'CSV'
COURSE NAME,SECTION NUMBER,TEACHER NAME,YEAR,TERM,A,B,C,D,F,P,NP,W,I
CSCE 1100 - Verification Algorithms,001,"Fixture,Ada",2026,Spring,3,1,0,0,0,0,0,0,0
CSCE 1100 - Verification Algorithms,002,"Fixture,Nora",2025,Fall,0,2,2,0,0,0,0,0,0
MATH 1200 - Verification Algebra,003,"Fixture,Ada",2025,Fall,1,0,0,0,1,0,0,0,0
MUSI 1300 - Verification Ensemble,004,"Example,Lee",2025,Summer,0,0,0,0,0,1,1,1,1
ART 1400 - Verification Studio,005,"Example,Lee",2026,Spring,0,0,0,1,0,0,0,0,0
CSV
cat > prisma/data/spot/fixture.csv <<'CSV'
YEAR,TERM,PREFIX,NUMBER,SECTION,RATING,CEI,RESPONSES,ENROLLED,EVALUATION
2026,Spring,CSCE,1100,001,4.5,6.0,3,4,algorithms-spring
2025,Fall,CSCE,1100,002,3.5,,1,4,algorithms-fall
CSV
MASTER_PASSPHRASE=verify-local PBKDF2_ITERATIONS=1000 npm run encrypt
env -i HOME="$HOME" PATH="$PATH" TMPDIR="${TMPDIR:-/tmp}" \
  VERIFY_PORT="${VERIFY_PORT:-3197}" VERIFY_EVIDENCE="$evidence" \
  NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_DATA_KEY=verify-local \
  ./node_modules/.bin/playwright test "$@" 2>&1 | tee "$evidence/run.log"
