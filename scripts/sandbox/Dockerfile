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
# and exports match the bundled module.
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

# Backport sigstore/sigstore-js#1658 (Apache-2.0) to the existing npm tree.
# Keep v2 timestamp and transparency-log verification unchanged.
RUN <<'SH'
set -eu
cd /usr/local/lib/node_modules/npm/node_modules
sha256sum -c - <<'BEFORE'
8e2067981d52721988a681543e9e04973ce30e40ea8c8ce65632f7d059089634  sigstore/dist/config.js
145d96bf6a6acf3de36d57818720b749842a120b8a4087451abde3b6cd8818ab  @sigstore/verify/dist/key/index.js
0eed090524c902628dcb6031df51a56c46a2324a10d302e1fb369ca4fb72cc8d  @sigstore/verify/dist/policy.js
faf70df5e1e92197f59886fdf5b41779dc0b4a3c77b50d7ed8cfc963caadeb72  @sigstore/verify/dist/verifier.js
BEFORE
cp sigstore/LICENSE @sigstore/verify/LICENSE
wget -q -O /tmp/client.tgz https://registry.npmjs.org/sigstore/-/sigstore-4.1.1.tgz
wget -q -O /tmp/verify.tgz https://registry.npmjs.org/@sigstore/verify/-/verify-3.1.1.tgz
echo "4d7ecc73cd9559457209adab0d9a64c50145e5cb1286de92abc75f0a140928a0  /tmp/client.tgz" | sha256sum -c -
echo "66fba97654e6850703065d461678965f604aba69f6f792b3fed316a6ffba4154  /tmp/verify.tgz" | sha256sum -c -
tar -xzOf /tmp/client.tgz package/dist/config.js > sigstore/dist/config.js
tar -xzOf /tmp/verify.tgz package/dist/key/index.js > @sigstore/verify/dist/key/index.js
tar -xzOf /tmp/verify.tgz package/dist/policy.js > @sigstore/verify/dist/policy.js
rm /tmp/client.tgz /tmp/verify.tgz
git apply - <<'PATCH'
--- a/@sigstore/verify/dist/verifier.js
+++ b/@sigstore/verify/dist/verifier.js
@@ -124,6 +124,11 @@
         if (policy.extensions) {
             (0, policy_1.verifyExtensions)(policy.extensions, identity.extensions);
         }
+        // Local backport of sigstore/sigstore-js#1658 under Apache-2.0.
+        // Check that the OIDs of the signer match the policy
+        if (policy.oids) {
+            (0, policy_1.verifyOIDs)(policy.oids, identity.oids);
+        }
     }
 }
 exports.Verifier = Verifier;
PATCH
sha256sum -c - <<'AFTER'
14b5f29f03aba5a34c541ec864775dc29b0fca19b968d43e8ad4a3aad00d1e94  sigstore/dist/config.js
9298103950bc64ca9986e54b968a84a53424395540999e2da215eb214f61e6f8  @sigstore/verify/dist/key/index.js
d220912ead5720f07773ef5e190e72a8cb41462cb5b9855ab0604d6d5ec385e7  @sigstore/verify/dist/policy.js
cb6cba9bcf15161b88db2728d3d56bce97190d3a5d5a4243e62ac5b8b615cb36  @sigstore/verify/dist/verifier.js
AFTER
SH

# Backport GHSA-3g3m-2fjr-6pw4. glob 10.5.0 and 13.0.6 share identical
# walkers. Retain v10 metadata and its ISC license alongside the donor notice.
RUN <<'SH'
set -eu
cd /usr/local/lib/node_modules/npm/node_modules/glob
wget -q -O /tmp/walker.tgz https://registry.npmjs.org/glob/-/glob-13.0.7.tgz
echo "58342994ba61c09d9c27365d0930195c5583fe31e80c1683544805cebc065fd4  /tmp/walker.tgz" | sha256sum -c -
echo "1138ced9d5429681a1740af32d13391a38184a3376d1d9d56eea64b7a43274a1  dist/commonjs/walker.js" | sha256sum -c -
tar -xzOf /tmp/walker.tgz package/dist/commonjs/walker.js > dist/commonjs/walker.js
echo "4eca6e1f2fd9c9ef7469977a12c7e9bd6503bc7a9257ccdc8e79b346ec34fccd  dist/commonjs/walker.js" | sha256sum -c -
echo "71bd3640e36da79efdfd8217110349b37d85b936ac2e623547c9569cc2bd4137  dist/commonjs/walker.js.map" | sha256sum -c -
tar -xzOf /tmp/walker.tgz package/dist/commonjs/walker.js.map > dist/commonjs/walker.js.map
echo "76bfa5ab84f1533545bd0e5a240c0a7ebacc0ea77a51ab70d3e0e68d69e8bdb9  dist/commonjs/walker.js.map" | sha256sum -c -
echo "3e15af549ecc74d8691982d571168fd4b0e38b494c2cbb3edcfb8f97d4036ac6  dist/esm/walker.js" | sha256sum -c -
tar -xzOf /tmp/walker.tgz package/dist/esm/walker.js > dist/esm/walker.js
echo "8afedbdf3bb2bddaf37ee3ef4b393b76a5a99c80ef12aaedd2160a77c2effadb  dist/esm/walker.js" | sha256sum -c -
echo "a45f6bb9ab6b792fc5da11e6f05037a9c3007087c1658fe145896c59c803aedb  dist/esm/walker.js.map" | sha256sum -c -
tar -xzOf /tmp/walker.tgz package/dist/esm/walker.js.map > dist/esm/walker.js.map
echo "6a8be0dc02f4d44735381aacce4391168cfe6ad24f8fa645162046849432c1cc  dist/esm/walker.js.map" | sha256sum -c -
tar -xzOf /tmp/walker.tgz package/LICENSE.md > LICENSE.walker.md
echo "a49c9ba464796f65b59fca3f1e6ca40912df1e859f575383223f7ec6c5baae09  LICENSE.walker.md" | sha256sum -c -
echo "dist/{commonjs,esm}/walker.js and .js.map are from glob 13.0.7 under LICENSE.walker.md." > WALKER-BACKPORT.txt
rm /tmp/walker.tgz
SH

# Adapt minimatch's upstream escaping and work limits to v9. Keep its own
# brace-expansion API and validate every changed file before and after.
RUN <<'SH'
set -eu
cd /usr/local/lib/node_modules/npm/node_modules
sha256sum -c - <<'BEFORE'
55e384815856f5708dad6e501aa47314bc08dcb4b90d11db85e413716f948c17  minimatch/dist/commonjs/escape.js
ff3e0dd4664576cfe078c3b494724d7cf2f691cdf960304e354e7c34fa6b5a30  minimatch/dist/commonjs/unescape.js
a958a41536f57484cc427a03a10a6a094eb062a004c58261add4dbb6dd77bbda  minimatch/dist/commonjs/index.js
1e510823c9fbc36771c4c1b5edc1a4a5fce1cc443634c19a843d02280acd4639  minimatch/dist/esm/escape.js
4c52110a7053ca74d659226519e2d977d10ccbba0305d514d2aeffa78e1583f5  minimatch/dist/esm/unescape.js
8772b7fc5d3c741723b3839a43f929d9d9262121c5a74535638fa40c92cc1e6d  minimatch/dist/esm/index.js
BEFORE
mkdir /tmp/mm1 /tmp/mm13
wget -q -O /tmp/mm1/source.tgz https://registry.npmjs.org/minimatch/-/minimatch-11.0.1.tgz
wget -q -O /tmp/mm13/source.tgz https://registry.npmjs.org/minimatch/-/minimatch-11.0.13.tgz
echo '8e6e370e8cc4d4d0d9e6b041f5ef888dbd9a15b5bdb1957794fe8eef6d60ac62  /tmp/mm1/source.tgz' | sha256sum -c -
echo '6c24296e1466adafd2c788925673b5f87e2b18b54483a6af2331a0dd031cf942  /tmp/mm13/source.tgz' | sha256sum -c -
tar -xzf /tmp/mm1/source.tgz -C /tmp/mm1
tar -xzf /tmp/mm13/source.tgz -C /tmp/mm13
node <<'JS'
const fs = require('node:fs')
const read = file => fs.readFileSync(file, 'utf8')
function segment(source, start, stop) {
  const from = source.indexOf(start)
  const to = source.indexOf(stop, from)
  if (from < 0 || to < 0) throw Error('Unexpected minimatch source')
  return source.slice(from, to)
}
for (const format of ['commonjs', 'esm']) {
  const dir = 'minimatch/dist/' + format
  const file = dir + '/index.js'
  const newer = read('/tmp/mm13/package/dist/' + format + '/index.js')
  const older = read('/tmp/mm1/package/dist/' + format + '/index.js')
  const call = format === 'commonjs' ? '(0, brace_expansion_1.default)' : 'expand'
  const setup = '    firstPhasePreProcess(globParts) {\n'
  const phase = '    secondPhasePreProcess(globParts) {\n'
  const escape = segment(newer, '    // brace-expansion turns each escaped backslash', '    return ')
    .replace('options[AWE_KEY]', 'options.allowWindowsEscape')
  const limits = segment(newer, setup, '        let didSomething')
    .replace('limit(this.options.braceExpandMax) ?? DEFAULT_BRACE_EXPAND_MAX', '100_000')
  const guard = segment(newer, '                    // Check before changing parts', '                    didSomething = true;')
  const anchor = '                    didSomething = true;\n                    // edit parts in place'
  const push = '                    globParts.push(other);'
  const updated = read(file)
    .replace('    return ' + call + '(pattern);', () => escape + '    return ' + call + '(p);')
    .replace(setup, () => limits)
    .replace(anchor, () => guard + anchor)
    .replace(push, () => '                    splitCells += addedCells;\n' + push)
    .replace(phase, () => segment(older, phase, '        for (let i = 0;'))
  fs.writeFileSync(file, updated)
  for (const helper of ['escape.js', 'unescape.js']) {
    fs.copyFileSync('/tmp/mm13/package/dist/' + format + '/' + helper, dir + '/' + helper)
  }
}
JS
cp /tmp/mm13/package/LICENSE.md minimatch/LICENSE.backport.md
cat > minimatch/BACKPORT.txt <<'NOTICE'
Downstream npm sandbox adaptation for minimatch 9.0.9
Keeps package.json, ISC license, API entry points and brace-expansion 2.x.
This package is locally modified, with no official upstream v9 backport.
CVE-2026-118764
- First-phase count and work limits adapted from minimatch 11.0.13.
  Uses the default 100,000 rows and 1,000,000 new cells for v9.
- Second-phase comparison cutoff from 11.0.1, upstream 77a0f5c4.
CVE-2026-140006
- Full escape.js and unescape.js from minimatch 11.0.13.
- Brace handling from 11.0.13, adapting upstream 784603e0 to the
  existing v9 import, option name and brace-expansion 2.x API.
Donor code is distributed with LICENSE.backport.md (BlueOak-1.0.0).
Release sources
https://registry.npmjs.org/minimatch/-/minimatch-11.0.1.tgz
https://registry.npmjs.org/minimatch/-/minimatch-11.0.13.tgz
NOTICE
sha256sum -c - <<'AFTER'
951ec60f05bb2ce5b802a81a25608b08b8fc6e972351152477aff6af8425c6dd  minimatch/dist/commonjs/escape.js
dd0b92a14219f1ed26576aec8d9f64f16c406baf22e5687e2f6a6f8e3e928999  minimatch/dist/commonjs/unescape.js
3d2b2cb5ae7ad21c05f7a3148416fab4cee8bcce06e8fd7c4f9016be73b18a72  minimatch/dist/commonjs/index.js
866b7036b62593530a94d0ba5e491ba35b9f41adbccf5cde6174638ad5377592  minimatch/dist/esm/escape.js
086e89a76750f429bed13a7c00a374254b0c23f46cd7ce54f0e6281d471e6ab5  minimatch/dist/esm/unescape.js
ef263bfb7985565954166a9f1777b606b5f69bb517220b8d4d25be5ee1acee70  minimatch/dist/esm/index.js
2c7c5d22ed5a8ee968c64757710979afcd77438c48b4a265b94e615babd8a901  minimatch/LICENSE.backport.md
51deab60d388dafe05db269d0c131bafb74af77e67cc1d7070b5f91ce4ff3b18  minimatch/BACKPORT.txt
AFTER
rm -rf /tmp/mm1 /tmp/mm13
cd /
npm ls --global --offline --all --omit=dev --ignore-scripts >/dev/null
SH

# Local correction for glob 10.5.0 (ISC). Compile each ignore alternative
# once. With a custom root, keep absolute paths under cwd or root unchanged
# and anchor other slash patterns to root. This preserves the patched walkers.
# Verify the original JS and maps before regenerating them with TypeScript.
RUN <<'SH'
set -eu
cd /usr/local/lib/node_modules/npm/node_modules
sha256sum -c - <<'BEFORE'
793e155177f3b9600432ea3d0978c32ce0c9981c702fff77d587333fc731cfbb  glob/dist/commonjs/ignore.js
61a376b3a97f43a999907a4679d9d6052c7c1201dec4c297511a595bc6214626  glob/dist/commonjs/ignore.js.map
e0c4fd1231423017907978530f4af1b04bbb3152f4206d869bd8ccc3c68264e2  glob/dist/esm/ignore.js
a471753e46f07cfe80fd43c6c22450463f2bccc6479359c4b4a1f491f11f2dc8  glob/dist/esm/ignore.js.map
BEFORE
wget -q -O /tmp/typescript.tgz https://registry.npmjs.org/typescript/-/typescript-5.9.3.tgz
echo "10e108c9cf7d5f2879053dff18515fb405abf2ccef63eaaf017d9c571687a1d3  /tmp/typescript.tgz" | sha256sum -c -
tar -xzOf /tmp/typescript.tgz package/lib/typescript.js > /tmp/typescript.js
echo "3ae902c92cc44dace175c0e69e13a4b0899f6983c6121d76b9ab8dd5795e7675  /tmp/typescript.js" | sha256sum -c -
node - /tmp/typescript.js <<'JS'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const ts = require(process.argv[2])
function patch(source) {
  return source
    .replace("import { Minimatch, MinimatchOptions }","import { escape, Minimatch, MinimatchOptions }")
    .replace("import { Path }","import { Path, PathScurryPosix, PathScurryWin32 }")
    .replace("  mmopts: MinimatchOptions","  mmopts: MinimatchOptions\n  #slashRoot = ''\n  #basePath = ''")
    .replace("      nobrace,","      root, cwd, scurry,\n      nobrace,")
    .replace("    }: GlobWalkerOpts,","    }: GlobWalkerOpts & { scurry?: { cwd: Path } },")
    .replace("    this.mmopts = {",`    if (root !== undefined) {
      const Scurry = platform === 'win32' ? PathScurryWin32 : PathScurryPosix
      const base = scurry?.cwd ?? new Scurry(cwd).cwd
      const prefix = (full: string) => {
        const posix = platform === 'win32' ? full.split('\\\\').join('/') : full
        return escape(posix.replace(/\\/$/, ''))
      }
      this.#slashRoot = prefix(base.resolve(root).fullpath())
      this.#basePath = prefix(base.fullpath())
    }
    this.mmopts = {`)
    .replace("      const m = new Minimatch(p.globString(), this.mmopts)",`      // This alternative has already been brace-expanded.
      const options = { ...this.mmopts, nobrace: true }
      const glob = p.globString()
      const full = (prefix: string) => {
        if (!prefix) return false
        const name = this.mmopts.nocase ? glob.toLowerCase() : glob
        const path = this.mmopts.nocase ? prefix.toLowerCase() : prefix
        return name === path || name.startsWith(path + '/')
      }
      const anchor = this.#slashRoot && p.root() === '/' &&
        !full(this.#slashRoot) && !full(this.#basePath)
      const m = new Minimatch(anchor ? this.#slashRoot + glob : glob, options)`)
}

for (const format of ['commonjs', 'esm']) {
  const path = 'glob/dist/' + format + '/ignore.js'
  const original = fs.readFileSync(path + '.map', 'utf8')
  const map = JSON.parse(original)
  const source = map.sourcesContent[0]
  function compile(input) {
    const result = ts.transpileModule(input, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: format === 'esm' ? ts.ModuleKind.ESNext : ts.ModuleKind.CommonJS,
        inlineSources: true, sourceMap: true,
      },
      fileName: 'ignore.ts',
      reportDiagnostics: true,
    })
    assert.equal(result.diagnostics.length, 0)
    const output = JSON.parse(result.sourceMapText)
    output.sources = map.sources
    return { js: result.outputText, map: JSON.stringify(output) }
  }
  const before = compile(source)
  assert.equal(before.js, fs.readFileSync(path, 'utf8'))
  assert.equal(before.map, original)
  const after = compile(patch(source))
  fs.writeFileSync(path, after.js)
  fs.writeFileSync(path + '.map', after.map)
}
JS
sha256sum -c - <<'AFTER'
68f25465a04bfe7c08a3ef96c40f353c1d53108391c3397452db64b39758868c  glob/dist/commonjs/ignore.js
769b224bbaece686c95f2042e380c0e0d61ee2a74639679fe57e679e69cffa20  glob/dist/commonjs/ignore.js.map
4b0c8fb6915533cddab50007d71902385b47244149d218204cf1b4e0c71420cb  glob/dist/esm/ignore.js
8b026b3720c93bcf2642a41fed4507934ab234dcf5f2a5df10b257bdcac1061e  glob/dist/esm/ignore.js.map
AFTER
rm /tmp/typescript.js /tmp/typescript.tgz
cd /
npm ls --global --offline --all --omit=dev --ignore-scripts >/dev/null
SH

WORKDIR /workspace
