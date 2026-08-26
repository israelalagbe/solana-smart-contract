import { createInterface } from 'node:readline'
import { RPC_URL } from './config.js'
import { createAccount, listAccounts, loadAccount } from './wallet.js'
import { checkEndpoint, getBalance, deposit, transfer } from './actions.js'

const rl = createInterface({ input: process.stdin, output: process.stdout })

// A small line queue rather than readline's question(): it buffers lines that
// arrive before they are asked for, which keeps piped input working as well as
// an interactive terminal. Resolves to null once stdin closes.
const buffered = []
const waiting = []
let closed = false

rl.on('line', (line) => (waiting.length ? waiting.shift()(line) : buffered.push(line)))
rl.on('close', () => {
  closed = true
  while (waiting.length) waiting.shift()(null)
})

function ask (prompt) {
  process.stdout.write(prompt)
  if (buffered.length) return Promise.resolve(buffered.shift())
  if (closed) return Promise.resolve(null)
  return new Promise((resolve) => waiting.push(resolve))
}

async function pickAccount (label) {
  const names = listAccounts()
  if (names.length === 0) {
    console.log('No accounts yet — create one first.')
    return null
  }
  names.forEach((n, i) => console.log(`  ${i + 1}. ${n}`))
  const choice = await ask(`${label}: `)
  return names[Number(choice) - 1] ?? null
}

const actions = {
  async '1' () {
    const name = (await ask('Account name: '))?.trim()
    if (!name) return
    console.log(`Created ${name} -> ${createAccount(name).publicKey.toBase58()}`)
  },

  async '2' () {
    const names = listAccounts()
    if (names.length === 0) return console.log('No accounts yet.')
    for (const name of names) {
      const { publicKey } = loadAccount(name)
      console.log(`  ${name.padEnd(12)} ${publicKey.toBase58()}  ${await getBalance(publicKey)} SOL`)
    }
  },

  async '3' () {
    const name = await pickAccount('Deposit into')
    if (!name) return
    const amount = await ask('Amount in SOL: ')
    if (!amount) return
    console.log('Requesting airdrop...')
    console.log(`Done: ${await deposit(name, amount)}`)
  },

  async '4' () {
    const from = await pickAccount('Send from')
    if (!from) return
    const to = (await ask('Recipient address: '))?.trim()
    const amount = await ask('Amount in SOL: ')
    if (!to || !amount) return
    console.log(`Done: ${await transfer(from, to, amount)}`)
  }
}

console.log(`\nSolana account manager — ${RPC_URL}`)

try {
  await checkEndpoint()
} catch (err) {
  console.warn(`\nWarning: ${err.message}`)
}

while (true) {
  console.log('\n  1. Create account   2. Balances   3. Deposit   4. Transfer   q. Quit')
  const choice = await ask('\n> ')
  if (choice === null || choice.trim() === 'q') break
  try {
    await (actions[choice.trim()] ?? (() => console.log('Unknown option.')))()
  } catch (err) {
    console.error(`Error: ${err.message.split('\n')[0]}`)
  }
}

rl.close()
