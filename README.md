# solana-smart-contract

An Anchor workspace for developing and testing Solana programs against a local network.

This document covers environment setup, funding test accounts, running a local validator, and the
failure modes that are easy to misdiagnose. It assumes familiarity with the command line but not with
Solana tooling.

---

## Table of Contents

1. [Toolchain](#toolchain)
2. [Cluster configuration](#cluster-configuration)
   - [Selecting a cluster](#selecting-a-cluster)
   - [The default signer](#the-default-signer)
   - [Setting up a local test network](#setting-up-a-local-test-network)
   - [Setting up a remote test network (devnet / testnet)](#setting-up-a-remote-test-network-devnet--testnet)
   - [Pointing Anchor at a cluster](#pointing-anchor-at-a-cluster)
3. [Keypairs](#keypairs)
4. [Funding an account](#funding-an-account)
5. [Running a local validator](#running-a-local-validator)
6. [surfpool — the alternative local network](#surfpool--the-alternative-local-network)
7. [Scaffolding the Anchor project](#scaffolding-the-anchor-project)
8. [Troubleshooting](#troubleshooting)
9. [Security notes](#security-notes)

---

## Toolchain

### Required

| Tool | Minimum | Purpose |
|---|---|---|
| Rust (`rustc`, `cargo`) | 1.79 | compiles the on-chain program |
| Solana CLI (Agave) | 2.0 | cluster interaction, keypairs, deployment |
| `solana-test-validator` | — | local single-node cluster; ships with the Solana CLI |
| Anchor CLI | 0.30 | framework, build/deploy/test harness |
| `avm` | — | Anchor version manager; installs and pins the Anchor CLI |
| Node.js | 18 LTS | runs Anchor's TypeScript integration tests |
| Yarn | 1.x | `anchor init` scaffolds a Yarn workspace by default |

### Optional

| Tool | Purpose |
|---|---|
| `surfpool` | local network that can fork mainnet or devnet state — see [surfpool](#surfpool--the-alternative-local-network) |

### Installation

```bash
# Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# Solana CLI (Agave) — installs to ~/.local/share/solana/install/active_release/bin
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"

# Anchor, via avm
cargo install --git https://github.com/coral-xyz/anchor avm --locked
avm install latest && avm use latest
```

### Verifying

```bash
rustc --version
solana --version
anchor --version
node --version
```

Each installer appends its bin directory to `PATH` in your shell profile, which only takes effect in
a new shell. If a command is missing after installation, either open a new shell or export the paths
for the current one:

```bash
export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:$PATH"
```

`avm` resolves `anchor` through a shim, so `anchor --version` reporting the **avm** version rather
than an `anchor-cli` version means no Anchor toolchain is pinned. Fix it with `avm use <version>`.

---

## Cluster configuration

A **cluster** is a running Solana network. The same program and the same CLI commands work against
any of them; the only thing that changes is which RPC endpoint you point at. Solana runs four, and
picking the right one is the first decision in any workflow.

| Cluster | Endpoint | Real value? | Faucet | Use it for |
|---|---|---|---|---|
| **Localnet** | `http://127.0.0.1:8899` | no | unlimited | day-to-day development and tests |
| **Devnet** | `https://api.devnet.solana.com` | no | rate limited | sharing a deployment, integrating with other teams |
| **Testnet** | `https://api.testnet.solana.com` | no | rate limited | validator/release candidate testing; rarely needed for programs |
| **Mainnet-beta** | `https://api.mainnet-beta.solana.com` | **yes — real money** | none | production only |

Devnet and testnet SOL are worthless and exist purely for testing. Mainnet-beta is the live network:
every transaction there costs real SOL, so it is never a place to experiment.

> **Devnet or testnet?** For program development the answer is almost always devnet. Testnet is where
> the Solana validator software itself is exercised before a mainnet release, so it is reset more
> aggressively and is less useful as a stable place to leave a deployment.

### Selecting a cluster

The CLI stores one cluster setting globally in `~/.config/solana/cli/config.yml`. It is **not**
per-project, so changing it affects every Solana project on the machine — and any other tool or
session can change it out from under you.

```bash
solana config get                                    # show the current cluster and keypair

solana config set --url localhost                    # localnet (http://127.0.0.1:8899)
solana config set --url devnet                       # devnet
solana config set --url testnet                      # testnet
solana config set --url mainnet-beta                 # mainnet — real funds

solana config set --url http://127.0.0.1:8999        # a local validator on a non-default port
```

Confirm which network you are actually talking to before doing anything consequential:

```bash
solana config get | grep 'RPC URL'
solana cluster-version        # errors if the endpoint is unreachable
```

### The default signer

`Keypair Path` in `solana config get` is the signer every command falls back to when `--keypair` is
not passed. Installing the CLI does **not** create it, and a missing one is why the validator prints
`Notice! No wallet available.` Create it before running anything that signs:

```bash
solana-keygen new --outfile ~/.config/solana/id.json
solana address        # prints a pubkey once the file exists
```

### Setting up a local test network

This is the default working environment: a single-node cluster on your own machine, with an unlimited
faucet and state you can wipe at will. Two options, both covered in more detail later.

```bash
# Option 1 — solana-test-validator (ships with the Solana CLI)
solana-test-validator --rpc-port 8999 --reset

# Option 2 — surfpool, which can additionally fork devnet or mainnet state
surfpool start --port 8999 --ws-port 9000
```

`--reset` wipes any existing ledger so the network starts from a clean genesis; drop it to keep state
between runs. `--rpc-port 8999` sidesteps a common conflict on the default 8899 — see
[Check port 8899 is free first](#-check-port-8899-is-free-first), which is worth reading before your
first run.

Leave that command running in its own terminal, then in a second terminal point the CLI at it and
fund an account:

```bash
solana config set --url http://127.0.0.1:8999
solana airdrop 100 "$(solana address)"
solana balance
```

If `solana balance` reports SOL, the local network is working end to end.

### Setting up a remote test network (devnet / testnet)

Use a remote cluster when something outside your machine has to reach the deployment — another
developer, a front end, a third-party integration. The workflow is identical to localnet apart from
the endpoint and the funding step.

```bash
solana config set --url devnet          # or: --url testnet
solana cluster-version                  # confirms the endpoint responds

solana airdrop 2 "$(solana address)"    # rate limited; see Funding an account
solana balance
```

The airdrop is the only part that is meaningfully harder than localnet, because the public faucets
are shared and frequently exhausted. [Funding an account](#funding-an-account) covers how to read the
real error and what the alternatives are.

Two things to keep in mind on a remote cluster:

- **Deployment costs SOL**, refundable but not free — a program's account rent scales with binary
  size, so budget a few SOL rather than the airdrop minimum before running `anchor deploy`.
- **State is not yours to reset.** There is no `--reset`; a bad deployment is upgraded or closed, not
  wiped. Get the program working on localnet first.

### Pointing Anchor at a cluster

Anchor reads its own target from `Anchor.toml` rather than from `solana config`, so both have to
agree or `anchor deploy` and `anchor test` will act on a different network than your CLI commands:

```toml
[provider]
cluster = "localnet"                    # or "devnet", "testnet", "mainnet"
wallet  = "~/.config/solana/id.json"

[programs.localnet]
my_program = "<program id from target/deploy/my_program-keypair.json>"
```

A custom port needs the full URL instead of the shorthand:

```toml
[provider]
cluster = "http://127.0.0.1:8999"
```

Deploy to a specific cluster without editing the file by overriding on the command line:

```bash
anchor deploy --provider.cluster devnet
anchor test   --provider.cluster localnet --skip-local-validator
```

---

## Keypairs

Two disposable keypairs are used throughout this document as transfer endpoints:

```bash
solana-keygen new --outfile account-a.json
solana-keygen new --outfile account-b.json
```

Every example below reads the addresses out of those files rather than hardcoding them:

```bash
account_A=$(solana address --keypair account-a.json)
account_B=$(solana address --keypair account-b.json)

echo "$account_A"   # a base58 pubkey, e.g. 7xKXtg2CW3jFbHrM4RtCzQe1kPmT9sVuB6nDhY4ZgAsU
echo "$account_B"   # likewise for account-b.json
```

**No pubkeys are recorded in this file on purpose.** The keypair files are gitignored and generated
locally, so no two checkouts share them and a literal address here would be wrong for every reader. It
would also go stale the moment `solana-keygen new --outfile account-a.json` is re-run, since that
overwrites the file and changes the address. `solana address --keypair <file>` is the only source of
truth; read it at the top of whatever block needs it.

The BIP39 passphrase prompt can be left empty — it protects the *recovery seed phrase*, not the
keypair file, which is written as plaintext JSON either way. See [Security notes](#security-notes).

---

## Funding an account

### Devnet airdrop

```bash
account_A=$(solana address --keypair account-a.json)

solana airdrop 2 "$account_A" --url devnet
# Error: airdrop request failed. This can happen when the rate limit is reached.
```

**The CLI's message is generic and hides the real cause.** It says "rate limit" for any faucet
failure, so before assuming anything, call `requestAirdrop` directly and read the actual JSON error:

```bash
account_A=$(solana address --keypair account-a.json)

# is devnet itself even up?
curl -s -X POST https://api.devnet.solana.com -H 'Content-Type: application/json' \
     -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'
# {"jsonrpc":"2.0","result":"ok","id":1}

# the real faucet error
curl -s -X POST https://api.devnet.solana.com -H 'Content-Type: application/json' \
     -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"requestAirdrop\",\"params\":[\"$account_A\",2000000000]}"
# {"jsonrpc":"2.0","error":{"code": 429,"message":"You've either reached your airdrop limit today
#  or the airdrop faucet has run dry. Please visit https://faucet.solana.com for alternate sources
#  of test SOL"}, "id": 1 }
```

A `429` is faucet-side. If `getHealth` returns `ok`, the cluster is reachable and the failure is
quota, not connectivity or local configuration.

Two things that do **not** work around it:

- **Asking for less.** A 1 SOL request returns the identical 429 — the quota is on the request, not
  the amount, so chunking `2` into `1 + 1` just burns two attempts.
- **Using a fresh address.** The limit is keyed to your **public IP per day**, not the recipient, so
  generating a new keypair changes nothing.

Alternatives, in order of reliability:

1. **A local network** ([below](#localnet-airdrop)) — unlimited faucet, no external dependency. The
   correct default for development.
2. **A provider RPC**, metered independently of the public endpoint — Helius, QuickNode, Alchemy. One
   being exhausted implies nothing about the others:
   ```bash
   account_A=$(solana address --keypair account-a.json)
   solana airdrop 2 "$account_A" --url "https://devnet.helius-rpc.com/?api-key=<key>"
   ```
3. **`https://faucet.solana.com`** — web faucet on a separate quota; requires a GitHub login.
4. A transfer from another account that already holds devnet SOL.
5. Waiting out the window — the public quota resets on a rolling 24-hour basis.

Reserve real devnet for cases that require it: sharing a deployed program id, or testing against a
devnet-only integration. For program development, a local network is preferable in every respect —
no quota, no network dependency, and resettable state.

### Localnet airdrop

⚠️ Confirm port 8899 is free before binding to it — see [Check port 8899 is free
first](#-check-port-8899-is-free-first) for the failure this causes. The commands below use 8999 to
avoid the question entirely; substitute 8899 once you have verified nothing else holds it.

```bash
# Terminal 1 — start one of these and leave it running
solana-test-validator --rpc-port 8999 --reset
surfpool start --port 8999 --ws-port 9000            # or --network devnet to fork devnet state

# Terminal 2 — point the CLI at it, then fund and transfer
account_A=$(solana address --keypair account-a.json)
account_B=$(solana address --keypair account-b.json)

solana config set --url http://127.0.0.1:8999
solana airdrop 100 "$account_A"
solana balance     "$account_A"

solana transfer "$account_B" 5 --keypair account-a.json --allow-unfunded-recipient
solana balance  "$account_B"
```

`surfpool start --network devnet` is worth noting here: it lazily forks devnet's accounts and
programs while still serving an unlimited local `requestAirdrop` — devnet state without devnet's
faucet.

⚠️ **Verify `solana config get` before any airdrop or deployment.** The cluster setting is global
rather than per-project, so any other tool or session can change it. An airdrop against mainnet fails
outright; anything that signs there spends real SOL.

---

## Running a local validator

```bash
solana config set --url http://127.0.0.1:8899
solana-test-validator                  # leave running in its own terminal
```

If another process already holds 8899, the above hangs without a meaningful error. Read the next
section before running it, or bind both the validator and the CLI to a port known to be free:

```bash
solana-test-validator --rpc-port 8999 --reset
solana config set --url http://127.0.0.1:8999
```

### ⚠️ Check port 8899 is free first

A port conflict on 8899 produces the single most misleading failure in this toolchain.
`solana-test-validator` never leaves `Initializing...` and repeats:

```
Waiting for fees to stabilize 1...
Failed to get validator identity over RPC: HTTP status client error (404 Not Found) for url (http://127.0.0.1:8899/)
```

**The validator is not broken.** `test-ledger/validator.log` shows the RPC server bound and the slot
counter advancing while the terminal still reports initialisation:

```
solana_rpc::rpc_service]  rpc bound to 0.0.0.0:8899
solana_test_validator]    get_latest_blockhash() failed: Status(404, None), url: "http://127.0.0.1:8899/"
```

What actually happens:

```
solana-test-validator startup
  → bind RPC server to 0.0.0.0:8899

      IF another process already holds 127.0.0.1:8899:
          → macOS still allows the 0.0.0.0 bind (no EADDRINUSE — the two sockets coexist)

  → start producing blocks                       ← this succeeds; ledger advances normally

  → WHILE waiting for readiness:
      → self-poll http://127.0.0.1:8899/ (getLatestBlockhash / getIdentity)
          → kernel routes to the MOST SPECIFIC binding = the squatting process, not 0.0.0.0
          → squatter answers 404
          → "Failed to get validator identity over RPC"
          → never reaches "Initializing..." → ready, loops until Ctrl+C
```

### Diagnosing it

Identify what holds the port and confirm it is not a validator:

```bash
lsof -nP -iTCP:8899 -sTCP:LISTEN          # what holds the port?

curl -s http://127.0.0.1:8899/ -X POST -H 'Content-Type: application/json' \
     -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'
```

A validator answers `{"jsonrpc":"2.0","result":"ok","id":1}`. Any other response — an HTML error
page, a 404, JSON from an unrelated service — confirms the port belongs to something else.

⚠️ **Identify the process before terminating it.** 8899 is an ordinary port and any local service may
have claimed it. Resolve the PID's working directory first and act only on a process you can account
for:

```bash
for p in $(lsof -nP -tiTCP:8899 -sTCP:LISTEN); do
  echo "$p -> $(lsof -p "$p" -a -d cwd -Fn 2>/dev/null | grep '^n' | sed 's/^n//')"
done
```

### Resolving it

```bash
# Option A — free the port, once the process is confirmed disposable
kill <pid>

# Option B — leave it in place and relocate the validator and CLI
solana-test-validator --rpc-port 8999
solana config set --url http://127.0.0.1:8999
```

Prefer Option B. It costs one flag and carries no risk to unrelated processes.

A healthy validator prints a live dashboard rather than the retry loop:

```
Identity / Genesis Hash / Version / Shred Version / Gossip / TPU / JSON RPC URL
⠁ 00:00:12 | Processed Slot: 42 | Confirmed Slot: 42 | Finalized Slot: 11 | ...
```

Verify from a second terminal:

```bash
solana cluster-version
curl -s http://127.0.0.1:8899 -X POST -H 'Content-Type: application/json' \
     -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'
# {"jsonrpc":"2.0","result":"ok","id":1}
```

### The `test-ledger/` directory

The validator writes its ledger to `./test-ledger` relative to the **current working directory**, so
it belongs to wherever it was launched from. The ledger persists across restarts; a subsequent launch
reuses the existing genesis and reports `--faucet-sol argument ignored, ledger already exists`.

```bash
solana-test-validator --reset          # wipe the ledger and start from a fresh genesis
rm -rf test-ledger                     # same thing, done by hand
```

Reset when deterministic state is required — airdropped balances, deployed program ids, and account
data all survive a plain restart.

---

## surfpool — the alternative local network

`surfpool` is an alternative to `solana-test-validator` that can **fork mainnet or devnet**: accounts,
programs, and token mints are pulled from the real cluster on demand, allowing tests against live
protocol deployments without redeploying them locally.

```bash
surfpool start                                        # local net, default 127.0.0.1:8899 / ws 8900
surfpool start --network mainnet                      # fork mainnet-beta
surfpool start --network devnet                       # fork devnet
surfpool start --rpc-url https://your-rpc.example     # fork a specific RPC
surfpool start --offline                              # no remote datasource at all
surfpool start --port 8999 --ws-port 9000             # avoid the 8899 conflict above
surfpool start --no-deploy                            # skip automatic program deployment
```

It binds the **same 8899/8900 ports** by default, so the conflict described above applies equally —
pass `--port` when something else is listening.

Other subcommands: `surfpool ls` / `surfpool run` (txtx runbooks, manifest `./txtx.yml`),
`surfpool mcp` (MCP server), `surfpool update`.

---

## Scaffolding the Anchor project

This directory is already the Anchor workspace root: `Anchor.toml` is committed and points
`[provider] cluster` at `http://127.0.0.1:8999`, matching the local validator command in
[Setting up a local test network](#setting-up-a-local-test-network). What is missing is the program
itself.

`anchor init` will not run here, because it refuses a non-empty directory and creates a subdirectory
named after the project. Scaffold into a temporary location and move the parts you need:

```bash
anchor init scratch --no-git      # creates ./scratch/ with a full workspace
mv scratch/programs scratch/tests scratch/migrations .
mv scratch/package.json scratch/tsconfig.json scratch/Cargo.toml .
rm -rf scratch                    # the committed Anchor.toml stays as it is
```

Then build, sync the program id, and deploy:

```bash
anchor build                          # compiles to target/deploy/*.so and generates the IDL
anchor keys sync                      # writes the program id into Anchor.toml and declare_id!
anchor build                          # rebuild so the binary carries the synced id

anchor deploy                         # deploys to Anchor.toml's [provider] cluster
anchor deploy --provider.cluster devnet   # or override per command
```

`anchor keys sync` is not optional. The first build generates a program keypair at
`target/deploy/<name>-keypair.json`, and until its pubkey is written into both `Anchor.toml` and the
`declare_id!` in the program source, deployment and client calls disagree about the program's address.

### Running tests

```bash
anchor test                            # starts its own validator, runs tests/, tears it down
anchor test --skip-local-validator     # reuses a validator or surfpool you already have running
```

`anchor test` starting its own validator makes it another consumer of the RPC port. When one is
already running, always pass `--skip-local-validator` — otherwise the two collide and produce the
failure described in [Check port 8899 is free first](#-check-port-8899-is-free-first).

### Workspace layout

```
Anchor.toml                    # committed — cluster, wallet, toolchain, program ids
.gitignore                     # committed — excludes keypairs, test-ledger/, build output
README.md                      # committed
programs/<name>/src/lib.rs     # the on-chain program
tests/<name>.ts                # TypeScript integration tests, run by `anchor test`
migrations/deploy.ts
target/idl/<name>.json         # generated IDL, consumed by the TypeScript client
target/deploy/<name>-keypair.json   # program keypair — gitignored
```

### What is deliberately not committed

`.gitignore` excludes three categories, all of which matter:

| Excluded | Why |
|---|---|
| `account-*.json`, `*-keypair.json`, `id.json` | `solana-keygen` writes private keys as plaintext JSON byte arrays. A committed keypair is a leaked key. |
| `test-ledger/` | Local validator state, several GB, and it contains the validator and faucet keypairs. |
| `target/`, `.anchor/`, `node_modules/` | Build output and dependencies, reproducible from source. |

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `solana-test-validator` loops on `Failed to get validator identity over RPC: 404` | Something else holds `127.0.0.1:8899`. The validator is actually fine — check `test-ledger/validator.log` for `rpc bound to 0.0.0.0:8899` and advancing slots. Run `lsof -nP -iTCP:8899 -sTCP:LISTEN`, then free the port or use `--rpc-port 8999`. |
| `Notice! No wallet available` at validator startup | `~/.config/solana/id.json` doesn't exist. `solana-keygen new --outfile ~/.config/solana/id.json`. |
| `airdrop request failed. This can happen when the rate limit is reached.` | Generic CLI message — `curl` `requestAirdrop` directly to see the real error. A `429` means the public devnet faucet quota is exhausted for your **IP for the day**; a smaller amount or a fresh address won't help. Use a local network, `faucet.solana.com`, or a provider RPC. |
| `--faucet-sol argument ignored, ledger already exists` | `test-ledger/` survived a previous run. `solana-test-validator --reset` or `rm -rf test-ledger`. |
| Balances / deployed programs unexpectedly still present | Same cause — the ledger persists across restarts. Reset it. |
| `solana config` silently back on `mainnet-beta` | The cluster URL is global to the machine (`~/.config/solana/cli/config.yml`), not per-project — other tools and `anchor` can change it. Re-check `solana config get` before any airdrop, deploy, or transfer. |
| `Error: Unable to connect to validator` from `solana balance` | `solana config get` points at a cluster that isn't running. Set the URL to match the validator's actual RPC port. |
| `anchor deploy` targets the wrong network | Anchor reads `Anchor.toml`'s `[provider] cluster`, not `solana config`. Align them, or override per command with `--provider.cluster <cluster>`. |
| Deploy fails with insufficient funds on devnet | Program rent scales with binary size; a 2 SOL airdrop is often not enough. Check `solana balance`, and see [Funding an account](#funding-an-account) for sources beyond the public faucet. |
| `anchor test` fails with a port/bind error | A validator or surfpool is already running. `anchor test --skip-local-validator`. |
| `anchor --version` prints the avm version | No Anchor toolchain pinned. `avm install 1.1.2 && avm use 1.1.2`. |
| Program id mismatch after `anchor build` | The `declare_id!` in `lib.rs` must match `target/deploy/<name>-keypair.json`. `anchor keys sync`, then rebuild. |

---

## Security notes

- **`account-a.json` / `account-b.json` are plaintext private keys.** They are gitignored and should
  stay that way; treat them as disposable keys for local and test networks only.
- **`solana-keygen new` prints the recovery seed phrase to stdout by default**, so any key generated
  interactively ends up in shell scrollback and session logs. Assume such a key is compromised: use it
  on localnet/devnet only, and never send mainnet funds to its address. Pass `--no-bip39-passphrase
  --silent` to suppress both the prompt and the phrase when a key is genuinely throwaway.
- Before ever pointing at mainnet, re-check `solana config get` — the cluster setting is global to the
  machine, not scoped to this directory.
