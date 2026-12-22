import { menzioneNativa, participantMatches, phoneOf, sameUser } from '../../lib/jid-tools.js'
import fs from 'fs'
import path from 'path'
import { definePlugin } from '../../lib/plugin-utils.js'
import { box, conStileChatBridge } from '../../lib/stile-chatbridge.js'
const FILE = path.join(process.cwd(), 'storage', 'famiglia.json')
const carica = () => {
  let d = null
  try { d = JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch {}
  const record = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  const out = { coppie: record(d?.coppie), proposte: record(d?.proposte), figli: record(d?.figli) }
  for (const [k, v] of Object.entries(out.figli)) out.figli[k] = Array.isArray(v) ? v.filter(x => typeof x === 'string') : []
  return out
}
const salva = d => { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(d)); fs.renameSync(FILE + '.tmp', FILE) }
const canon = jid => {
  const phone = jid && phoneOf(jid)
  return phone ? `${phone}@s.whatsapp.net` : jid
}
const target = m => canon(m.mentionedJid?.[0] || m.quoted?.senderPn || m.quoted?.sender || null)
const chiaveDi = (obj, jid) => Object.keys(obj || {}).find(k => sameUser(k, jid)) || canon(jid)
const partnerDi = (d, jid) => {
  const partner = d.coppie[chiaveDi(d.coppie, jid)]
  return partner ? canon(partner) : null
}
const taglia = (s, n) => {
  const chars = [...String(s ?? '')]
  return chars.length > n ? `${chars.slice(0, n - 1).join('')}…` : chars.join('')
}
const nomeValido = n => {
  const nome = String(n || '').replace(/\s+/g, ' ').trim()
  return nome && !/^[+\d][\d\s().-]*$/.test(nome) ? nome : null
}
async function avatar(conn, jid) {
  try {
    const url = await Promise.race([conn.profilePictureUrl(jid, 'image'), new Promise(r => setTimeout(() => r(null), 2000))])
    if (!url) return null
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) })
    if (!res.ok) return null
    if (Number(res.headers.get('content-length') || 0) > 8 * 1024 * 1024) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.length > 8 * 1024 * 1024 ? null : buf
  } catch { return null }
}
const esc = t => String(t || '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]))
async function nomeVero(conn, m, jid) {
  if (sameUser(jid, m.sender) && nomeValido(m.pushName)) return nomeValido(m.pushName)
  try {
    const meta = m.isGroup ? await conn.groupMetadata(m.chat).catch(() => null) : null
    const parte = meta?.participants?.find(x => participantMatches(x, jid))
    const nomeParte = nomeValido(parte?.notify) || nomeValido(parte?.name)
    if (nomeParte) return nomeParte
  } catch {}
  try { const nome = nomeValido(await conn.getName?.(jid)); if (nome) return nome } catch {}
  return 'Membro ChatBridge'
}
async function cardFamiglia(conn, m, d) {
  const sharp = (await import('sharp')).default
  const partner = partnerDi(d, m.sender)
  const figliTutti = d.figli[chiaveDi(d.figli, m.sender)] || []
  const figli = figliTutti.slice(0, 5)
  const nomi = [await nomeVero(conn, m, m.sender), partner ? await nomeVero(conn, m, partner) : null]
  let sfondo = null
  for (const jid of [m.chat, m.sender, partner].filter(Boolean)) {
    sfondo = await avatar(conn, jid)
    if (sfondo) break
  }
  const base = sfondo
    ? await sharp(sfondo).resize(1000, 600, { fit: 'cover' }).blur(28).modulate({ brightness: 0.42, saturation: 1.25 }).png().toBuffer()
    : await sharp(Buffer.from('<svg width="1000" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#062a33"/><stop offset=".55" stop-color="#123a5e"/><stop offset="1" stop-color="#3b1454"/></linearGradient></defs><rect width="1000" height="600" fill="url(#g)"/></svg>')).png().toBuffer()
  const posizioni = partner ? [[330, 255], [670, 255]] : [[500, 255]]
  const jids = partner ? [m.sender, partner] : [m.sender]
  const cerchi = []
  for (let i = 0; i < jids.length; i++) {
    const img = await avatar(conn, jids[i])
    const [cx, cy] = posizioni[i]
    if (img) {
      const tonda = await sharp(img).resize(210, 210, { fit: 'cover' }).composite([{ input: Buffer.from('<svg width="210" height="210"><circle cx="105" cy="105" r="105" fill="white"/></svg>'), blend: 'dest-in' }]).png().toBuffer()
      cerchi.push({ input: tonda, left: cx - 105, top: cy - 105 })
    } else {
      const iniziale = esc(String(nomi[i] || 'C').trim().charAt(0).toUpperCase())
      const segna = await sharp(Buffer.from(`<svg width="210" height="210"><circle cx="105" cy="105" r="105" fill="#0e5a66"/><text x="105" y="132" text-anchor="middle" font-size="92" fill="white" font-family="Plus Jakarta Sans" font-weight="bold">${iniziale}</text></svg>`)).png().toBuffer()
      cerchi.push({ input: segna, left: cx - 105, top: cy - 105 })
    }
  }
  const onde = [0, 1, 2].map(i => `<path d="M -20 ${470 + i * 34} C 180 ${430 + i * 34}, 320 ${510 + i * 34}, 520 ${470 + i * 34} S 860 ${430 + i * 34}, 1020 ${470 + i * 34}" fill="none" stroke="#7fe7ff" stroke-width="3" opacity="${0.5 - i * 0.13}"/>`).join('')
  const pillole = figli.map((f, i) => {
    const x = 500 + (i - (figli.length - 1) / 2) * 150
    return `<rect x="${x - 68}" y="430" width="136" height="42" rx="21" fill="#ffffff" opacity="0.16"/><text x="${x}" y="458" text-anchor="middle" font-size="21" fill="white" font-family="Plus Jakarta Sans">${esc(taglia(f, 10))}</text>`
  }).join('')
  const anelli = posizioni.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="112" fill="none" stroke="#ffd166" stroke-width="5" opacity="0.95"/><circle cx="${cx}" cy="${cy}" r="121" fill="none" stroke="#7fe7ff" stroke-width="2" opacity="0.55"/>`).join('')
  const cuore = partner ? '<path d="M500 300 C470 260 410 285 430 330 C445 365 500 395 500 395 C500 395 555 365 570 330 C590 285 530 260 500 300Z" fill="#ff5d8f" stroke="#ffd166" stroke-width="4"/>' : '<circle cx="500" cy="405" r="24" fill="none" stroke="#ffd166" stroke-width="6"/><path d="M500 372 L500 348 M478 360 L522 360" stroke="#ffd166" stroke-width="6" stroke-linecap="round"/>'
  const testiNomi = posizioni.map(([cx], i) => `<text x="${cx}" y="398" text-anchor="middle" font-size="31" fill="white" font-family="Plus Jakarta Sans" font-weight="bold">${esc(taglia(nomi[i], 16))}</text>`).join('')
  const svg = `<svg width="1000" height="600"><rect width="1000" height="600" fill="#03131c" opacity="0.28"/>${onde}<text x="500" y="82" text-anchor="middle" font-size="54" fill="white" font-family="Plus Jakarta Sans" font-weight="bold">Famiglia ChatBridge</text><text x="500" y="122" text-anchor="middle" font-size="24" fill="#c9f4ff" font-family="Plus Jakarta Sans">${partner ? 'coppia unita' : 'in cerca di amore'} - figli ${figliTutti.length}</text>${anelli}${cuore}${testiNomi}${pillole}<text x="36" y="566" font-size="20" fill="#bff3ff" font-family="Plus Jakarta Sans">ChatBridge</text><text x="964" y="566" text-anchor="end" font-size="20" fill="#bff3ff" font-family="Plus Jakarta Sans">chatbridge.it</text></svg>`
  return sharp(base).composite([...cerchi, { input: Buffer.from(svg), left: 0, top: 0 }]).png().toBuffer()
}
async function famiglia(m, extra) {
  const cmd = String(extra.command || '').toLowerCase()
  const d = carica()
  const io = canon(m.senderPn || m.sender)
  if (cmd === 'sposa') {
    const t = target(m)
    if (!t || sameUser(t, io)) return m.reply('➤ tagga chi vuoi sposare')
    if (sameUser(t, extra.conn.user?.jid || extra.conn.user?.id)) return m.reply('➤ non puoi sposare il bot')
    if (partnerDi(d, io)) return m.reply('➤ sei già sposato')
    if (partnerDi(d, t)) return m.reply('➤ è già sposato')
    d.proposte[chiaveDi(d.proposte, t)] = io
    salva(d)
    return extra.conn.sendMessage(m.chat, await conStileChatBridge(extra.conn, { text: box('💍', 'Proposta', [`${menzioneNativa(io).token} chiede la mano di ${menzioneNativa(t).token}`, '.accetta oppure .rifiuta']), mentions: [menzioneNativa(io).jid, menzioneNativa(t).jid] }), { quoted: m })
  }
  if (cmd === 'accetta') {
    const chiaveProposta = chiaveDi(d.proposte, io)
    const da = d.proposte[chiaveProposta] ? canon(d.proposte[chiaveProposta]) : null
    if (!da) return m.reply('➤ nessuna proposta')
    if (partnerDi(d, io) || partnerDi(d, da)) {
      delete d.proposte[chiaveProposta]
      salva(d)
      return m.reply('➤ uno dei due è già sposato, proposta annullata')
    }
    d.coppie[io] = da
    d.coppie[da] = io
    delete d.proposte[chiaveProposta]
    salva(d)
    return extra.conn.sendMessage(m.chat, await conStileChatBridge(extra.conn, { text: box('💍', 'Sposati', [`${menzioneNativa(io).token} e ${menzioneNativa(da).token}`]), mentions: [menzioneNativa(io).jid, menzioneNativa(da).jid] }), { quoted: m })
  }
  if (cmd === 'rifiuta') {
    const chiaveProposta = chiaveDi(d.proposte, io)
    if (!d.proposte[chiaveProposta]) return m.reply('➤ nessuna proposta da rifiutare')
    delete d.proposte[chiaveProposta]
    salva(d)
    return m.reply('➤ proposta rifiutata')
  }
  if (cmd === 'divorzio') {
    const partner = partnerDi(d, io)
    if (!partner) return m.reply('➤ non sei sposato')
    delete d.coppie[chiaveDi(d.coppie, io)]
    delete d.coppie[chiaveDi(d.coppie, partner)]
    salva(d)
    return m.reply('➤ divorzio registrato')
  }
  if (cmd === 'figlio') {
    const partner = partnerDi(d, io)
    if (!partner) return m.reply('➤ serve essere sposati')
    const attuali = d.figli[chiaveDi(d.figli, io)] || d.figli[chiaveDi(d.figli, partner)] || []
    if (attuali.length >= 10) return m.reply('➤ massimo 10 figli per coppia')
    const nome = taglia(String(extra.text || '').replace(/\s+/g, ' ').trim(), 24) || 'Bimbo'
    d.figli[io] = [...attuali, nome]
    d.figli[partner] = d.figli[io]
    salva(d)
    return m.reply(`➤ è nato ${nome}`)
  }
  if (cmd === 'miacoppia') {
    const partner = partnerDi(d, io)
    if (!partner) return m.reply('➤ nessuna coppia, usa .sposa @utente')
    return extra.conn.sendMessage(m.chat, await conStileChatBridge(extra.conn, { text: `➤ la tua coppia è ${menzioneNativa(partner).token}`, mentions: [menzioneNativa(partner).jid] }), { quoted: m })
  }
  try {
    const img = await cardFamiglia(extra.conn, m, d)
    const partner = partnerDi(d, io)
    const caption = box('💍', 'Famiglia', [partner ? `${menzioneNativa(io).token} e ${menzioneNativa(partner).token}` : menzioneNativa(io).token])
    const payload = await conStileChatBridge(extra.conn, { image: img, caption, mentions: [io, partner].filter(Boolean).map(jid => menzioneNativa(jid).jid) })
    return extra.conn.sendMessage(m.chat, payload, { quoted: m })
  } catch {
    return m.reply('➤ card famiglia non riuscita')
  }
}
export default definePlugin(famiglia, {
  name: 'fun-famiglia',
  command: ['sposa', 'accetta', 'rifiuta', 'divorzio', 'figlio', 'famiglia', 'miacoppia'],
  category: 'fun',
  target: 'all',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Sistema famiglia ChatBridge con card',
  icon: '💍',
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
})
