import fs from 'fs'
import path from 'path'
const lidToPn = new Map()
const pnToLid = new Map()
const lidSeen = new Set()
const MENTION_RE = /(?<![\p{L}\p{N}_.@])@\+?(\d{5,20})(?:@(lid|s\.whatsapp\.net))?(?![\p{L}\p{N}_@])/gu
const file = () => path.resolve(process.cwd(), 'storage', 'lid-mapping.json')
let saveTimer = null
try {
  const saved = JSON.parse(fs.readFileSync(file(), 'utf8'))
  for (const [lid, pn] of Object.entries(saved || {})) {
    const l = String(lid).split('@')[0].split(':')[0]
    const p = String(pn).split('@')[0].split(':')[0]
    if (/^\d+$/.test(l) && /^\d+$/.test(p) && l !== p) { lidToPn.set(l, p); pnToLid.set(p, l); lidSeen.add(l) }
  }
} catch {}
function scheduleSave() {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    try {
      fs.mkdirSync(path.dirname(file()), { recursive: true })
      const out = {}
      for (const [l, p] of lidToPn) out[`${l}@lid`] = `${p}@s.whatsapp.net`
      fs.writeFileSync(file() + '.tmp', JSON.stringify(out))
      fs.renameSync(file() + '.tmp', file())
    } catch {}
  }, 500)
  saveTimer.unref?.()
}
export const userOf = j => typeof j === 'string' ? j.split('@')[0].split(':')[0] : ''
export const isLid = j => typeof j === 'string' && j.endsWith('@lid')
export const isPn = j => typeof j === 'string' && (j.endsWith('@s.whatsapp.net') || j.endsWith('@c.us'))
const isUser = j => isLid(j) || isPn(j)
const formsOf = p => [p?.id, p?.lid, p?.jid, p?.phoneNumber, p?.pn, p?.participantPn, p?.participantLid].filter(x => typeof x === 'string' && x)
export function learnPair(a, b) {
  const lid = [a, b].find(isLid)
  const pn = [a, b].find(isPn)
  if (!lid || !pn) return false
  const l = userOf(lid), p = userOf(pn)
  if (!l || !p || l === p) return false
  lidSeen.add(l)
  if (lidToPn.get(l) === p) return true
  pnToLid.delete(lidToPn.get(l))
  lidToPn.delete(pnToLid.get(p))
  lidToPn.set(l, p)
  pnToLid.set(p, l)
  scheduleSave()
  try { global.identityResolver?.record?.(`${l}@lid`, `${p}@s.whatsapp.net`) } catch {}
  return true
}
export function learnParticipants(list) {
  for (const p of list || []) {
    if (!p || typeof p !== 'object') continue
    const f = formsOf(p)
    const lid = f.find(isLid), pn = f.find(isPn)
    if (lid) lidSeen.add(userOf(lid))
    if (lid && pn) learnPair(lid, pn)
  }
}
export function phoneOf(jid) {
  const u = userOf(jid)
  if (!u) return null
  if (lidToPn.has(u)) return lidToPn.get(u)
  if (isPn(jid)) return u
  try {
    const resolved = global.identityResolver?.resolve?.(jid)
    if (isPn(resolved)) { learnPair(jid, resolved); return userOf(resolved) }
  } catch {}
  return null
}
export function candidates(jid) {
  const u = userOf(jid).replace(/\D/g, '')
  if (!u) return []
  const out = new Set([u])
  if (lidToPn.has(u)) out.add(lidToPn.get(u))
  if (pnToLid.has(u)) out.add(pnToLid.get(u))
  const phone = phoneOf(jid)
  if (phone) out.add(phone)
  return [...out]
}
export function sameUser(a, b) {
  const ua = userOf(a).replace(/\D/g, '')
  const ub = userOf(b).replace(/\D/g, '')
  if (!ua || !ub) return false
  if (ua === ub && (isLid(a) === isLid(b) || !isUser(a) || !isUser(b))) return true
  if (lidToPn.get(ua) === ub || lidToPn.get(ub) === ua) return true
  const pa = phoneOf(a)
  const pb = phoneOf(b)
  return !!pa && pa === pb
}
export function participantMatches(p, jid) {
  return formsOf(p).some(f => sameUser(f, jid) || (!isUser(f) && userOf(f).replace(/\D/g, '') === userOf(jid).replace(/\D/g, '')))
}
export function nativeParticipantId(participants, jid) {
  learnParticipants(participants)
  for (const p of participants || []) if (participantMatches(p, jid)) return p.id || p.jid || null
  return null
}
export function preferredJid(jid) {
  const u = userOf(jid)
  if (!u) return null
  if (lidToPn.has(u)) return `${lidToPn.get(u)}@s.whatsapp.net`
  if (isLid(jid) || (!pnToLid.has(u) && lidSeen.has(u))) return `${u}@lid`
  return `${u}@s.whatsapp.net`
}
export function toJid(input) {
  if (!input) return null
  const s = input.toString().trim().toLowerCase().replace(/^@/, '')
  if (s.includes('@')) return isUser(s) ? preferredJid(s) : null
  const num = s.replace(/\D/g, '')
  if (lidToPn.has(num) || pnToLid.has(num) || lidSeen.has(num)) return preferredJid(num)
  return num.length >= 10 && num.length <= 15 ? `${num}@s.whatsapp.net` : null
}
function textTokens(text) {
  if (typeof text !== 'string' || !text.includes('@')) return []
  return [...text.matchAll(MENTION_RE)].map(([, digits, server]) => ({ digits, server }))
}
function textOf(message) {
  if (message?.conversation) return message.conversation
  for (const k of ['extendedTextMessage', 'imageMessage', 'videoMessage', 'documentMessage']) {
    const node = message?.[k] || message?.ephemeralMessage?.message?.[k] || message?.viewOnceMessage?.message?.[k]
    if (node?.text || node?.caption) return node.text || node.caption
  }
  return ''
}
function contextMentions(message) {
  const out = []
  const walk = (v, depth = 0) => {
    if (!v || typeof v !== 'object' || depth > 4) return
    if (Array.isArray(v.contextInfo?.mentionedJid)) out.push(...v.contextInfo.mentionedJid)
    for (const x of Object.values(v)) walk(x, depth + 1)
  }
  walk(message)
  return out
}
function resolveToken({ digits, server }) {
  if (server === 'lid' || lidSeen.has(digits)) return `${digits}@lid`
  if (digits.length < 10 || digits.length > 15) return null
  return `${digits}@s.whatsapp.net`
}
const formaPulita = jid => isUser(jid) ? `${userOf(jid)}@${isLid(jid) ? 'lid' : 's.whatsapp.net'}` : null
function collectMentions(raw, tokens, participants = null) {
  const out = [...new Set(raw.map(formaPulita).filter(Boolean))]
  const noti = new Set()
  for (const j of out) for (const c of candidates(j)) noti.add(c)
  for (const token of tokens) {
    if (noti.has(token.digits)) continue
    if (participants?.length && !lidSeen.has(token.digits) && !lidToPn.has(token.digits) && !pnToLid.has(token.digits) && !participants.some(p => participantMatches(p, token.digits))) continue
    const jid = resolveToken(token)
    if (!jid) continue
    out.push(jid)
    for (const c of candidates(jid)) noti.add(c)
  }
  return [...new Set(out)]
}
export function extractTargets(m, mentionedJid, args) {
  const raw = [mentionedJid, m?.mentionedJid, contextMentions(m?.message)].flatMap(x => x || []).map(toJid).filter(Boolean)
  const text = [textOf(m?.message), m?.text, m?.caption, Array.isArray(args) ? args.join(' ') : args].filter(Boolean).join(' ')
  const targets = collectMentions(raw, textTokens(text))
  const quotedForms = [m?.quoted?.senderPn, m?.quoted?.senderLid, m?.quoted?.sender, m?.quoted?.participantPn, m?.quoted?.participantLid, m?.quoted?.participant, m?.quoted?.key?.participantPn, m?.quoted?.key?.participantLid, m?.quoted?.key?.participant].filter(Boolean)
  const qLid = quotedForms.find(isLid), qPn = quotedForms.find(isPn)
  if (qLid && qPn) learnPair(qLid, qPn)
  const quoted = toJid(qPn || qLid || quotedForms[0])
  if (quoted && !targets.some(t => sameUser(t, quoted))) targets.push(quoted)
  if (!targets.length && Array.isArray(args)) {
    const num = args.join(' ').replace(/\D/g, '')
    const jid = toJid(num)
    if (jid) targets.push(jid)
  }
  return [...new Set(targets)]
}
export function menzioneNativa(jid) {
  const numero = phoneOf(jid) || userOf(jid)
  const lid = candidates(jid).find(c => c && c !== numero)
  if (lid) return { token: `@${lid}`, jid: `${lid}@lid`, numero }
  return { token: `@${numero}`, jid: isUser(jid) ? jid : `${numero}@s.whatsapp.net`, numero }
}
async function resolveViaRepo(conn, jid) {
  try {
    const repo = conn?.signalRepository?.lidMapping
    if (!repo?.getPNForLID || !isLid(jid)) return null
    const pn = await Promise.race([Promise.resolve(repo.getPNForLID(jid)), new Promise(r => setTimeout(() => r(null), 2500))])
    if (pn) { learnPair(jid, pn); return phoneOf(jid) }
  } catch {}
  return null
}
export async function resolveTargets(conn, m, mentionedJid, args, participants) {
  if (participants?.length) learnParticipants(participants)
  let targets = extractTargets(m, mentionedJid, args)
  if (m?.isGroup || String(m?.chat || '').endsWith('@g.us')) {
    if (!participants?.length && conn?.groupMetadata) {
      const md = await conn.groupMetadata(m.chat).catch(() => null)
      learnParticipants(md?.participants)
      participants = md?.participants
    }
    targets = extractTargets(m, mentionedJid, args)
  }
  await Promise.all(targets.filter(j => isLid(j) && !phoneOf(j)).slice(0, 20).map(j => resolveViaRepo(conn, j)))
  return [...new Set(targets.map(preferredJid).filter(Boolean))]
}
export async function fixMentions(conn, chat, content) {
  if (!content || typeof content !== 'object') return content
  const keys = ['text', 'caption'].filter(k => typeof content[k] === 'string')
  const fromContext = content.contextInfo?.mentionedJid || []
  const all = [...(content.mentions || []), ...fromContext].filter(j => typeof j === 'string' && j)
  const raw = all.filter(isUser)
  const isGroup = typeof chat === 'string' && chat.endsWith('@g.us')
  const tokens = isGroup ? keys.flatMap(k => textTokens(content[k])) : []
  if (!raw.length && !tokens.length) return content
  let participants = global.groupMetaCache?.get?.(chat)?.data?.participants || global.groupCache?.get?.(chat)?.participants || null
  if (isGroup && !participants?.length && conn?.groupMetadata) {
    const md = await Promise.race([conn.groupMetadata(chat).catch(() => null), new Promise(r => setTimeout(() => r(null), 1200))])
    participants = md?.participants || null
    if (participants?.length && global.groupMetaCache) global.groupMetaCache.set(chat, { data: md, timestamp: Date.now() })
  }
  if (participants?.length) learnParticipants(participants)
  const nativi = collectMentions(raw, tokens, participants).map(jid => {
    const nativo = participants?.length ? nativeParticipantId(participants, jid) : null
    return formaPulita(nativo) || formaPulita(jid) || jid
  })
  const resolved = []
  for (const jid of nativi) if (!resolved.some(t => sameUser(t, jid))) resolved.push(jid)
  const mentions = [...new Set([...resolved, ...all.filter(j => !isUser(j))])]
  if (!mentions.length) return content
  const perCifra = new Map()
  for (const j of resolved) for (const c of candidates(j)) if (!perCifra.has(c)) perCifra.set(c, j)
  const out = { ...content, mentions }
  out.contextInfo = { ...(content.contextInfo || {}), mentionedJid: mentions }
  for (const k of keys) {
    out[k] = out[k].replace(MENTION_RE, (full, digits, server) => {
      const target = perCifra.get(digits) || resolveToken({ digits, server })
      const finale = target && participants?.length ? formaPulita(nativeParticipantId(participants, target)) || target : target
      return finale && mentions.includes(finale) ? `@${userOf(finale)}` : full
    })
  }
  return out
}
export const jidTools = { userOf, isLid, isPn, learnPair, learnParticipants, phoneOf, candidates, sameUser, participantMatches, nativeParticipantId, preferredJid, toJid, extractTargets, resolveTargets, menzioneNativa, fixMentions }
global.jidTools = jidTools
export default jidTools
