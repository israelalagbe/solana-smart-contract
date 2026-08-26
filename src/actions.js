import { PublicKey, SystemProgram, Transaction } from '@solana/web3.js'
import { connection, RPC_URL, toLamports, toSol } from './config.js'
import { loadAccount } from './wallet.js'

// Confirm by polling over HTTP rather than a websocket subscription, so this
// works against RPC endpoints that don't expose (or restrict) websockets.
async function confirm (signature, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { value } = await connection.getSignatureStatuses([signature])
    const status = value[0]
    if (status?.err) throw new Error(`Transaction failed: ${JSON.stringify(status.err)}`)
    if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') {
      return signature
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`Timed out confirming ${signature}`)
}

// Fails fast with a readable message when RPC_URL points at something that
// isn't a Solana validator — a stale process on the port answers with its own
// 404 or HTML, which otherwise surfaces as an unrelated-looking error.
export async function checkEndpoint () {
  try {
    await connection.getVersion()
  } catch (err) {
    throw new Error(
      `${RPC_URL} is not a Solana RPC endpoint. Is a validator running there? ` +
      `(${err.message.split('\n')[0]})`
    )
  }
}

export async function getBalance (address) {
  return toSol(await connection.getBalance(new PublicKey(address)))
}

// Recent transactions touching `address`, newest first.
//
// The net change is read from the transaction's own pre/post balance snapshot
// rather than inferred from the instructions, so it stays correct for any
// transaction shape. For the fee payer that change already includes the fee,
// which is reported separately.
export async function getTransactions (address, limit = 15) {
  const key = new PublicKey(address)
  const signatures = await connection.getSignaturesForAddress(key, { limit })
  if (signatures.length === 0) return []

  const parsed = await connection.getParsedTransactions(
    signatures.map((s) => s.signature),
    { maxSupportedTransactionVersion: 0 }
  )

  return signatures.map((sig, i) => {
    const tx = parsed[i]
    const keys = tx?.transaction.message.accountKeys ?? []
    const index = keys.findIndex((k) => k.pubkey.toBase58() === address)
    const meta = tx?.meta

    const change = meta && index >= 0
      ? toSol(meta.postBalances[index] - meta.preBalances[index])
      : null

    return {
      signature: sig.signature,
      slot: sig.slot,
      time: sig.blockTime ? new Date(sig.blockTime * 1000).toISOString() : null,
      change,
      fee: meta ? toSol(meta.fee) : null,
      // Only the fee payer is charged, so the fee is theirs alone.
      paidFee: index === 0,
      failed: Boolean(sig.err ?? meta?.err)
    }
  })
}

// Deposit = request SOL from the cluster faucet. Works on localnet and, subject
// to a rate limit, on devnet. Never on mainnet.
export async function deposit (name, sol) {
  const { publicKey } = loadAccount(name)
  return confirm(await connection.requestAirdrop(publicKey, toLamports(sol)))
}

export async function transfer (fromName, toAddress, sol) {
  const from = loadAccount(fromName)
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: from.publicKey,
      toPubkey: new PublicKey(toAddress),
      lamports: toLamports(sol)
    })
  )
  const { blockhash } = await connection.getLatestBlockhash()
  tx.recentBlockhash = blockhash
  tx.feePayer = from.publicKey
  tx.sign(from)

  return confirm(await connection.sendRawTransaction(tx.serialize()))
}

// Withdraw is a transfer to a destination outside the local key set — the same
// instruction, named for intent.
export const withdraw = transfer
