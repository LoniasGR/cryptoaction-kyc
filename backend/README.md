# Application history

The database stores application metadata and assigns a zero-based version per
user. `GET /kyc/me` returns the user's latest version, optionally filtered by
the `blockchain_address` query parameter. `GET /kyc/me/applications` returns
the user's complete history in descending version order. The database does not
store or determine on-chain approval or active status.

Versions in PostgreSQL are scoped to a user; contract versions are scoped to a
wallet and are not interchangeable. 

On-chain approval and active status are read by the frontend, not the backend.
Its latest-application getter returns the latest submission, which may be pending
while older approved applications remain active. The admin list matches
metadata by wallet and digest; identical digests for the same wallet are
ambiguous and are not assigned a status or review action. Each new submission
includes a unique submission ID in its digest, including renewals with
otherwise identical data.

Wallet transfers are not detected automatically. Previous approvals remain
valid until revoked or expired; the contract provides `revokeKYCVersion` for
revoking a particular version.

## Wallet verification

Before submitting, the authenticated user requests `POST /kyc/wallet-challenge`
with their wallet, submission ID and application digest, then signs the
returned message in MetaMask. `POST /kyc` requires the challenge ID and
signature. The backend verifies the signer and digest without an RPC call, and
consumes the challenge in the same transaction as the application insert.
Challenges expire after 30 minutes and cannot be reused after a successful
insert. If a transaction takes too long, the frontend requests a new challenge.

The challenge verifies control at signing time, not that an on-chain transaction
was confirmed or that the wallet remains under the same person's control.
Offline signature recovery supports externally owned wallets, not ERC-1271
contract wallets. Set `WALLET_CHALLENGE_DOMAIN` and
`WALLET_CHALLENGE_CHAIN_ID` for the deployment; their defaults are
`cryptoaction-local` and `31337`. The chain ID in the signed message is a
domain label, not a backend chain read. Startup creates the new challenge table
if it is missing; existing tables still require a migration when changed.