import fs from 'fs/promises'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { definePlugin } from '../../lib/plugin-utils.js'
import { box } from '../../lib/stile-chatbridge.js'
const esegui = promisify(execFile)
let inCorso = false
async function handler(m, extra) {
  if (inCorso) return m.reply(box('📦', 'Scarica script', ['preparazione zip già in corso']))
  inCorso = true
  try {
    return await scarica(m, extra)
  } finally {
    inCorso = false
  }
}
async function scarica(m, extra) {
  await m.reply(box('📦', 'Scarica script', ['preparo zip pulita']))
  const cartellaTmp = await fs.mkdtemp(path.join('/tmp', 'chatbridge-v14-'))
  const zipPath = path.join(cartellaTmp, 'chatbridge-v14.zip')
  const cartelleSessione = [global.authFile, global.authFileJB, 'sessioni', 'chatunity-sub']
    .map(v => String(v || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
    .filter(v => v && v !== '.' && !v.split('/').includes('..'))
  const esclusioni = ['node_modules/*', 'sessioni/*', 'sessioni.bak*/*', 'sessioni.bak*', 'chatunity-sub.bak*/*', 'database.corrupt-*.json', '*.corrupt-*', 'tmp/*', '*.log', 'storage/audio/*', 'storage/sticker/*', 'chatunity-sub/*', '.env', '.env.*', '.npmrc', 'database.json', 'database*.json', '.git/*', 'backups/*', 'storage/*.json', 'storage/file-json/*', '*.zip', 'creds.json', '*/creds.json', 'pre-key-*.json', '*/pre-key-*.json', 'session-*.json', '*/session-*.json', 'sender-key-*', '*/sender-key-*', 'app-state-*', '*/app-state-*', '*.pem', '*.key',
    ...cartelleSessione.flatMap(v => [`${v}/*`, `${v}.bak*/*`, `${v}.bak*`])]
  try {
    await esegui('zip', ['-r', '-q', '-y', zipPath, '.', '-x', ...esclusioni], { cwd: process.cwd(), maxBuffer: 1024 * 1024 * 16, timeout: 180000 })
    const esempioEnv = await fs.access(path.join(process.cwd(), '.env.example')).then(() => true).catch(() => false)
    if (esempioEnv) await esegui('zip', ['-q', '-g', zipPath, '.env.example'], { cwd: process.cwd(), timeout: 60000 }).catch(() => {})
    const stat = await fs.stat(zipPath)
    if (stat.size > 64 * 1024 * 1024) throw new Error(`zip troppo grande per WhatsApp: ${Math.round(stat.size / 1024 / 1024)}MB`)
    const data = await fs.readFile(zipPath)
    await extra.conn.sendMessage(m.chat, { document: data, fileName: 'chatbridge-v14.zip', mimetype: 'application/zip', caption: box('📦', 'ChatBridge V14', ['zip pulita senza sessioni, .env, database, dati utente e node_modules']) }, { quoted: m })
  } catch (e) {
    const messaggio = e?.code === 'ENOENT' ? 'comando zip non installato sul server' : String(e.message || e).slice(0, 300)
    await m.reply(box('❌', 'Errore scarica script', [messaggio]))
  } finally {
    await fs.rm(cartellaTmp, { recursive: true, force: true }).catch(() => {})
  }
}
export default definePlugin(handler, {
  name: 'owner-scarica-script',
  command: ['scaricascript', 'scarica', 'script'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Scarica zip pulita dello script',
  icon: '📦',
  permissions: { roles: ['owner'] }
})
