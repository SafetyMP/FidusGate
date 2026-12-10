#!/usr/bin/env bash
# GitHub-hosted Linux x86_64. The repository's lean-toolchain pins Lean itself.
set -euo pipefail
: "${RUNNER_TEMP:?Expected a GitHub Actions runner temporary directory}"
: "${GITHUB_PATH:?Expected a GitHub Actions path file}"
[[ "$(uname -s)-$(uname -m)" == Linux-x86_64 ]] || { echo 'Expected Linux x86_64' >&2; exit 1; }

archive=elan-x86_64-unknown-linux-gnu.tar.gz
work="$(mktemp -d "$RUNNER_TEMP/elan.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT
cd "$work"
curl --fail --silent --show-error --location --retry 3 --proto '=https' \
  "https://github.com/leanprover/elan/releases/download/v4.5.0/$archive" --output "$archive"
printf '%s  %s\n' '797beeb1244d07a6887942f85b32b5c03339c5a69adbb24ffa6ca747eb6bd5e4' "$archive" | sha256sum --check --strict
tar -xzf "$archive" elan-init
./elan-init -y --no-modify-path --default-toolchain none
printf '%s\n' "${ELAN_HOME:-$HOME/.elan}/bin" >> "$GITHUB_PATH"
