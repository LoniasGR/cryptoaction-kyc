# Setup

Start Etherium node
```bash
cd smart-contracts
npx hardhat node
```

Create smart contract (new terminal)

```bash
pushd smart-contracts
npx hardhat ignition deploy ignition/modules/KYC.ts --network localhost
popd
```

Configure MetaMask to use the local RPC `http://127.0.0.1:8545` with chain ID
`31337` (not `1337`). Use the frontend's Wallet page to switch networks, and
fund the wallet account for transactions. Set the contract address in
`frontend/src/config/vars.ts` to the address printed by the deployment command.
Restarting a non-persistent local node requires redeploying the contract.

Start docker services:
```bash 
docker compose up -d
```

Start backend:
```bash
cd backend
uv run fastapi dev
```

Start frontend:
```bash
cd frontend
npm run dev
```
