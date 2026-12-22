import { execFile } from 'child_process'
import { promisify } from 'util'
import { definePlugin } from '../../lib/plugin-utils.js'
import { box, riga } from '../../lib/stile-chatbridge.js'
const esegui = promisify(execFile)
const opzioni = { cwd: process.cwd(), timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }
let handler = async (m, { conn }) => {
  if (global.__aggiornaInCorso) return m.reply(riga('aggiornamento già in corso', '⏳'))
  global.__aggiornaInCorso = true
  try {
    await m.reply(box('⬆️', 'Aggiornamento', ['controllo GitHub']))
    const sporchi = (await esegui('git', ['status', '--porcelain', '--untracked-files=no'], opzioni)).stdout.trim().split('\n').filter(Boolean)
    if (sporchi.length) return m.reply(box('⚠️', 'Aggiornamento fermato', [`${sporchi.length} file locali modificati`, ...sporchi.slice(0, 8), 'committa o sistema prima, poi riprova .aggiorna']))
    const prima = (await esegui('git', ['log', '-1', '--format=%h %s'], opzioni)).stdout.trim()
    const hashPrima = (await esegui('git', ['rev-parse', 'HEAD'], opzioni)).stdout.trim()
    const pull = (await esegui('git', ['pull', '--ff-only'], opzioni)).stdout.trim()
    const dopo = (await esegui('git', ['log', '-1', '--format=%h %s'], opzioni)).stdout.trim()
    const hashDopo = (await esegui('git', ['rev-parse', 'HEAD'], opzioni)).stdout.trim()
    let avviso = 'nessun cambiamento'
    if (hashPrima !== hashDopo) {
      const cambiati = (await esegui('git', ['diff', '--name-only', hashPrima, hashDopo], opzioni)).stdout.trim().split('\n').filter(Boolean)
      avviso = cambiati.includes('package.json') || cambiati.includes('package-lock.json')
        ? `${cambiati.length} file cambiati, dipendenze cambiate: serve npm install e riavvio`
        : cambiati.some(f => !f.startsWith('plugins/'))
          ? `${cambiati.length} file cambiati, anche fuori da plugins/: serve riavvio per lib/core`
          : `${cambiati.length} file plugin cambiati, ricaricati dal watcher`
    }
    await m.reply(box('⬆️', 'Aggiornato', [`commit prima: ${prima}`, `commit ora: ${dopo}`, avviso, pull.split('\n').filter(Boolean).pop() || 'ok']))
  } catch (e) {
    await m.reply(box('❌', 'Errore aggiorna', [String(e.stderr || e.message || e).trim().split('\n').slice(-3).join(' ').slice(0, 300)]))
  } finally {
    global.__aggiornaInCorso = false
  }
}
export default definePlugin(handler, {
  name: 'owner-aggiorna',
  command: ['aggiorna'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Aggiorna il bot da GitHub con git pull fast-forward',
  icon: '⬆️',
  order: 19,
  permissions: { roles: ['owner'] }
})
