# solana-smart-contract

Create Solana accounts, fund them, and move SOL between them — from an interactive
CLI or a small web page. Built on [`@solana/web3.js`](https://solana-labs.github.io/solana-web3.js/).

## Setup

```bash
npm install
cp .env.example .env
```

`.env` selects the network. It defaults to a local validator; change `RPC_URL` to
point anywhere:

```bash
RPC_URL=http://127.0.0.1:8899        # local
RPC_URL=https://api.devnet.solana.com # devnet
PORT=3000
```

A shell variable overrides `.env`, so a one-off run needs no edit:

```bash
RPC_URL=https://api.devnet.solana.com npm run cli
```

## Running a local validator

```bash
solana-test-validator --rpc-port 8899 --reset
```

`--reset` starts from a clean ledger. If 8899 is already in use the validator
hangs on `Initializing...` instead of reporting the conflict — check with
`lsof -nP -iTCP:8899 -sTCP:LISTEN` and use `--rpc-port 8999` (and the matching
`RPC_URL`) if something holds it.

## Usage

```bash
npm run cli     # interactive menu
npm run web     # web interface on http://localhost:3000
```

Both support the same four actions:

| Action | What it does |
|---|---|
| Create account | Generates a keypair and saves it to `keys/<name>.json` |
| Balances | Reads each account's balance from the cluster |
| Deposit | Requests SOL from the cluster faucet — local and devnet only |
| Transfer | Sends SOL from one account to any address |

Withdrawing is a transfer to an address outside `keys/`, so it uses the same path.

## Layout

```
src/config.js    RPC connection and SOL/lamport conversion
src/wallet.js    keypair create, load, list — same JSON format as solana-keygen
src/actions.js   getBalance, deposit, transfer, withdraw
src/cli.js       interactive CLI
src/server.js    HTTP API + serves index.html
src/index.html   web interface
keys/            generated keypairs (gitignored)
```

`actions.js` confirms transactions by polling `getSignatureStatuses` over HTTP
rather than subscribing over a websocket, so it works against endpoints that
restrict or don't expose websockets.

## Note

`keys/` holds unencrypted private keys and is gitignored. These are for local and
test networks only — never send mainnet funds to them.
