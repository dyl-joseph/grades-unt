#!/usr/bin/env bash
set -euo pipefail

# Compile on the build host so the Node addon matches the runtime's libc and CPU.
if ! command -v rustup >/dev/null; then
  case "$(uname -m)" in
    x86_64) checksum=b1c8cb14e30889e7e2999e6b69e62d9e9b9ffc0f4df8180564d306d9680e6c55 ;;
    aarch64) checksum=9f608c142e0e38a78957d0661ba1dfaf0b6fb37184cfaa4b9a0aa57af6184282 ;;
    *) echo "Unsupported Rust build host" >&2; exit 1 ;;
  esac
  tools=$(mktemp -d)
  trap 'rm -rf -- "$tools"' EXIT
  export CARGO_HOME="$tools/cargo" RUSTUP_HOME="$tools/rustup"
  export PATH="$CARGO_HOME/bin:$PATH"
  curl -fsSL --retry 3 "https://static.rust-lang.org/rustup/archive/1.29.3/$(uname -m)-unknown-linux-gnu/rustup-init" -o "$tools/rustup-init"
  echo "$checksum  $tools/rustup-init" | sha256sum -c -
  chmod +x "$tools/rustup-init"
  "$tools/rustup-init" -y --no-modify-path --profile minimal --default-toolchain none
fi
(cd rust && rustup toolchain install --no-self-update)
npm run build
