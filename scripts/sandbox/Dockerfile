# Standardized lightweight FidusGate sandbox environment
FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS node-base

# Debian backported the tar 8 security fixes to tar 7, which npm 10 requires.
# Keep the signed archive's package revision, copyright and changelog visible.
FROM node-base AS tar-backport
RUN apk add --no-cache dpkg
ADD --checksum=sha256:dd50f9425eb1d614f1cc8f6772b7ff6b2aa71213651d82b23b5878a90af8de0a https://snapshot.debian.org/file/2bd05751182efeab0722b67da1d934cd926642cd /tmp/node-tar.deb
RUN test "$(dpkg-deb -f /tmp/node-tar.deb Version)" = '7.5.24+~4.0.1-2' && \
    dpkg-deb -x /tmp/node-tar.deb /out && \
    dpkg-deb -e /tmp/node-tar.deb /out/usr/share/doc/node-tar/DEBIAN

FROM node-base
COPY --from=tar-backport /out/usr/share/doc/node-tar /usr/share/doc/node-tar
COPY --from=tar-backport /out/usr/share/nodejs/tar /tmp/node-tar

# Install bash and git for full repository auditing compatibility
RUN apk add --no-cache bash git diffutils

# Keep the project's npm 10 CLI and refresh affected bundled dependencies only
# within their declared ranges. Verify every archive before extraction.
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
test ! -e tar/node_modules
rm -rf tar
mv /tmp/node-tar tar
test "$(node -p "require('./tar/package.json').version")" = 7.5.24
cd /
test "$(npm --version)" = 10.9.11
npm ls --global --offline --all --omit=dev --ignore-scripts >/dev/null
SH

RUN <<'SH'
set -eu
cd /usr/local/lib/node_modules/npm/node_modules
# npm/pacote#565 targets v19. Its helper is byte-identical to the pinned
# nested v20.0.2 release. Preserve all other v19 behavior and metadata.
helper=pacote/lib/util/add-git-sha.js
echo "971ab30cf8aeffeb2ebe8d52578a8fbf75fa2e92b4a658523d74955055acc3d3  $helper" | sha256sum -c -
cp "@npmcli/metavuln-calculator/node_modules/$helper" "$helper"
echo "3128ab5fd57c59379ede787491b4071d7140e4bf306a8d38a4e0b7f586d1d085  $helper" | sha256sum -c -

# sigstore/sigstore-js#1657 corrects the UTF-8 byte count in DSSE.
# Extract only the dependency-free helper. Its original Apache-2.0 license
# and exports match the bundled module. This does not fix certificateOIDs.
dsse=@sigstore/core/dist/dsse.js
echo "950fddee6b5070ddc0ab923d3ce74a7368475bc0fcbcfb200a4019a9da61bc91  $dsse" | sha256sum -c -
wget -q -O /tmp/dsse.tgz https://registry.npmjs.org/@sigstore/core/-/core-3.2.1.tgz
echo "b1ebd091f75345f83c709f9a4e5be06c2c0f80adc7f42c0ab469008367998a3e  /tmp/dsse.tgz" | sha256sum -c -
tar -xzOf /tmp/dsse.tgz package/dist/dsse.js > "$dsse"
echo "f9ed81710343a411eb1035f0c79e654c87cb932cda42dbb7e6150b8e5303bdb4  $dsse" | sha256sum -c -
rm /tmp/dsse.tgz
cd /
npm ls --global --offline --all --omit=dev --ignore-scripts >/dev/null
SH

WORKDIR /workspace
