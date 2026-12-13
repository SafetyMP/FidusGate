# Standardized lightweight FidusGate sandbox environment
FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498

# Install bash and git for full repository auditing compatibility
RUN apk add --no-cache bash git diffutils

# Keep the project's npm 10 CLI and refresh affected bundled dependencies only
# within their declared ranges. Verify every registry archive before extraction.
RUN <<'SH'
set -eu
install_package() {
    name="$1" version="$2" sha256="$3" dest="$4"
    wget -q -O /tmp/package.tgz "https://registry.npmjs.org/$name/-/$name-$version.tgz"
    echo "$sha256  /tmp/package.tgz" | sha256sum -c -
    mkdir /tmp/package
    tar -xzf /tmp/package.tgz -C /tmp/package --strip-components=1
    # Retain the nested dependencies that belong to this version range.
    if [ "$name" != npm ] && [ -d "$dest/node_modules" ]; then
        mv "$dest/node_modules" /tmp/package/
    fi
    rm -rf "$dest"
    mv /tmp/package "$dest"
    rm /tmp/package.tgz
}
cli=/usr/local/lib/node_modules/npm
install_package npm 10.9.11 3ffefbb855a4fe1789b2bb94b529a3e8cd2f16b2a8b87cdef4c0a3c2085983ff "$cli"
cd "$cli/node_modules"
install_package brace-expansion 2.1.8 eb26e9fe6cb6d92d79fe866c567552d5a052749c5438f2eda737639605c7ab5a brace-expansion
install_package cross-spawn 7.1.2 0410553aef3843250cad63603c4d808217ac1ed9f16381879b8617696f64c101 cross-spawn
install_package ip-address 10.7.7 d27db183ade3e8200fe4e49f9a22b43cb17863deff9db8d732b34fcefdcc316a ip-address
install_package pacote 20.0.2 4d45d9b01cb00c324ebb14bcb8dbd422dcc31ae8351463d59a8617627d73fe4e @npmcli/metavuln-calculator/node_modules/pacote
install_package picomatch 4.0.7 697b463be3cdbd9ffc8f4194fd5019a69ddf95875fb703d78b2b115cc9e740a8 picomatch
install_package postcss-selector-parser 7.2.1 4c4f8cd6dcf08fce4cbf1b1514aebbc5036da6b2aa1f4b7674a6ad62b8584956 postcss-selector-parser
install_package tar 7.5.24 c6720e7bb10839d1bc01261741b12ec0e5f46d16f15f5e5691ce6bae561d85f6 tar
cd /
test "$(npm --version)" = 10.9.11
npm ls --global --offline --all --omit=dev --ignore-scripts >/dev/null
SH

WORKDIR /workspace
