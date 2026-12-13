process.env.FIDUSGATE_TEST = 'true';
import test from 'node:test';
import { generateKeyPair } from '@fidusgate/crypto-utils';
import assert from 'node:assert';
import {
  allowTsEvaluatorFallback,
  assertProductionPrerequisites,
  isExplicitDemoRuntime,
  isProductionRuntime,
  ProductionPrerequisiteError,
  shouldFailClosedOnDaemonError,
} from './production-profile';

test('production-profile', async (t) => {
  await t.test('detects production markers', () => {
    assert.strictEqual(isProductionRuntime({ FIDUSGATE_RUNTIME: 'production' }), true);
    assert.strictEqual(isProductionRuntime({ NODE_ENV: 'production' }), true);
    assert.strictEqual(isProductionRuntime({ NODE_ENV: 'development' }), false);
  });

  await t.test('DISABLE_AUTH requires explicit demo runtime', () => {
    assert.strictEqual(isExplicitDemoRuntime({ FIDUSGATE_RUNTIME: 'demo' }), true);
    assert.strictEqual(isExplicitDemoRuntime({ NODE_ENV: 'development' }), false);
    assert.strictEqual(
      isExplicitDemoRuntime({ FIDUSGATE_RUNTIME: 'demo', NODE_ENV: 'production' }),
      false
    );
  });

  await t.test('unset defaults deny TS fallback and host/auth bypass flags', () => {
    assert.strictEqual(allowTsEvaluatorFallback({}), false);
    assert.strictEqual(shouldFailClosedOnDaemonError({}), true);
    assert.strictEqual(allowTsEvaluatorFallback({ FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true' }), true);
    assert.strictEqual(
      allowTsEvaluatorFallback({
        FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true',
        NODE_ENV: 'production',
      }),
      false
    );
  });

  await t.test('allows demo without prerequisites', () => {
    assert.doesNotThrow(() => assertProductionPrerequisites({ NODE_ENV: 'development' }));
    assert.doesNotThrow(() => assertProductionPrerequisites({ FIDUSGATE_RUNTIME: 'demo' }));
    assert.throws(
      () =>
        assertProductionPrerequisites({
          FIDUSGATE_RUNTIME: 'production',
          DISABLE_AUTH: 'true',
          DATABASE_URL: 'postgres://x',
          OIDC_ISSUER: 'https://issuer.example',
          OIDC_AUDIENCE: 'fidusgate',
          KMS_PROVIDER: 'local-test-double',
        }),
      ProductionPrerequisiteError
    );
  });

  await t.test('requires OIDC in production', () => {
    assert.throws(
      () =>
        assertProductionPrerequisites({
          FIDUSGATE_RUNTIME: 'production',
          DATABASE_URL: 'postgres://x',
          KMS_PROVIDER: 'aws',
        }),
      /OIDC_ISSUER/
    );
  });

  await t.test('requires a daemon token for explicit and default URLs in production', () => {
    assert.throws(
      () =>
        assertProductionPrerequisites({
          FIDUSGATE_RUNTIME: 'production',
          DATABASE_URL: 'postgres://x',
          OIDC_ISSUER: 'https://issuer.example',
          OIDC_AUDIENCE: 'fidusgate',
          KMS_PROVIDER: 'aws',
          CEDAR_DAEMON_URL: 'http://localhost:50051/authorize',
        }),
      /CEDAR_DAEMON_TOKEN/
    );
    const configured = {
      FIDUSGATE_RUNTIME: 'production',
      DATABASE_URL: 'postgres://x',
      OIDC_ISSUER: 'https://issuer.example',
      OIDC_AUDIENCE: 'fidusgate',
      KMS_PROVIDER: 'aws',
      CEDAR_DAEMON_URL: 'http://localhost:50051/authorize',
      CEDAR_DAEMON_TOKEN: 'test-daemon-token-not-for-production',
    };
    const keys = generateKeyPair();
    for (const token of [undefined, '', '   ']) {
      assert.throws(() => assertProductionPrerequisites({
        ...configured,
        CEDAR_DAEMON_URL: undefined,
        CEDAR_DAEMON_TOKEN: token,
        MASTER_PUBLIC_KEY_HEX: keys.publicKeyHex,
        MASTER_PRIVATE_KEY_HEX: keys.privateKeyHex,
      }), /CEDAR_DAEMON_TOKEN/);
    }
    assert.throws(() => assertProductionPrerequisites(configured), /MASTER_PUBLIC_KEY_HEX/);
    assert.throws(() => assertProductionPrerequisites({
      ...configured, MASTER_PUBLIC_KEY_HEX: keys.publicKeyHex,
    }), /MASTER_PRIVATE_KEY_HEX/);
    assert.doesNotThrow(() => assertProductionPrerequisites({
      ...configured,
      MASTER_PUBLIC_KEY_HEX: keys.publicKeyHex,
      MASTER_PRIVATE_KEY_HEX: keys.privateKeyHex,
    }));
  });

  await t.test('forbids TS evaluator fallback flag in production', () => {
    assert.throws(
      () =>
        assertProductionPrerequisites({
          FIDUSGATE_RUNTIME: 'production',
          DATABASE_URL: 'postgres://x',
          OIDC_ISSUER: 'https://issuer.example',
          OIDC_AUDIENCE: 'fidusgate',
          KMS_PROVIDER: 'aws',
          FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true',
        }),
      /FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK/
    );
  });
});
