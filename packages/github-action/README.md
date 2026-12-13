# FidusGate receipt and workflow checks

This local JavaScript action checks selected GitHub event expressions in workflow files and verifies receipt signatures for up to five recent commits visible from the workspace. A successful result establishes only these checks. A valid signature alone cannot establish who controls the signing key, whether the signed payload describes the corresponding commit, whether a tool ran, or whether the checkout contains all history.

## Prepare a trusted checkout

The repository contains TypeScript source. The action entry point `dist/index.js` is generated locally and imports a workspace dependency. Referencing the unbuilt package directly from a remote workflow will fail. Keep the installed workspace dependencies and compiled packages in place during execution.

From the FidusGate repository root, use Node 22 and npm 10.9.2 for the build. Use a Linux or macOS runner for the tests, which use a temporary POSIX Git stub.

```sh
npm ci
npm run build -w @fidusgate/core-types
npm run build -w @fidusgate/crypto-utils
npm run build -w @fidusgate/github-action
npm test -w @fidusgate/github-action
```

Use a runner supporting Node 24 JavaScript actions, with Git on PATH. Check out enough history for the intended review, such as `fetch-depth: 0` for the full history. A shallow checkout limits the check to available commits. After checkout and the build steps, invoke the action from the workspace root.

```yaml
- name: Check recent receipt signatures
  uses: ./packages/github-action
  with:
    fidusgate_root_key: ${{ vars.FIDUSGATE_ROOT_PUBLIC_KEY }}
```

Configure that variable independently with the trusted Ed25519 public key in hex-encoded SPKI DER format. Never supply a private key. Only run trusted action and build code, especially in privileged workflows.

## Receipt inputs

Each checked commit needs a base64-encoded JSON receipt in a `[fidusgate:receipt:…]` marker in its message or a JSON file at `.memory/receipts/<full-commit-hash>.json`. The local cache is ignored by Git. Provision any required cache files on the runner before using the action. An embedded receipt takes precedence over a cached receipt.

Unavailable, empty or malformed history fails the check, as do missing or unverifiable receipts. A missing workflow directory skips only the workflow expression check.
