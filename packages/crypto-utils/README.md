# FidusGate receipt cryptography

**Compatibility change. AWS KMS signing and verification are disabled in every runtime.** The previous adapter sent an incomplete authentication header and labeled RSA signatures as EdDSA. It could also substitute a local signer during development. This package has no authenticated AWS implementation compatible with its receipt format.

The exported `AwsKMSProvider` keeps its method signatures. Signing throws and verification returns `false`. The shared `signPayload` and `verifyReceipt` functions apply the same refusal when any of these settings selects AWS.

- `KMS_PROVIDER=aws` (ignoring case and surrounding whitespace)
- A nonempty `AWS_KMS_KEY_ID`
- A nonempty `AWS_ACCESS_KEY_ID`, including one inherited from a shell or CI runner

This selection takes precedence over other providers and local session attestation checks. No AWS request is sent. Previously issued receipts remain unchanged. Preserve historical records and verify their issuer and signing method independently before relying on them.

For a fresh local demo, use an isolated development environment without cloud credentials or provider settings. Synthetic unit tests can select `LocalKMSProvider` explicitly. Keep production guards enabled. AWS deployments that require receipt signing must remain blocked until an authenticated, compatible provider is available.
