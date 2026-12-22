import fs from 'fs'
import path from 'path'
import { pluginUi } from '../lib/plugin-font.js'
import { definePlugin } from '../lib/plugin-utils.js'
import { box, footerChatBridge, conStileChatBridge } from '../lib/stile-chatbridge.js'
import { cardClassifica, cardPersona, nomePulito } from '../lib/card-chatbridge-stats.js'
import { menzioneNativa, phoneOf, sameUser } from '../lib/jid-tools.js'

const TZ = 'Europe/Rome'
const STORE_DIR = path.join(process.cwd(), 'storage', 'file-json')
const STORE_FILE = path.join(STORE_DIR, 'top-messaggi.json')
const SAVE_INTERVAL = 5000
const ANNOUNCE = true
const TOP_SIZE = 10
const RECAP_SIZE = 5
const MEDALS = ['🥇', '🥈', '🥉']
const IGNORED_TYPES = new Set(['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage', 'pollUpdateMessage'])
const WEEKDAYS = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']

function loadStore() {
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true })
  } catch {}
  try {
    const data = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'))
    if (data && typeof data === 'object' && !Array.isArray(data) && data.chats && typeof data.chats === 'object' && !Array.isArray(data.chats)) return data
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      try {
        fs.renameSync(STORE_FILE, `${STORE_FILE}.corrupt-${Date.now()}`)
      } catch {}
      console.error('[top-messaggi] file json non valido, ne creo uno nuovo:', error?.message)
    }
  }
  return { version: 1, chats: {} }
}

const state = global.__msgStatsStore || (global.__msgStatsStore = { data: loadStore(), dirty: true })

function markDirty() {
  state.dirty = true
}

function flush() {
  if (!state.dirty) return
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true })
    const tmp = `${STORE_FILE}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(state.data))
    fs.renameSync(tmp, STORE_FILE)
    state.dirty = false
  } catch (error) {
    console.error('[top-messaggi] salvataggio json:', error)
  }
}

function getChat(jid) {
  const chat = state.data.chats[jid]
  return chat && typeof chat === 'object' && !Array.isArray(chat) ? chat : (state.data.chats[jid] = {})
}

global.__msgStatsFlush = flush
if (!global.__msgStatsExitHooked) {
  global.__msgStatsExitHooked = true
  process.on('exit', () => global.__msgStatsFlush?.())
  process.on('beforeExit', () => global.__msgStatsFlush?.())
}
if (global.__msgStatsSaveTimer) clearInterval(global.__msgStatsSaveTimer)
global.__msgStatsSaveTimer = setInterval(flush, SAVE_INTERVAL)
global.__msgStatsSaveTimer.unref?.()
flush()

const pad = n => String(n).padStart(2, '0')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function romeParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23'
  })
  const parts = {}
  for (const p of formatter.formatToParts(date)) parts[p.type] = p.value
  return parts
}

function periodKeys(date = new Date()) {
  const p = romeParts(date)
  const year = Number(p.year)
  const month = Number(p.month)
  const day = Number(p.day)
  const target = new Date(Date.UTC(year, month - 1, day))
  const dayIndex = (target.getUTCDay() + 6) % 7
  target.setUTCDate(target.getUTCDate() - dayIndex + 3)
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4))
  const week = 1 + Math.round(((target - firstThursday) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7)
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    week: `${target.getUTCFullYear()}-W${pad(week)}`
  }
}

function secondsToReset(scope, date = new Date()) {
  const p = romeParts(date)
  const toMidnight = 86400 - (Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second))
  if (scope === 'daily') return toMidnight
  return (6 - (WEEKDAYS[p.weekday] ?? 0)) * 86400 + toMidnight
}

function formatDuration(seconds) {
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (d > 0) return `${d}g ${h}h ${m}m`
  if (h > 0) return `${h}h ${m}m`
  return `${Math.max(m, 1)}m`
}

function prettyDay(key) {
  const [y, m, d] = String(key).split('-')
  return `${Number(d)} ${MONTHS[Number(m) - 1] || m} ${y}`
}

function prettyWeek(key) {
  const [y, w] = String(key).split('-W')
  return `settimana ${Number(w)} del ${y}`
}

const plain = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}

function ensureStats(chat) {
  const s = chat
  s.daily = plain(s.daily)
  s.weekly = plain(s.weekly)
  s.total = plain(s.total)
  s.pending = Array.isArray(s.pending) ? s.pending.filter(item => item && typeof item === 'object' && ['daily', 'weekly'].includes(item.type) && item.label && Array.isArray(item.top)) : []
  s.annunciati = plain(s.annunciati)
  s.names = plain(s.names)
  s.streaks = plain(s.streaks)
  if (!Array.isArray(s.seen)) s.seen = []
  if (!s.since) s.since = Date.now()
  return s
}

function sumValues(map) {
  return Object.values(map).reduce((acc, n) => acc + (Number(n) || 0), 0)
}

function topEntries(map, limit) {
  const uniti = new Map()
  for (const [jid, n] of Object.entries(map)) {
    const chiave = phoneOf(jid) || jid
    const prec = uniti.get(chiave)
    uniti.set(chiave, [prec && String(prec[0]).endsWith('@s.whatsapp.net') ? prec[0] : jid, (prec ? prec[1] : 0) + (Number(n) || 0)])
  }
  return [...uniti.values()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, limit)
}

const canon = jid => {
  const phone = phoneOf(jid)
  return phone ? `${phone}@s.whatsapp.net` : jid
}
const targetDi = m => canon(m.mentionedJid?.[0] || m.quoted?.senderPn || m.quoted?.sender || m.senderPn || m.sender)
const countOf = (map, target) => Object.entries(map || {}).reduce((acc, [jid, n]) => acc + (sameUser(jid, target) ? Number(n) || 0 : 0), 0)
const rankOf = (map, target) => {
  const sorted = topEntries(map || {}, Object.keys(map || {}).length)
  const i = sorted.findIndex(([jid]) => sameUser(jid, target))
  return i >= 0 ? `#${i + 1}` : '—'
}
function streakOf(s, target) {
  let cur = 0
  let best = 0
  for (const [jid, v] of Object.entries(s.streaks || {})) {
    if (!sameUser(jid, target)) continue
    cur = Math.max(cur, Number(v?.cur) || 0)
    best = Math.max(best, Number(v?.best) || 0)
  }
  return { cur, best }
}
function topStreaks(s, limit) {
  const uniti = new Map()
  for (const [jid, v] of Object.entries(s.streaks || {})) {
    const chiave = phoneOf(jid) || jid
    const prec = uniti.get(chiave)
    const cur = Math.max(Number(prec?.[1]?.cur) || 0, Number(v?.cur) || 0)
    uniti.set(chiave, [prec && String(prec[0]).endsWith('@s.whatsapp.net') ? prec[0] : canon(jid), { cur }])
  }
  return [...uniti.values()].filter(([, v]) => v.cur > 0).sort((a, b) => b[1].cur - a[1].cur).slice(0, limit)
}

function mezzanotteRoma(year, month, day) {
  let guess = Date.UTC(year, month - 1, day)
  for (let i = 0; i < 3; i++) {
    const p = romeParts(new Date(guess))
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second))
    guess += Date.UTC(year, month - 1, day) - asUtc
  }
  return guess
}

function prossimaMezzanotte(now = Date.now()) {
  const p = romeParts(new Date(now))
  const next = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + 1))
  return mezzanotteRoma(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())
}

function scadenzaRecap(item) {
  if (item.type === 'daily') {
    const [y, m, d] = String(item.label).split('-').map(Number)
    const next = new Date(Date.UTC(y, m - 1, d + 1))
    return mezzanotteRoma(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())
  }
  const [y, w] = String(item.label).split('-W').map(Number)
  const jan4 = new Date(Date.UTC(y, 0, 4))
  const monday = new Date(jan4)
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + w * 7)
  return mezzanotteRoma(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate())
}

function rollover(s) {
  const keys = periodKeys()
  if (s.day !== keys.day) {
    if (s.day && Object.keys(s.daily).length) {
      if (!s.annunciati[`daily:${s.day}`] && !s.pending.some(item => item.type === 'daily' && item.label === s.day)) s.pending.push({ type: 'daily', label: s.day, top: topEntries(s.daily, RECAP_SIZE), total: sumValues(s.daily), createdAt: Date.now() })
    }
    s.daily = {}
    s.day = keys.day
  }
  if (s.week !== keys.week) {
    if (s.week && Object.keys(s.weekly).length) {
      if (!s.annunciati[`weekly:${s.week}`] && !s.pending.some(item => item.type === 'weekly' && item.label === s.week)) s.pending.push({ type: 'weekly', label: s.week, top: topEntries(s.weekly, RECAP_SIZE), total: sumValues(s.weekly), createdAt: Date.now() })
    }
    s.weekly = {}
    s.week = keys.week
  }
  if (s.pending.length > 4) s.pending = s.pending.slice(-4)
  return s
}

function rankLine(index, jid, count) {
  const medal = MEDALS[index] || `${index + 1}.`
  return `┊ 『 ${medal} 』 ${menzioneNativa(jid).token} · ${count} msg`
}

function buildRecap(item) {
  const isDaily = item.type === 'daily'
  const title = isDaily ? `🌙 RIEPILOGO GIORNALIERO` : `📅 RIEPILOGO SETTIMANALE`
  const label = isDaily ? prettyDay(item.label) : prettyWeek(item.label)
  const head = pluginUi.panel(title, [
    pluginUi.row('🗓️', 'Periodo:', label),
    pluginUi.row('💬', 'Messaggi:', item.total)
  ])
  const body = pluginUi.sectionBox('🏆 PODIO', item.top.map(([jid, n], i) => rankLine(i, jid, n)))
  const closing = isDaily
    ? '♻️ Classifica giornaliera azzerata, si riparte!'
    : '♻️ Classifica settimanale azzerata, si riparte!'
  return {
    text: [head, body, closing, pluginUi.footer()].join('\n\n'),
    mentions: item.top.map(([jid]) => menzioneNativa(jid).jid)
  }
}

let announcing = false

async function runAnnouncer() {
  const conn = global.conn?.user ? global.conn : global.__msgStatsConn
  const chats = state.data.chats
  if (!ANNOUNCE || announcing || !conn) return
  announcing = true
  try {
    for (const [jid, chat] of Object.entries(chats)) {
      if (!jid.endsWith('@g.us') || !chat || typeof chat !== 'object') continue
      const s = ensureStats(chat)
      const before = `${s.day}|${s.week}|${s.pending.length}`
      rollover(s)
      if (`${s.day}|${s.week}|${s.pending.length}` !== before) markDirty()
      while (s.pending.length) {
        const item = s.pending[0]
        const chiave = `${item.type}:${item.label}`
        if (s.annunciati[chiave]) {
          s.pending.shift()
          markDirty()
          continue
        }
        const scadenza = scadenzaRecap(item)
        if (scadenza && Date.now() - scadenza > 6 * 3600000) {
          s.annunciati[chiave] = Date.now()
          s.pending.shift()
          markDirty()
          continue
        }
        const { text, mentions } = buildRecap(item)
        try {
          await conn.sendMessage(jid, { text, mentions })
        } catch {
          break
        }
        s.annunciati[chiave] = Date.now()
        s.pending.shift()
        markDirty()
        flush()
        await sleep(2500)
      }
    }
  } catch (error) {
    console.error('[top-messaggi] announcer:', error)
  } finally {
    announcing = false
  }
}

function programmaMezzanotte() {
  if (global.__msgStatsMidnightTimer) clearTimeout(global.__msgStatsMidnightTimer)
  const delay = Math.max(50, prossimaMezzanotte() - Date.now() + 50)
  global.__msgStatsMidnightTimer = setTimeout(async () => {
    await runAnnouncer()
    programmaMezzanotte()
  }, delay)
}
if (global.__msgStatsTimer) clearInterval(global.__msgStatsTimer)
global.__msgStatsTimer = setInterval(runAnnouncer, 60 * 1000)
global.__msgStatsTimer.unref?.()
programmaMezzanotte()
setTimeout(runAnnouncer, 1000).unref?.()

function parseCommand(m) {
  const raw = String(m.text || '').trim().replace(/^[.#]/, '')
  const [command = '', ...args] = raw.split(/\s+/)
  return { command: command.toLowerCase(), args }
}

function resolveScope(command, args) {
  if (command === 'topgiorno' || command === 'topoggi') return 'daily'
  if (command === 'topsettimana' || command === 'topsettimanale') return 'weekly'
  if (command === 'topglobale' || command === 'topgruppo') return 'total'
  const first = String(args[0] || '').toLowerCase()
  if (['settimana', 'settimanale', 'week'].includes(first)) return 'weekly'
  if (['globale', 'totale', 'sempre', 'all'].includes(first)) return 'total'
  return 'daily'
}

function scopeInfo(scope, s) {
  if (scope === 'weekly') return { title: `TOP SETTIMANALE`, label: prettyWeek(s.week), map: s.weekly, reset: true }
  if (scope === 'total') return { title: `TOP GLOBALE DEL GRUPPO`, label: `dal ${prettyDay(periodKeys(new Date(s.since)).day)}`, map: s.total, reset: false }
  return { title: `TOP GIORNALIERO`, label: prettyDay(s.day), map: s.daily, reset: true }
}

async function showTop(conn, m, scope, s) {
  const info = scopeInfo(scope, s)
  const entries = topEntries(info.map, TOP_SIZE)
  if (!entries.length) {
    return conn.sendMessage(m.chat, { text: '📭 Ancora nessun messaggio registrato per questa classifica.' }, { quoted: m })
  }
  const total = sumValues(info.map)
  const ranking = topEntries(info.map, Object.keys(info.map).length)
  const participants = ranking.length
  const position = ranking.findIndex(([jid]) => sameUser(jid, m.senderPn || m.sender))
  const headRows = [
    pluginUi.row('🗓️', 'Periodo:', info.label),
    pluginUi.row('💬', 'Messaggi:', total),
    pluginUi.row('👥', 'Partecipanti:', participants)
  ]
  if (info.reset) headRows.push(pluginUi.row('♻️', 'Reset tra:', formatDuration(secondsToReset(scope === 'weekly' ? 'weekly' : 'daily'))))
  const sections = [
    pluginUi.panel(`📊 ${info.title}`, headRows),
    pluginUi.sectionBox('🏆 CLASSIFICA', entries.map(([jid, n], i) => rankLine(i, jid, n)))
  ]
  if (position >= 0) {
    sections.push(pluginUi.sectionBox('👤 LA TUA POSIZIONE', [
      pluginUi.row('📍', 'Posto:', `#${position + 1}`),
      pluginUi.row('💬', 'Messaggi:', ranking[position][1])
    ]))
  }
  return conn.sendMessage(m.chat, {
    text: [...sections, pluginUi.footer()].join('\n\n'),
    mentions: entries.map(([jid]) => menzioneNativa(jid).jid)
  }, { quoted: m })
}

async function resetStats(conn, m, s, args, extra) {
  const allowed = extra?.isAdmin || extra?.isModerator || extra?.isOwner || extra?.isROwner
  if (!allowed) {
    return conn.sendMessage(m.chat, { text: '⛔ Solo admin e moderatori possono azzerare le classifiche.' }, { quoted: m })
  }
  const first = String(args[0] || '').toLowerCase()
  const targets = {
    giorno: ['daily'],
    oggi: ['daily'],
    settimana: ['weekly'],
    globale: ['total'],
    totale: ['total'],
    tutto: ['daily', 'weekly', 'total'],
    tutte: ['daily', 'weekly', 'total']
  }[first]
  if (!targets) {
    return conn.sendMessage(m.chat, {
      text: [
        pluginUi.panel('♻️ RESET CLASSIFICHE', [
          pluginUi.row('🌙', '.resetstats giorno', 'azzera oggi'),
          pluginUi.row('📅', '.resetstats settimana', 'azzera la settimana'),
          pluginUi.row('🌍', '.resetstats globale', 'azzera la globale'),
          pluginUi.row('🧹', '.resetstats tutto', 'azzera tutto')
        ]),
        pluginUi.footer()
      ].join('\n\n')
    }, { quoted: m })
  }
  if (targets.length === 3) {
    s.streaks = {}
    s.seen = []
    s.pending = []
  }
  const labels = { daily: 'giornaliera', weekly: 'settimanale', total: 'globale' }
  const cleared = []
  for (const key of targets) {
    const removed = sumValues(s[key])
    s[key] = {}
    if (key === 'daily') s.pending = s.pending.filter(item => item.type !== 'daily')
    if (key === 'weekly') s.pending = s.pending.filter(item => item.type !== 'weekly')
    if (key === 'total') s.since = Date.now()
    cleared.push(pluginUi.row('✅', `Classifica ${labels[key]}:`, `${removed} msg rimossi`))
  }
  markDirty()
  flush()
  return conn.sendMessage(m.chat, {
    text: [pluginUi.panel('♻️ CLASSIFICHE AZZERATE', cleared), pluginUi.footer()].join('\n\n')
  }, { quoted: m })
}


const nomeDi = (s, jid) => {
  for (const [chiave, nome] of Object.entries(s.names || {})) {
    if (sameUser(chiave, jid) && nomePulito(nome) !== 'Membro ChatBridge') return nomePulito(nome)
  }
  return 'Membro ChatBridge'
}

async function inviaCard(conn, m, image, caption, mentions = []) {
  const payload = await conStileChatBridge(conn, { image, caption, mentions: [...new Set(mentions.filter(Boolean).map(jid => menzioneNativa(jid).jid))] }, { titoloAd: 'ChatBridge · Classifiche', descrizione: 'chatbridge.it · statistiche messaggi del gruppo' })
  return conn.sendMessage(m.chat, payload, { quoted: m })
}

async function showTopCard(conn, m, scope, s) {
  const info = scopeInfo(scope, s)
  const entries = topEntries(info.map, TOP_SIZE)
  if (!entries.length) return conn.sendMessage(m.chat, { text: box('📭', 'Classifica vuota', ['Ancora nessun messaggio registrato']) }, { quoted: m })
  const caption = [box('🏆', info.title, [
    `Periodo · ${info.label}`,
    `Messaggi · ${sumValues(info.map)} · Partecipanti · ${topEntries(info.map, Object.keys(info.map).length).length}`,
    info.reset ? `Reset tra · ${formatDuration(secondsToReset(scope === 'weekly' ? 'weekly' : 'daily'))}` : null,
    ...entries.map(([jid, n], i) => `${MEDALS[i] || `#${i + 1}`} ${menzioneNativa(jid).token} · ${n} msg`)
  ])].join('\n')
  try {
    const image = await cardClassifica({ conn, chatJid: m.chat, titolo: info.title, sottotitolo: `${info.label} · ${sumValues(info.map)} messaggi`, righe: entries.map(([jid, count]) => ({ jid, count, nome: nomeDi(s, jid) })) })
    return inviaCard(conn, m, image, caption, entries.map(([jid]) => jid))
  } catch {
    return conn.sendMessage(m.chat, await conStileChatBridge(conn, { text: caption, mentions: entries.map(([jid]) => menzioneNativa(jid).jid) }), { quoted: m })
  }
}

async function showUserCard(conn, m, s) {
  const target = targetDi(m)
  const oggi = countOf(s.daily, target)
  const settimana = countOf(s.weekly, target)
  const totale = countOf(s.total, target)
  const st = streakOf(s, target)
  const caption = box('📈', 'Statistiche messaggi', [
    `Utente · ${menzioneNativa(target).token}`,
    `Oggi · ${oggi} (${rankOf(s.daily, target)}) · Settimana · ${settimana} (${rankOf(s.weekly, target)})`,
    `Totale · ${totale} (${rankOf(s.total, target)}) · 🔥 Streak · ${st.cur} giorni (record ${st.best})`
  ])
  try {
    const image = await cardPersona({ conn, chatJid: m.chat, jid: target, nome: nomeDi(s, target), titolo: 'Statistiche', sottotitolo: 'messaggi nel gruppo · ChatBridge', streak: st.cur, stats: [
      { label: 'Oggi', value: `${oggi} · ${rankOf(s.daily, target)}` },
      { label: 'Settimana', value: `${settimana} · ${rankOf(s.weekly, target)}` },
      { label: 'Totale', value: `${totale} · ${rankOf(s.total, target)}` },
      { label: 'Record streak', value: `${st.best} giorni` }
    ] })
    return inviaCard(conn, m, image, caption, [target])
  } catch {
    return conn.sendMessage(m.chat, await conStileChatBridge(conn, { text: caption, mentions: [menzioneNativa(target).jid] }), { quoted: m })
  }
}

async function showStreak(conn, m, s) {
  const target = targetDi(m)
  const st = streakOf(s, target)
  const top = topStreaks(s, 5)
  const caption = box('🔥', 'Streak giorni', [
    `${menzioneNativa(target).token} · ${st.cur} giorni di fila · record ${st.best}`,
    'Scrivi ogni giorno nel gruppo per non spezzarla',
    ...top.map(([jid, v], i) => `${MEDALS[i] || `#${i + 1}`} ${menzioneNativa(jid).token} · 🔥 ${v.cur}`)
  ])
  try {
    const image = await cardPersona({ conn, chatJid: m.chat, jid: target, nome: nomeDi(s, target), titolo: 'Streak giorni', sottotitolo: 'ogni giorno conta · ChatBridge', streak: st.cur, stats: [
      { label: 'Serie attuale', value: `${st.cur} giorni` },
      { label: 'Record', value: `${st.best} giorni` },
      { label: 'Messaggi oggi', value: `${countOf(s.daily, target)}` },
      { label: 'Totale gruppo', value: `${countOf(s.total, target)}` }
    ] })
    return inviaCard(conn, m, image, caption, [target, ...top.map(([jid]) => jid)])
  } catch {
    return conn.sendMessage(m.chat, await conStileChatBridge(conn, { text: caption, mentions: [menzioneNativa(target).jid] }), { quoted: m })
  }
}

async function showGroupCard(conn, m, s) {
  let subject = 'Gruppo'
  let members = Object.keys(s.total).length
  try {
    const meta = await conn.groupMetadata(m.chat)
    subject = meta?.subject || subject
    members = meta?.participants?.length || members
  } catch {}
  const top = topEntries(s.total, 1)[0]
  const caption = box('👥', 'Statistiche gruppo', [
    `${subject} · ${members} membri`,
    `Oggi · ${sumValues(s.daily)} · Settimana · ${sumValues(s.weekly)} · Totale · ${sumValues(s.total)}`,
    top ? `Campione · ${menzioneNativa(top[0]).token} · ${top[1]} msg` : null
  ])
  try {
    const image = await cardPersona({ conn, chatJid: m.chat, jid: m.chat, nome: subject, titolo: 'Il gruppo', sottotitolo: `${members} membri · ChatBridge`, stats: [
      { label: 'Oggi', value: `${sumValues(s.daily)} msg` },
      { label: 'Settimana', value: `${sumValues(s.weekly)} msg` },
      { label: 'Totale', value: `${sumValues(s.total)} msg` },
      { label: 'Attivi totali', value: `${topEntries(s.total, Object.keys(s.total).length).length}` }
    ] })
    return inviaCard(conn, m, image, caption, top ? [top[0]] : [])
  } catch {
    return conn.sendMessage(m.chat, await conStileChatBridge(conn, { text: caption }), { quoted: m })
  }
}

async function showTopGroups(conn, m) {
  const rows = []
  for (const [jid, chat] of Object.entries(state.data.chats)) {
    if (!jid.endsWith('@g.us') || !chat?.total) continue
    const count = sumValues(chat.total)
    if (count > 0) rows.push({ jid, count, nome: chat.subject || 'Gruppo ChatBridge' })
  }
  rows.sort((a, b) => b.count - a.count)
  const top = rows.slice(0, TOP_SIZE)
  await Promise.all(top.filter(r => r.nome === 'Gruppo ChatBridge').map(async r => {
    try {
      const meta = await conn.groupMetadata(r.jid)
      if (meta?.subject) {
        r.nome = meta.subject
        state.data.chats[r.jid].subject = meta.subject
        markDirty()
      }
    } catch {}
  }))
  if (!top.length) return conn.sendMessage(m.chat, { text: box('📭', 'Top gruppi', ['Ancora nessun dato']) }, { quoted: m })
  const caption = box('🌍', 'Top gruppi', [...top.map((r, i) => `${MEDALS[i] || `#${i + 1}`} ${r.nome} · ${r.count} msg`)])
  try {
    const image = await cardClassifica({ conn, chatJid: m.chat, titolo: 'Top gruppi', sottotitolo: 'messaggi totali · ChatBridge', righe: top })
    return inviaCard(conn, m, image, caption, [])
  } catch {
    return conn.sendMessage(m.chat, await conStileChatBridge(conn, { text: caption }), { quoted: m })
  }
}

async function statsCommand(m, extra) {
  if (!String(m.chat || '').endsWith('@g.us')) {
    return this.sendMessage(m.chat, { text: '⚠️ Questo comando funziona solo nei gruppi.' }, { quoted: m })
  }
  const s = rollover(ensureStats(getChat(m.chat)))
  markDirty()
  const { command, args } = parseCommand(m)
  if (command === 'resetstats' || command === 'resetclassifica') return resetStats(this, m, s, args, extra)
  if (command === 'st' || command === 'stats') return showUserCard(this, m, s)
  if (command === 'streakgiorni' || command === 'seriegiorni') return showStreak(this, m, s)
  if (command === 'gruppo') return showGroupCard(this, m, s)
  if (command === 'topgruppi') return showTopGroups(this, m)
  if (['top10', 'classifica', 'mtop'].includes(command)) return showTopCard(this, m, resolveScope(command, args), s)
  return showTop(this, m, resolveScope(command, args), s)
}

const plugin = definePlugin(statsCommand, {
  name: 'top-messaggi',
  command: ['topmsg', 'topgiorno', 'topoggi', 'topsettimana', 'topsettimanale', 'topglobale', 'topgruppo', 'st', 'resetstats', 'top10', 'classifica', 'mtop', 'stats', 'gruppo', 'topgruppi', 'resetclassifica', 'streakgiorni', 'seriegiorni'],
  customPrefix: /^[.#]/,
  category: 'group',
  target: 'group',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Classifiche messaggi del gruppo: giornaliera, settimanale e globale con reset automatico',
  icon: '🏆',
  order: 20,
  menu: false,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
})

plugin.all = async function (m) {
  try {
    global.__msgStatsConn = this
    if (m?.chat?.endsWith('@g.us') && this.groupMetadata && Date.now() - (global.__msgStatsSubjectAt?.[m.chat] || 0) > 6 * 3600000) { global.__msgStatsSubjectAt = global.__msgStatsSubjectAt || {}; global.__msgStatsSubjectAt[m.chat] = Date.now(); this.groupMetadata(m.chat).then(meta => { const c = getChat(m.chat); if (meta?.subject && c.subject !== meta.subject) { c.subject = meta.subject; markDirty() } }).catch(() => {}) }
    const chatId = m?.chat
    if (!chatId || !String(chatId).endsWith('@g.us')) return
    if (m.fromMe || m.isBaileys || !m.sender) return
    if (IGNORED_TYPES.has(m.mtype)) return
    const s = rollover(ensureStats(getChat(chatId)))
    const msgId = m.key?.id || m.id
    if (msgId) {
      if (s.seen.includes(msgId)) return
      s.seen.push(msgId)
      if (s.seen.length > 600) s.seen = s.seen.slice(-600)
    }
    const sender = canon(m.senderPn || m.sender)
    s.daily[sender] = (Number(s.daily[sender]) || 0) + 1
    s.weekly[sender] = (Number(s.weekly[sender]) || 0) + 1
    s.total[sender] = (Number(s.total[sender]) || 0) + 1
    if (m.pushName && !/^\d+$/.test(String(m.pushName))) s.names[sender] = String(m.pushName).slice(0, 40)
    const today = periodKeys().day
    const st = s.streaks[sender] || (s.streaks[sender] = { last: '', cur: 0, best: 0 })
    if (st.last !== today) {
      const ieri = periodKeys(new Date(Date.now() - 86400000)).day
      st.cur = st.last === ieri ? st.cur + 1 : 1
      st.best = Math.max(st.best || 0, st.cur)
      st.last = today
    }
    markDirty()
  } catch (error) {
    console.error('[top-messaggi] conteggio:', error)
  }
}

export default plugin