import { execFile } from 'child_process'
import { promisify } from 'util'
import { pluginUi } from '../../lib/plugin-font.js'
import { definePlugin } from '../../lib/plugin-utils.js'

const run = promisify(execFile)

async function update(m, extra) {
  if (global.__aggiornaInCorso) return m.reply(pluginUi.box('⬆️ Update', [pluginUi.row('ℹ️', 'Stato:', 'aggiornamento già in corso')]))
  if (extra.args[0] !== 'confirm') return m.reply(pluginUi.box('⬆️ Update', [pluginUi.row('⚠️', 'Conferma:', '.update confirm'), pluginUi.row('🛡️', 'Modalita:', 'git pull --ff-only')]))
  global.__aggiornaInCorso = true
  try {
    const opzioni = { cwd: process.cwd(), windowsHide: true, timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }
    const sporchi = (await run('git', ['status', '--porcelain', '--untracked-files=no'], opzioni)).stdout.trim().split('\n').filter(Boolean)
    if (sporchi.length) return m.reply(pluginUi.box('⬆️ Update fermato', [pluginUi.row('⚠️', 'File locali:', String(sporchi.length)), pluginUi.row('ℹ️', 'Prima:', 'committa o sistema le modifiche, poi .update confirm')]))
    const hashPrima = (await run('git', ['rev-parse', 'HEAD'], opzioni)).stdout.trim()
    const result = await run('git', ['pull', '--ff-only'], opzioni)
    const hashDopo = (await run('git', ['rev-parse', 'HEAD'], opzioni)).stdout.trim()
    let avviso = 'nessun cambiamento'
    if (hashPrima !== hashDopo) {
      const cambiati = (await run('git', ['diff', '--name-only', hashPrima, hashDopo], opzioni)).stdout.trim().split('\n').filter(Boolean)
      avviso = cambiati.includes('package.json') || cambiati.includes('package-lock.json')
        ? 'dipendenze cambiate: serve npm install e riavvio'
        : cambiati.some(f => !f.startsWith('plugins/')) ? 'cambiati file fuori da plugins/: serve riavvio' : 'plugin ricaricati dal watcher'
    }
    return m.reply(pluginUi.box('⬆️ Update completato', [pluginUi.row('✅', 'Stato:', 'repository aggiornato'), pluginUi.row('ℹ️', 'Avviso:', avviso), pluginUi.row('📋', 'Output:', String(result.stdout || result.stderr || 'nessuna modifica').trim().slice(0, 1200))]))
  } catch (error) {
    return m.reply(pluginUi.box('⬆️ Update fallito', [pluginUi.row('❌', 'Stato:', String(error?.stderr || error?.message || 'git pull non riuscito').trim().slice(0, 1200))]))
  } finally {
    global.__aggiornaInCorso = false
  }
}

export default definePlugin(update, {
  name: 'owner-update',
  command: ['update'],
  category: 'owner',
  target: 'all',
  rowner: true,
  roles: ['owner'],
  description: 'Aggiorna il repository in modo fast-forward',
  icon: '⬆️',
  order: 20,
  permissions: { roles: ['owner'] }
})
