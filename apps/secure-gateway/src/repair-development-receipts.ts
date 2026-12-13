import { FidusGateDatabase } from '@fidusgate/database';
import {
  createDevelopmentReceiptSeeds,
  isLegacyDevelopmentReceiptSeed,
} from './development-receipts';
import { readGatewaySigner } from './gateway-signer';

// Explicit offline maintenance command. Stop the gateway first. It never adds a
// verification exception or rewrites anything except the exact legacy seed set.
export function repairDevelopmentReceiptSeeds(): string {
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.FIDUSGATE_RUNTIME === 'production' ||
    process.env.DATABASE_URL
  ) {
    throw new Error('Receipt seed repair is restricted to the development JSON store.');
  }
  const signingKeys = readGatewaySigner();
  if (!signingKeys) throw new Error('A complete existing gateway signing keypair is required.');
  return new FidusGateDatabase().repairLegacyDevelopmentReceipts(
    isLegacyDevelopmentReceiptSeed,
    () => createDevelopmentReceiptSeeds(signingKeys),
  );
}

if (require.main === module) {
  try {
    const backup = repairDevelopmentReceiptSeeds();
    console.log(
      `Replaced only the legacy development seed receipts. Original bytes backed up at ${backup}`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Receipt seed repair failed.');
    process.exitCode = 1;
  }
}
