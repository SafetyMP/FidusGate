const path = require('path');
const cryptoUtils = require(path.resolve(__dirname, '../packages/crypto-utils/dist/index.js'));

console.log('🚀 Step 1: Generating a REAL cryptographically secure Ed25519 key pair...');
// This demo only signs a synthetic record in memory. Never touch the gateway store or remote KMS.
const signer = new cryptoUtils.LocalKMSProvider();
const keys = cryptoUtils.generateKeyPair();
console.log('  🗝️ Public Key Hex :', keys.publicKeyHex);

const payload = {
  type: "fidusgate:tamper-demo",
  tool_name: "write_file",
  decision: "allow",
  policy_digest: "sha256:8f413a9de010",
  issued_at: new Date().toISOString(),
  issuer_id: "demo:local",
  reason: "Synthetic demonstration. No tool ran.",
  claimed_issuer_tier: 2
};

console.log('\n🚀 Step 2: Signing the payload using the private key...');
const receipt = signer.signPayload(payload, keys.privateKeyHex, 'demo:local');
console.log('  ✍️ Ed25519 Signature generated successfully:', receipt.signature.sig);

console.log('\n🚀 Step 3: Verifying the authentic receipt...');
const isValid = signer.verifyReceipt(receipt, keys.publicKeyHex);
console.log(`  🔍 Verification Decision: ${isValid ? '✅ VALID (Signature matches payload)' : '❌ INVALID'}`);

console.log('\n🚀 Step 4: Simulating ledger tampering (changing the decision from allow to deny)...');
const tamperedReceipt = JSON.parse(JSON.stringify(receipt));
tamperedReceipt.payload.decision = 'deny'; // Alter the payload

const isTamperedValid = signer.verifyReceipt(tamperedReceipt, keys.publicKeyHex);
console.log(`  🔍 Verification Decision on Tampered Data: ${isTamperedValid ? '✅ VALID' : '❌ TAMPERED/INVALID (Signature verification failed!)'}`);

if (!isValid || isTamperedValid) process.exitCode = 1;
