#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Cargo may lock serde_with's optional chrono support without enabling it.
# Guard the selected packages (including build and dev dependencies) separately
# from advisory scans of the complete lockfiles. See RUSTSEC-2026-0543.
for crate in cedar-daemon cedar-wasm; do
  echo "Checking active dependencies for $crate"
  cargo tree --manifest-path "packages/$crate/Cargo.toml" \
    --locked --all-features --target all --color never --prefix none --format '{p}' |
    awk -v root="$crate" '
      (NR == 1 && $1 != root) || $2 !~ /^v[0-9]/ {
        print "Unexpected cargo tree output for " root > "/dev/stderr"
        exit 1
      }
      $1 == "chrono" {
        print root " activates chrono " $2 " (RUSTSEC-2026-0543)" > "/dev/stderr"
        exit 1
      }
      END {
        if (!NR) {
          print "Missing cargo tree output for " root > "/dev/stderr"
          exit 1
        }
      }'
done
