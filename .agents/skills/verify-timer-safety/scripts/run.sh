#!/usr/bin/env bash
set -euo pipefail

skill="$(cd "$(dirname "$0")/.." && pwd)"
evidence="$(mktemp -d "${TMPDIR:-/tmp}/unt-timer-safety.XXXXXX")"
jar="${TLA2TOOLS:-${XDG_CACHE_HOME:-$HOME/.cache}/unt-grades/tla2tools-v1.7.4.jar}"
url=https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar
digest=936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88

verify_jar() {
  if command -v sha256sum >/dev/null; then
    sha256sum "$1"
  else
    shasum -a 256 "$1"
  fi | cut -d ' ' -f 1 | grep -qx "$digest"
}

if [ ! -f "$jar" ] && [ -z "${TLA2TOOLS:-}" ]; then
  mkdir -p "$(dirname "$jar")"
  curl --fail --location --silent --show-error "$url" -o "$evidence/tla2tools.jar"
  verify_jar "$evidence/tla2tools.jar"
  mv "$evidence/tla2tools.jar" "$jar"
fi
verify_jar "$jar" || { echo "Expected the pinned TLC 1.7.4 JAR at $jar" >&2; exit 1; }
jar="$(cd "$(dirname "$jar")" && pwd)/$(basename "$jar")"
cp "$skill/model/TimerSafety.tla" "$evidence/"
echo "TLC evidence: $evidence"
cd "$evidence"

check() {
  local scenario="$1" variant="$2" invariant="$3" expected="$4"
  local run="$scenario-$variant-$invariant" result=0
  cat > "$run.cfg" <<CFG
INIT Init
NEXT Next
CHECK_DEADLOCK FALSE
CONSTANTS
  Scenario = "$scenario"
  Variant = "$variant"
INVARIANT $invariant
CFG
  "${JAVA:-java}" -XX:+UseParallelGC -cp "$jar" tlc2.TLC \
    -workers 1 -metadir "$run.states" -config "$run.cfg" TimerSafety.tla > "$run.log" 2>&1 || result=$?
  if [ "$expected" = pass ] && [ "$result" -eq 0 ]; then
    echo "PASS $scenario $variant $invariant"
  elif [ "$expected" != pass ] && [ "$result" -eq 12 ] &&
    grep -Eq "^Error: Invariant $invariant (is violated|is violated by the initial state)" "$run.log"; then
    echo "$expected $scenario $variant $invariant"
  else
    cat "$run.log" >&2
    echo "Unexpected TLC result for $run (exit $result)" >&2
    return 1
  fi
}

for invariant in NoFalseCopySuccess LatestCopyResult NoOldCopyReset; do
  check share current "$invariant" pass
  check share legacy "$invariant" COUNTEREXAMPLE
done
check hydrate current ThemeMatchesSnapshot pass
check hydrate legacy ThemeMatchesSnapshot COUNTEREXAMPLE
check upload current ExpiredUploadIs408 pass
check upload legacy ExpiredUploadIs408 pass
check upload no-abort-check ExpiredUploadIs408 COUNTEREXAMPLE
check upload current ExpiredReadIsCancelled pass
check upload no-entry-check ExpiredReadIsCancelled COUNTEREXAMPLE
check debounce current NoObsoleteDebounce pass
check debounce no-cleanup NoObsoleteDebounce COUNTEREXAMPLE
check fallback current NoObsoleteFallbackCleanup pass
check fallback no-cleanup NoObsoleteFallbackCleanup COUNTEREXAMPLE
check crossfade current SettledThemeMatchesRequest pass
check crossfade legacy SettledThemeMatchesRequest COUNTEREXAMPLE
