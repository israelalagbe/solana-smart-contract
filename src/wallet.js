import { readdirSync, readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs'
import { Keypair } from '@solana/web3.js'

const DIR = 'keys'

// Same format solana-keygen writes: a JSON array of the 64 secret-key bytes.
export function createAccount (name) {
  mkdirSync(DIR, { recursive: true })
  const keypair = Keypair.generate()
  writeFileSync(`${DIR}/${name}.json`, JSON.stringify([...keypair.secretKey]))
  return keypair
}

export function loadAccount (name) {
  const bytes = JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8'))
  return Keypair.fromSecretKey(Uint8Array.from(bytes))
}

// Deletes the keypair file. Irreversible: without it the account's funds are
// unreachable, since the private key exists nowhere else.
export function deleteAccount (name) {
  try {
    unlinkSync(`${DIR}/${name}.json`)
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`No account named "${name}"`)
    throw err
  }
}

export function listAccounts () {
  try {
    return readdirSync(DIR)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace('.json', ''))
  } catch {
    return []
  }
}
