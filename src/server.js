import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { PORT, RPC_URL } from './config.js'
import { createAccount, deleteAccount, listAccounts, loadAccount } from './wallet.js'
import { checkEndpoint, getBalance, getTransactions, deposit, transfer } from './actions.js'

const page = readFileSync(new URL('./index.html', import.meta.url), 'utf8')

const api = {
  async accounts () {
    const names = listAccounts()
    return Promise.all(names.map(async (name) => {
      const address = loadAccount(name).publicKey.toBase58()
      try {
        return { name, address, balance: await getBalance(address) }
      } catch {
        // Keep listing the account; only its balance is unavailable.
        return { name, address, balance: null }
      }
    }))
  },
  async health () {
    await checkEndpoint()
    return { ok: true, rpc: RPC_URL }
  },
  async create ({ name }) {
    return { address: createAccount(name).publicKey.toBase58() }
  },
  async balance ({ address }) {
    return { address, balance: await getBalance(address) }
  },
  async delete ({ name }) {
    deleteAccount(name)
    return { deleted: name }
  },
  async transactions ({ address, limit }) {
    return getTransactions(address, Number(limit) || 15)
  },
  async deposit ({ name, amount }) {
    return { signature: await deposit(name, amount) }
  },
  async transfer ({ from, to, amount }) {
    return { signature: await transfer(from, to, amount) }
  }
}

const json = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

createServer(async (req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    return res.end(page.replaceAll('{{RPC_URL}}', RPC_URL))
  }

  if (!req.url.startsWith('/api/')) return json(res, 404, { error: 'Not found' })

  const action = api[req.url.slice('/api/'.length)]
  if (!action) return json(res, 404, { error: 'Not found' })

  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}
    json(res, 200, await action(body))
  } catch (err) {
    json(res, 400, { error: err.message })
  }
}).listen(PORT, async () => {
  console.log(`Web interface on http://localhost:${PORT}  (RPC: ${RPC_URL})`)
  try {
    await checkEndpoint()
  } catch (err) {
    console.warn(`\nWarning: ${err.message}`)
  }
})
