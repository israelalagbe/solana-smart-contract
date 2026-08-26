# solana-smart-contract

Create Solana accounts, fund them, and move SOL between them — from an interactive
CLI or a small web page. Built on [`@solana/web3.js`](https://solana-labs.github.io/solana-web3.js/).

![The web interface: action buttons, an open Create account panel, and the accounts table with an expanded transaction history](docs/screenshot.png)

## Installation

| Tool | Version | Needed for |
|---|---|---|
| Node.js | 20.12+ | running the CLI and web server |
| Solana CLI | 2.0+ | `solana-test-validator` only — not needed against devnet |

Node 20.12 is the floor because `src/config.js` reads `.env` with
`process.loadEnvFile()`, which landed in 20.12 and 21.7. That keeps the project
free of a dotenv dependency.

```bash
# Node.js — via nvm, or from nodejs.org
nvm install 20

# Solana CLI — skip if you only ever point RPC_URL at devnet
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
```

The Solana installer appends its bin directory to `PATH` in your shell profile,
which only takes effect in a new shell. Export it for the current one if needed:

```bash
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
```

Verify:

```bash
node --version              # v20.12.0 or newer
solana --version            # only if you installed it
```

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

`RPC_URL` names a Solana cluster, and every action in this app — balances,
airdrops, transfers — is a request to it. **Nothing works unless something is
actually listening at that address.**

For devnet that something is Solana's own infrastructure, already running:

```bash
RPC_URL=https://api.devnet.solana.com
```

For `http://127.0.0.1:8899` there is no such infrastructure. A local cluster is
just a process on your machine, and if you haven't started one, the address is
empty — requests fail with `fetch failed` and the app warns that the endpoint is
not a Solana RPC. So a local `RPC_URL` means running the validator yourself, in
its own terminal, for as long as you want the app to work:

```bash
solana-test-validator --rpc-port 8899 --limit-ledger-size 10000
```

That gives you a private one-node cluster with an unlimited faucet and no rate
limits — the reason to prefer it over devnet for everyday work. It is also
completely isolated: its own genesis, no peers, and no knowledge of devnet or
mainnet, so an account funded there shows `0` here even with the same keypair.

### `--limit-ledger-size`

Not optional in practice. The validator produces a block roughly every 400ms and
writes a vote transaction into each one, so `test-ledger/` grows by about 5 GB per
hour **with no activity at all**. The flag caps how many shreds are retained.

### `--reset`

State lives in `test-ledger/`, so restarting resumes where you left off and funded
accounts keep their SOL. Add `--reset` to discard it and start from a fresh
genesis — useful for a clean test run, but it zeroes every balance:

```bash
solana-test-validator --rpc-port 8899 --limit-ledger-size 10000 --reset
```

Keypairs in `keys/` survive a reset either way — they are local files. Only their
on-chain balances go, which is why an account can read `0` after a reset.

### If port 8899 is already taken

Two things go wrong at once and neither says so plainly: the validator hangs on
`Initializing...` rather than reporting the conflict, and this app talks to
whatever *is* on the port. Requests then fail with that process's error instead
of a Solana one — a 404, an HTML page, or similar. Both the CLI and the web page
check the endpoint on startup and warn when it isn't a Solana RPC, but the fix is
to find the conflict:

```bash
lsof -nP -iTCP:8899 -sTCP:LISTEN
```

Then either stop that process, or move **both** the validator and `RPC_URL` to a
free port — they have to agree, or you are back to an empty address:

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
