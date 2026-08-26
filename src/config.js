import { Connection, LAMPORTS_PER_SOL } from '@solana/web3.js'

try {
  process.loadEnvFile('.env')
} catch {
  // No .env file — fall back to the defaults below.
}

export const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8899'
export const PORT = Number(process.env.PORT) || 3000
export const connection = new Connection(RPC_URL, 'confirmed')

export const toLamports = (sol) => Math.round(Number(sol) * LAMPORTS_PER_SOL)
export const toSol = (lamports) => lamports / LAMPORTS_PER_SOL
