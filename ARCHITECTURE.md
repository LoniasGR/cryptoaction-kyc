# CryptoAction Architecture

## Scope and Sources of Truth

CryptoAction is a KYC application with a React single-page frontend, a FastAPI metadata API, PostgreSQL, Kubo IPFS, Keycloak, and a Solidity contract (on a Hardhat JSON-RPC network for demonstration purposes).

| Concern | Current source of truth |
| --- | --- |
| Applicant name, email, document CID, Keycloak subject, wallet address, and submission timestamps | PostgreSQL |
| Identity-document bytes | IPFS |
| Applicant wallet address, integrity digest, and application status | KYC smart contract |
| User identity and `User` / `Admin` roles | Keycloak access token |
| Wallet account and transaction signing | Connected browser wallet (MetaMask through wagmi) |

The backend stores and serves application metadata and documents. It does not read from or write to the contract. The frontend obtains contract status and digest directly from the connected wallet's RPC provider and joins that data with API metadata by wallet and digest. The database has no KYC status or active column; both are contract-derived. The optional SQL `expiringAt` field is not currently maintained by contract decisions.

## Runtime Components

```mermaid
flowchart LR
  user["Applicant"] --> browser["React / Vite frontend"]
  admin["Administrator"] --> browser

  browser -->|"OIDC login, PKCE"| keycloak["Keycloak\ncryptoaction realm"]
  browser -->|"Bearer-token REST API"| api["FastAPI backend"]
  browser -->|"wagmi / JSON-RPC"| rpc["Hardhat node"]
  wallet["MetaMask"] -->|"account and transaction signer"| browser

  api -->|"verify JWT and roles"| keycloak
  api --> sql[("PostgreSQL\nApplication metadata")]
  api -->|"add / cat"| ipfs["Kubo IPFS API"]
  rpc --> contract["KYC Smart Contract\nApplication state"]

  ipfs --> doc["Identity-document bytes"]
```

`compose.yml` starts Keycloak, PostgreSQL, and IPFS. Hardhat, FastAPI, and the Vite frontend are run separately. FastAPI creates its SQL tables and initializes the IPFS client during startup. The frontend uses a wagmi configuration for the local `Cryptoaction` chain (chain ID `31337`), a local RPC endpoint, and the configured contract address.

## Frontend and API Responsibilities

The frontend uses Keycloak OIDC with PKCE for application identity and roles. Authenticated routes also require a connected wallet; the wallet route redirects users to connect MetaMask and switches the connection to the configured chain. Wallet connection and Keycloak login are distinct requirements.

The FastAPI routes currently provide:

| Route | Access | Responsibility |
| --- | --- | --- |
| `POST /kyc` | User role; Admin users are explicitly rejected | Upload a document to IPFS and persist application metadata |
| `POST /kyc/wallet-challenge` | User role; Admin users are explicitly rejected | Create a one-time challenge for a wallet and application digest |
| `GET /kyc` | Admin role | List stored application metadata and compute each record's digest |
| `GET /kyc/me` | User role | Return the subject's latest application, optionally filtered by wallet |
| `GET /kyc/me/applications` | User role | List the subject's application history |
| `GET /kyc/{blockchain_address}` | Admin role | Return metadata for an applicant wallet and computed digest |
| `GET /ipfs/{file_hash}` | No authentication | Fetch document bytes from IPFS and stream them inline |

There are no backend KYC statistics or approve/reject endpoints in the current router. The frontend calculates administrator statistics from on-chain status queries and submits decisions directly to the contract.

## Applicant Submission

```mermaid
sequenceDiagram
  autonumber
  actor User as Applicant
  participant FE as Frontend
  participant Wallet as MetaMask
  participant HC as KYC contract
  participant API as FastAPI backend
  participant IPFS as IPFS
  participant DB as Database

  User->>FE: Sign in, connect wallet, enter details, select document
  FE->>FE: Create request fingerprint
  FE->>API: Request wallet challenge for submission and digest
  API-->>FE: One-time challenge and expiry
  FE->>Wallet: Request challenge signature
  Wallet-->>FE: Signature
  FE->>Wallet: Request create KYC Request
  Wallet->>HC: Sign and submit transaction
  HC->>HC: Create request in pending state
  HC-->>FE: Transaction on-chain completes
  FE->>API: POST /kyc with fields, document, and signed challenge
  API->>API: Verify user and wallet signature
  API->>IPFS: Upload document
  IPFS-->>API: Return stored document CID
  API->>DB: Verify digest, consume challenge, store user data
  DB-->>API: Persisted application metadata
  API-->>FE: Created response
  FE-->>User: KYC Request submitted
```

The browser computes the CID and application digest, requests a backend challenge tied to the authenticated user, wallet and digest, and asks the connected wallet to sign it. It then calls `createKYCApplication(bytes32)`. The contract records `msg.sender` as the applicant. After the transaction completes, the frontend separately posts the form data, file and signed challenge to the API. The backend verifies the signature without reading the chain, independently uploads the file, checks the resulting digest, and consumes the challenge atomically with the database insert.

The user page lists metadata for all applications belonging to the signed-in
user. It matches applications to on-chain history for the connected wallet by
wallet and digest; status and active state for other wallets require connecting
those wallets. Missing or ambiguous matches are displayed as unavailable.

This flow deliberately has no backend web3 transaction or signer. It spans two independent systems: if the contract transaction succeeds but the API/IPFS operation fails, the chain can contain an application without a matching metadata row. The UI reports the transaction hash and submission ID for reconciliation rather than silently treating the two writes as atomic.

## Administrator Review

```mermaid
sequenceDiagram
  autonumber
  actor Admin as Administrator
  participant FE as Frontend
  participant Wallet as MetaMask
  participant HC as KYC contract
  participant API as FastAPI backend
  participant DB as Database
  participant IPFS as IPFS

  Admin->>FE: Sign in, connect evaluator wallet
  FE->>HC: Read all applications and status counts
  HC-->>FE: On-chain addresses, data fingerprints, and statuses
  FE->>API: GET KYC Requests with token
  API->>DB: Read applicant metadata
  API-->>FE: Metadata and recomputed data fingerprints
  FE->>FE: Join records by wallet - verify integrity
  FE-->>Admin: KYC Requests
  Admin->>FE: Open KYC Request and view document
  FE->>API: GET user's data
  FE->>API: GET user's files
  API->>IPFS: Fetch user's documents
  IPFS-->>FE: Stream document
  FE-->>Admin: KYC Request view
  Admin->>Wallet: Approve or Reject
  Wallet->>HC: Submit decision transaction
  HC-->>FE: Decision transaction completes
```

The administrator view combines the API's SQL metadata with `getAllKycApplications()` results from the contract. It matches by wallet and digest and refuses ambiguous matches. Approval and rejection are signed by the connected wallet and call `decideKYCVersion` for the selected on-chain version; the API does not persist a decision.

Keycloak's `Admin` role protects the metadata list/detail API calls and controls the frontend's application role paths. Separately, the contract's evaluator allowlist controls on-chain administrator reads and decisions; existing evaluators can add or remove evaluators. An authenticated Keycloak administrator therefore also needs to connect a wallet present in that allowlist to use the on-chain admin functionality.

## Contract Model

```mermaid
classDiagram
  class KYC {
    +address[] kycEvaluators
    +createKYCApplication(bytes32)
    +haveApplied()
    +decideKYC(address, bool)
    +decideKYCVersion(address, uint256, bool)
    +revokeKYCVersion(address, uint256)
    +getLatestKYCApplication(address) Application
    +getKYCStatus(address) KYCStatus
    +getAllKycApplications() Application[]
    +getAllKycByStatus(KYCStatus) address[]
  }
  class Application {
    +uint256 version
    +bool active
    +address user
    +bytes32 digest
    +KYCStatus status
    +uint256 expirationDate
  }
  class KYCStatus {
    <<enumeration>>
    Unknown = 0
    Accepted = 1
    Rejected = 2
    Pending = 3
    Revoked = 4
    Expired = 5
  }
  KYC --> Application : stores history per address
  Application --> KYCStatus
```

`createKYCApplication` appends a pending, inactive application. An evaluator can approve an individual version, making it active for 365 days without deactivating earlier approvals. Revocation is also version-specific; getters report expired applications as inactive. The latest version and the active applications are therefore distinct. Applicant-only reads require the applicant's account, while list and status-filter reads require an evaluator.

The Ignition module configures Hardhat account 0 (`0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266`) as the local evaluator. The frontend's development configuration uses contract address `0x5fbdb2315678afecb367f032d93f642f64180aa3`.

## Data and Integrity

```mermaid
flowchart TB
  form["fullName, email, blockchainAddress, selected file"]
  file["Selected document"]
  cid["Browser-calculated CID"]
  digest["SHA-256 of stable JSON\n(submissionId, fullName, email, blockchainAddress, idFileHash)"]
  contract["KYC contract\nwallet address, digest, status"]
  api["FastAPI"]
  ipfs["IPFS\nuploaded document bytes"]
  db["PostgreSQL\nprofile fields, API-returned CID,\nwallet address, subject, timestamps"]

  form --> digest
  file --> cid --> digest
  digest --> contract
  form --> api
  file --> api --> ipfs
  ipfs -->|"stored CID"| db
  form --> db
  db -->|"recomputed digest"| digest
```

The intended digest is:

$$
\mathrm{digest} = \mathrm{SHA256}(\mathrm{stableJSON}(\mathrm{submissionId}, \mathrm{fullName}, \mathrm{email}, \mathrm{blockchainAddress}, \mathrm{idFileHash}))
$$

The frontend uses `json-stable-stringify` and Web Crypto SHA-256, then prefixes the hexadecimal digest with `0x` for the contract call. The backend uses sorted, compact `json.dumps` and `hashlib.sha256`, returning the digest without the prefix; the frontend adds `0x` when comparing that value with the contract's `bytes32`. The frontend computes the CID from the selected file, whereas the backend uploads the bytes independently and stores IPFS's returned CID. Digest verification therefore relies on both CID implementations returning the same value and on both JSON serializations remaining compatible. The frontend compares the on-chain digest to the digest recomputed from API metadata; a mismatch is displayed as invalid or modified metadata.

PostgreSQL stores application metadata with an integer application ID, a Keycloak subject UUID, and a unique per-user version. Contract versions are scoped to a wallet, not a user. IPFS stores document content. The API's `/ipfs/{file_hash}` route streams content with a detected MIME type but does not enforce document ownership or require authentication; an IPFS CID is not an access-control mechanism.

## Security Boundaries and Limitations

| Boundary | Current control | Limitation |
| --- | --- | --- |
| Browser identity | Keycloak OIDC with PKCE and a one-time signed wallet challenge bound to the user and application | The signature proves wallet control at signing time, not permanent ownership or transaction confirmation; offline verification does not support ERC-1271 wallets |
| Frontend to API | Axios attaches/refreshed Keycloak bearer token; FastAPI verifies JWT signature, audience, and Keycloak signing algorithm | CORS currently allows all origins with credentials |
| REST authorization | `User` / `Admin` roles are read from the `cryptoaction-backend` client roles | API role does not grant on-chain evaluator privileges |
| Browser to contract | MetaMask supplies account and signs transactions; contract checks applicant/evaluator permissions | Local chain and fixed development configuration are not a production network setup |
| Document retrieval | API fetches content from Kubo | `/ipfs/{file_hash}` is unauthenticated and does not check ownership or role |
| Metadata integrity | Frontend compares SQL-derived digest with the contract digest | CID and serialization compatibility are required; the chain transaction and metadata write are not atomic |
| Local services | PostgreSQL and Kubo API are bound to loopback in Compose | Kubo's swarm ports are published on the host interfaces |

The private-key-entry flow described in older versions of this document has been removed: the frontend now uses a connected MetaMask account instead of accepting a user's private key. This does not make the rest of the setup production-ready; chain configuration, evaluator provisioning, API-origin policy, and document authorization still require deployment-specific controls.

## Development Setup

The local development sequence is:

1. Start the local Hardhat node in `smart-contracts`.
2. Deploy the KYC contract using the Ignition module on the localhost network.
3. Start Keycloak, PostgreSQL, and IPFS with `docker compose up -d`.
4. Start FastAPI from `backend`.
5. Start the Vite frontend from `frontend`.

The wallet must be connected to the local chain (chain ID `31337`), and its account must be funded for transactions. The frontend and backend-related environment/configuration values are maintained separately; after a new contract deployment, ensure the frontend's configured contract address points to that deployment. Only the frontend currently performs contract calls.
