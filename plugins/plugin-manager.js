import fs from 'fs/promises'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import os from 'os'
import { definePlugin } from '../lib/plugin-utils.js'
import { box } from '../lib/stile-chatbridge.js'
const esegui = promisify(execFile)
const radice = () => path.resolve(process.cwd(), 'plugins')
const vietato = nome => /(^|\/)(\.env|sessioni|database\.json|node_modules)(\/|$)/i.test(nome)
async function elenco(dir = radice()) {
  const out = []
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...await elenco(p))
    else if (e.name.endsWith('.js')) out.push(p)
  }
  return out
}
function sicuro(input) {
  const pulito = String(input || '').trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (!pulito || pulito.includes('..') || vietato(pulito)) return null
  const nome = pulito.endsWith('.js') ? pulito : pulito + '.js'
  const target = path.resolve(radice(), nome)
  return target.startsWith(radice() + path.sep) ? target : null
}
async function dentroPlugins(file) {
  try {
    const reale = await fs.realpath(file)
    const radiceReale = await fs.realpath(radice())
    return reale === radiceReale || reale.startsWith(radiceReale + path.sep) ? file : null
  } catch {
    return null
  }
}
async function trova(input, fuzzy = false) {
  const diretto = sicuro(input)
  if (diretto && await fs.access(diretto).then(() => true).catch(() => false)) return dentroPlugins(diretto)
  const base = path.basename(String(input || '')).replace(/\.js$/i, '').toLowerCase()
  if (!base || vietato(base)) return null
  const files = await elenco()
  const esatto = files.find(f => path.basename(f, '.js').toLowerCase() === base)
  if (esatto) return dentroPlugins(esatto)
  if (!fuzzy) return null
  const parziali = files.filter(f => path.basename(f, '.js').toLowerCase().includes(base))
  return parziali.length === 1 ? dentroPlugins(parziali[0]) : null
}
const testo = (titolo, righe) => box('🧩', titolo, righe)
async function ricarica(rel) {
  if (typeof global.reload !== 'function' || !rel) return null
  return global.reload('change', rel).catch(() => false)
}
async function handler(m, extra) {
  const cmd = String(extra.command || '').toLowerCase()
  const arg = (extra.args || []).join(' ').trim()
  if (['listplugin', 'listaplugin', 'plugins'].includes(cmd)) {
    const files = (await elenco()).map(f => path.relative(radice(), f)).sort()
    const filtro = arg.toLowerCase()
    const righe = files.filter(f => !filtro || f.toLowerCase().includes(filtro))
    if (!righe.length) return m.reply(testo('𝐋𝐢𝐬𝐭𝐚 𝐩𝐥𝐮𝐠𝐢𝐧', ['nessun plugin trovato']))
    const visibili = righe.slice(0, 60)
    return m.reply(testo('𝐋𝐢𝐬𝐭𝐚 𝐩𝐥𝐮𝐠𝐢𝐧', [`${righe.length} plugin${filtro ? ` con "${arg}"` : ''}`, ...visibili, ...(righe.length > visibili.length ? [`…e altri ${righe.length - visibili.length}: filtra con .listplugin <testo>`] : [])]))
  }
  if (!arg) return m.reply(testo('𝐆𝐞𝐬𝐭𝐢𝐨𝐧𝐞 𝐩𝐥𝐮𝐠𝐢𝐧', [`uso: .${cmd} <nome plugin>`, 'esempio: .gp ping', 'lista: .listplugin']))
  if (['getplugin', 'gp'].includes(cmd)) {
    const file = await trova(arg, true)
    if (!file) {
      const base = path.basename(arg).replace(/\.js$/i, '').toLowerCase()
      const candidati = (await elenco()).map(f => path.relative(radice(), f)).filter(f => path.basename(f, '.js').toLowerCase().includes(base)).sort()
      if (candidati.length > 1) return m.reply(testo('𝐏𝐥𝐮𝐠𝐢𝐧 𝐚𝐦𝐛𝐢𝐠𝐮𝐨', [`${candidati.length} candidati, specifica il percorso`, ...candidati.slice(0, 15)]))
      return m.reply(testo('𝐏𝐥𝐮𝐠𝐢𝐧 𝐧𝐨𝐧 𝐭𝐫𝐨𝐯𝐚𝐭𝐨', [arg]))
    }
    const rel = path.relative(radice(), file)
    return extra.conn.sendMessage(m.chat, { document: await fs.readFile(file), fileName: path.basename(file), mimetype: 'text/javascript', caption: testo('𝐆𝐞𝐭 𝐩𝐥𝐮𝐠𝐢𝐧', [rel]) }, { quoted: m })
  }
  if (['delplugin', 'deleteplugin', 'elimina', 'eliminaplugin'].includes(cmd)) {
    const file = await trova(arg)
    if (!file) return m.reply(testo('𝐏𝐥𝐮𝐠𝐢𝐧 𝐧𝐨𝐧 𝐭𝐫𝐨𝐯𝐚𝐭𝐨', [arg]))
    const rel = path.relative(radice(), file)
    await fs.unlink(file)
    const ricaricato = await ricarica(rel)
    return m.reply(testo('𝐏𝐥𝐮𝐠𝐢𝐧 𝐞𝐥𝐢𝐦𝐢𝐧𝐚𝐭𝐨', [rel, ...(ricaricato === false ? ['rimozione dal runtime non confermata'] : [])]))
  }
  if (['editplugin', 'salva', 'saveplugin'].includes(cmd)) {
    const nome = (extra.args || [])[0]
    const esistente = await trova(nome)
    const file = esistente || sicuro(nome)
    if (!file) return m.reply(testo('𝐏𝐞𝐫𝐜𝐨𝐫𝐬𝐨 𝐧𝐨𝐧 𝐯𝐚𝐥𝐢𝐝𝐨', [String(nome || '')]))
    let code = m.quoted?.text || m.quoted?.caption || (extra.args || []).slice(1).join(' ')
    code = String(code || '').replace(/^```(?:javascript|js)?\n?/i, '').replace(/\n?```$/, '').trim()
    if (!code) return m.reply(testo('𝐄𝐝𝐢𝐭 𝐩𝐥𝐮𝐠𝐢𝐧', ['cita il messaggio col codice', `uso: .${cmd} <nome> citando il codice`]))
    let antenato = path.dirname(file)
    while (!await fs.access(antenato).then(() => true).catch(() => false)) antenato = path.dirname(antenato)
    if (!await dentroPlugins(antenato)) return m.reply(testo('𝐏𝐞𝐫𝐜𝐨𝐫𝐬𝐨 𝐧𝐨𝐧 𝐯𝐚𝐥𝐢𝐝𝐨', [String(nome || '')]))
    await fs.mkdir(path.dirname(file), { recursive: true })
    if (!await dentroPlugins(path.dirname(file))) return m.reply(testo('𝐏𝐞𝐫𝐜𝐨𝐫𝐬𝐨 𝐧𝐨𝐧 𝐯𝐚𝐥𝐢𝐝𝐨', [String(nome || '')]))
    const tmp = path.join(os.tmpdir(), `chatbridge-plugin-check-${process.pid}-${Date.now()}.mjs`)
    await fs.writeFile(tmp, code + '\n')
    try {
      await esegui(process.execPath, ['--check', tmp], { timeout: 15000 })
    } catch (e) {
      await fs.unlink(tmp).catch(() => {})
      return m.reply(testo('𝐒𝐢𝐧𝐭𝐚𝐬𝐬𝐢 𝐞𝐫𝐫𝐚𝐭𝐚', [String(e.stderr || e.message).split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300)]))
    }
    await fs.unlink(tmp).catch(() => {})
    const tmpLocale = path.join(path.dirname(file), `.check-${process.pid}-${Date.now()}.mjs`)
    await fs.writeFile(tmpLocale, code + '\n')
    try {
      const script = "import(process.argv[1]).then(m => { const p = m.default; if (!p || (typeof p !== 'function' && typeof p !== 'object')) { console.error('export default non valido'); process.exit(2) } process.exit(0) }).catch(e => { console.error(e?.message || e); process.exit(1) })"
      await esegui(process.execPath, ['--input-type=module', '-e', script, new URL(`file://${tmpLocale}`).href], { timeout: 20000, cwd: process.cwd() })
    } catch (e) {
      await fs.unlink(tmpLocale).catch(() => {})
      return m.reply(testo('𝐏𝐥𝐮𝐠𝐢𝐧 𝐧𝐨𝐧 𝐬𝐚𝐥𝐯𝐚𝐭𝐨', ['errore al caricamento, file precedente intatto', String(e.stderr || e.message).split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300)]))
    }
    await fs.rename(tmpLocale, file)
    const ricaricato = await ricarica(path.relative(radice(), file))
    return m.reply(testo('𝐏𝐥𝐮𝐠𝐢𝐧 𝐬𝐚𝐥𝐯𝐚𝐭𝐨', [path.relative(radice(), file), 'sintassi e caricamento corretti', ...(ricaricato === false ? ['ricarica runtime non riuscita, controlla i log'] : [])]))
  }
}
export default definePlugin(handler, {
  name: 'owner-plugin-manager',
  command: ['getplugin', 'gp', 'delplugin', 'deleteplugin', 'eliminaplugin', 'editplugin', 'salva', 'saveplugin', 'listplugin', 'listaplugin', 'plugins'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Get, elimina, edit e salva plugin',
  icon: '🧩',
  permissions: { roles: ['owner'] }
})
