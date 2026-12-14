# Development receipt seeds

The gateway creates three signed development-example receipts when this process creates a new JSON receipt store. It signs them only after resolving the active gateway keypair, then links hashes oldest-to-newest and stores them newest-first. Every seed must pass the existing signature and chain verifiers before persistence. Their reasons explicitly state that no tool was executed; the scenario-set digest is not a claim that Cedar evaluated these examples.

A confirmed administrator reset supplies a fresh set signed by the same active gateway key. Production and configured PostgreSQL paths do not generate development seeds. The gateway leaves existing receipt files alone, including intentionally empty ledgers. Reads fail on malformed files, non-array values or files removed after initialization.

## Before restarting an existing checkout

Stop the gateway and any other writers. Preserve a restricted backup of `packages/database/data/` and any `apps/secure-gateway/packages/database/data/` directory outside the checkout. Keep the original signer configuration available through its existing secure storage. Never post key files, environment values or backups in a support request.

If you expected a ledger but `receipts.json` is missing, investigate before starting the gateway or running repair. Database initialization can create an empty file and a new gateway process can seed it with examples. If the signer cache is missing and no explicit or legacy signer is present, development startup can generate a new pair even when receipts already exist. Neither action recovers missing history.

Confirm which signer issued the retained records before resuming writes. A valid chain alone does not establish issuer trust. If the signer is unknown, damaged or retired, keep the original checkout offline and follow [signer recovery](#retired-development-key).

If your platform lacks `O_NOFOLLOW` or `O_NONBLOCK`, the gateway refuses the development signer cache, so configure the original trusted pair through `MASTER_PRIVATE_KEY_HEX` and `MASTER_PUBLIC_KEY_HEX` before startup or repair.

## Repairing the old placeholder records

The older seed consisted of three records with placeholder signatures and no chain links. It cannot become trustworthy by adding hashes. The explicit repair replaces only that exact placeholder set with newly issued development examples and first saves the original bytes to a private `receipts.json.legacy-seed-<id>.bak` file beside the receipt store.

Follow the [backup steps](#before-restarting-an-existing-checkout) first. Repair requires an existing, non-retired signer. For a gateway configured with `MASTER_PRIVATE_KEY_HEX` and `MASTER_PUBLIC_KEY_HEX`, provide the same pair to the repair process. Otherwise it reads `packages/database/data/test-keys.json`. It cannot generate or rotate keys.

With the gateway stopped, run these commands from the same repository root and development environment used to launch it.

```sh
npm run build --workspace=@fidusgate/core-types
npm run build --workspace=@fidusgate/crypto-utils
npm run build --workspace=@fidusgate/database
npm run build --workspace=@fidusgate/secure-gateway
npm run seed:receipts:repair
```

After a successful repair, protect the reported backup and restart the development gateway. Never commit local key material, backups or receipt data.

Repair refuses production, configured PostgreSQL, malformed input, modified legacy fields, extra records, or mixed real/seed logs. The only tolerated variation in the old placeholders is a valid issuance timestamp, because older startup code generated those timestamps dynamically. Refusal preserves an existing receipt file. Stop and investigate any non-seed chain failure separately.

## Verification

- Confirm `/api/receipts/verify-chain` reports `valid: true` and the expected receipt count.
- Verify each receipt individually using `/api/receipts/verify`.
- Tamper only with an in-memory copy: signature verification must reject it even if its chain hash is recomputed.
- Confirm unauthenticated receipt-log access remains rejected.

The automated tests cover these checks, append/reset behavior, two database instances during gateway startup, existing-store preservation, backup fidelity, signer failure, and production guards. Signature verification, chain verification, key trust maps, authorization, and circuit-breaker controls are not relaxed by this change.

## Retired development key

Earlier versions could copy a publicly distributed signing pair from the JSON templates into a fresh checkout. Treat signatures under that pair as untrusted. The gateway, MCP server and seed repair command now reject the retired public fingerprint and mismatched or incomplete keypairs. Production cannot use the local development cache.

If startup reports a retired signer, stop the gateway and preserve the entire store with restricted permissions. Review any systems that trusted its public key, remove that trust, and replace any reuse of the pair. For a clean development environment, start a separate checkout with a fresh, empty data directory. The gateway creates a private, checkout-specific key file. Do not copy the retired cache, relabel old signatures, or run seed repair to make old records appear verified.

The gateway resolves the cache beside the database, regardless of the launch directory. Some older workspace launches stored a second signer under `apps/secure-gateway/packages/database/data/test-keys.json`. If that file exists, local cache selection stops. Preserve both locations and review which key signed the retained records. Never delete or rename a key to get past startup checks.

If you can verify the original signer and it is still trusted, supply that pair explicitly through secure configuration. Setting either `MASTER_PRIVATE_KEY_HEX` or `MASTER_PUBLIC_KEY_HEX` selects explicit configuration ahead of both cache paths. Both must be present and form a matching Ed25519 pair. An empty, partial, mismatched or retired pair stops selection without falling back to disk. A valid pair alone does not establish that it signed the historical receipts. No command here migrates, rotates or replaces an existing key.
