# solana-smart-contract

Create Solana accounts, fund them, and move SOL between them — from an interactive
CLI or a small web page. Built on [`@solana/web3.js`](https://solana-labs.github.io/solana-web3.js/).

![The web interface: action buttons, an open Create account panel, and the accounts table with an expanded transaction history](docs/screenshot.png)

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
solana-test-validator --rpc-port 8899 --limit-ledger-size 10000
```

`--limit-ledger-size` is not optional in practice. The validator produces a block
roughly every 400ms and writes a vote transaction into each one, so `test-ledger/`
grows by about 5 GB per hour **with no activity at all**. The flag caps how many
shreds are retained; without it the directory reaches gigabytes within the hour.

State lives in `test-ledger/`, so restarting resumes where you left off and funded
accounts keep their SOL. Add `--reset` to discard it and start from a fresh
genesis — useful for a clean test run, but it zeroes every balance:

```bash
solana-test-validator --rpc-port 8899 --limit-ledger-size 10000 --reset
```

Keypairs in `keys/` survive a reset either way — they are local files. Only their
on-chain balances go, which is why an account can read `0` after a reset.

**If port 8899 is already taken**, two things go wrong at once and neither says
so plainly: the validator hangs on `Initializing...` rather than reporting the
conflict, and this app talks to whatever *is* on the port. Requests then fail
with that process's error instead of a Solana one — a 404, an HTML page, or
similar. Both the CLI and the web page check the endpoint on startup and warn
when it isn't a Solana RPC, but the fix is to find the conflict:

```bash
lsof -nP -iTCP:8899 -sTCP:LISTEN
```

Then either stop that process, or move both the validator and `RPC_URL` to a
free port:

```bash
solana-test-validator --rpc-port 8999 --limit-ledger-size 10000
# .env
RPC_URL=http://127.0.0.1:8999
```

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
| History | Per-account transaction list with amounts, fees and status (web only) |
| Delete | Removes the keypair file — irreversible (web only) |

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
