import sharp from 'sharp'

const FONT = 'Plus Jakarta Sans'
const BG = '#f7f8fa'
const CARD = '#ffffff'
const INK = '#111318'
const MUTED = '#6b7280'
const FAINT = '#9aa3b2'
const LINE = '#e5e8ee'
const BLUE = '#2563eb'
const BLUE_SOFT = '#eaf1ff'
const BLUE_LINE = '#cbdcff'
const GRAY_SOFT = '#f2f4f7'
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const nomePulito = s => {
  const nome = String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^@+/, '')
  return !nome || /^[+\d][\d\s().-]*$/.test(nome) ? 'Membro ChatBridge' : nome
}
const iniziale = s => ([...nomePulito(s)].find(c => /[\p{L}\p{N}]/u.test(c)) || 'C').toUpperCase()
const trunc = (s, n) => {
  const chars = [...String(s ?? '')]
  return chars.length > n ? `${chars.slice(0, n - 1).join('')}…` : chars.join('')
}
const num = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const titoloPulito = s => {
  const t = String(s || '').trim().toLowerCase()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'ChatBridge'
}

async function fetchBuf(url, ms = 3500) {
  if (!url) return null
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.length > 8 * 1024 * 1024 ? null : buf
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

export async function avatarUrl(conn, jid) {
  if (!conn?.profilePictureUrl || !jid) return null
  for (const tipo of ['image', 'preview']) {
    try {
      const url = await Promise.race([
        conn.profilePictureUrl(jid, tipo),
        new Promise(resolve => setTimeout(() => resolve(null), 1800))
      ])
      if (url) return url
    } catch {}
  }
  return null
}

async function fotoProfilo(conn, jid) {
  return fetchBuf(await avatarUrl(conn, jid), 3000)
}

async function circleAvatar(buf, size, initials, variante = 0) {
  if (buf) {
    try {
      const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`)
      return await sharp(buf).rotate().resize(size, size, { fit: 'cover', position: 'centre' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
    } catch {}
  }
  const sfondi = ['#dbeafe', '#e5e7eb', '#e0e7ff', '#f3f4f6', '#dbeafe']
  const sfondo = sfondi[Math.abs(variante) % sfondi.length]
  const svg = `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${sfondo}"/><text x="50%" y="60%" font-family="${FONT}" font-size="${Math.round(size * 0.4)}" font-weight="800" fill="${BLUE}" text-anchor="middle">${esc(initials || 'C')}</text></svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

function defs() {
  return `<defs><filter id="soft" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#111827" flood-opacity="0.07"/></filter><filter id="softSmall" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="5" stdDeviation="8" flood-color="#111827" flood-opacity="0.055"/></filter></defs>`
}

function fondo(w, h) {
  return `${defs()}<rect width="${w}" height="${h}" fill="${BG}"/><circle cx="${w - 120}" cy="74" r="210" fill="${BLUE_SOFT}" opacity="0.55"/><circle cx="70" cy="${h - 40}" r="180" fill="#eef2f7" opacity="0.8"/>`
}

function marchio(x, y, testo) {
  return `<circle cx="${x + 9}" cy="${y - 8}" r="9" fill="${BLUE}"/><text x="${x + 34}" y="${y}" font-family="${FONT}" font-size="20" font-weight="800" letter-spacing="4" fill="${MUTED}">${esc(testo)}</text>`
}

function piede(w, h) {
  return `<line x1="64" y1="${h - 82}" x2="${w - 64}" y2="${h - 82}" stroke="${LINE}" stroke-width="2"/><circle cx="74" cy="${h - 48}" r="7" fill="${BLUE}"/><text x="94" y="${h - 40}" font-family="${FONT}" font-size="24" font-weight="800" fill="${INK}">ChatBridge</text><text x="${w - 64}" y="${h - 40}" font-family="${FONT}" font-size="23" font-weight="700" fill="${FAINT}" text-anchor="end">chatbridge.it</text>`
}

function barra(x, y, w, quota) {
  const piena = Math.max(7, Math.round(w * Math.min(1, Math.max(0, quota))))
  return `<rect x="${x}" y="${y}" width="${w}" height="7" rx="3.5" fill="#e8ecf3"/><rect x="${x}" y="${y}" width="${piena}" height="7" rx="3.5" fill="${BLUE}"/>`
}

export async function cardClassifica({ conn, titolo, sottotitolo, righe = [] }) {
  const W = 1200
  const visibili = righe.slice(0, 10)
  const H = visibili.length ? 238 + visibili.length * 104 + (visibili.length - 1) * 14 + 118 : 780
  const foto = await Promise.all(visibili.map(r => fotoProfilo(conn, r.jid)))
  const avatar = await Promise.all(visibili.map((r, i) => circleAvatar(foto[i], 76, iniziale(r.nome), i)))
  const max = Math.max(...visibili.map(r => Number(r.count) || 0), 1)
  let svg = fondo(W, H)
  const composites = []
  svg += marchio(64, 78, 'CHATBRIDGE · MESSAGGI')
  svg += `<rect x="${W - 216}" y="42" width="152" height="54" rx="27" fill="${CARD}" filter="url(#softSmall)"/><text x="${W - 140}" y="78" font-family="${FONT}" font-size="24" font-weight="800" letter-spacing="2" fill="${INK}" text-anchor="middle">TOP 10</text>`
  svg += `<text x="62" y="166" font-family="${FONT}" font-size="72" font-weight="800" letter-spacing="-2" fill="${INK}">${esc(trunc(titoloPulito(titolo), 25))}</text>`
  svg += `<text x="66" y="212" font-family="${FONT}" font-size="27" font-weight="600" fill="${MUTED}">${esc(trunc(sottotitolo, 58))}</text>`
  if (!visibili.length) {
    svg += `<rect x="64" y="268" width="${W - 128}" height="320" rx="36" fill="${CARD}" filter="url(#soft)"/>`
    svg += `<circle cx="${W / 2}" cy="398" r="58" fill="${BLUE_SOFT}"/><text x="${W / 2}" y="418" font-family="${FONT}" font-size="52" font-weight="800" fill="${BLUE}" text-anchor="middle">0</text>`
    svg += `<text x="${W / 2}" y="510" font-family="${FONT}" font-size="40" font-weight="800" fill="${INK}" text-anchor="middle">Ancora nessun messaggio</text><text x="${W / 2}" y="556" font-family="${FONT}" font-size="25" font-weight="600" fill="${MUTED}" text-anchor="middle">La classifica si accende con il primo messaggio del gruppo.</text>`
  } else {
    visibili.forEach((r, i) => {
      const y = 238 + i * 118
      const count = Number(r.count) || 0
      const primo = i === 0
      svg += `<rect x="64" y="${y}" width="${W - 128}" height="104" rx="30" fill="${primo ? BLUE_SOFT : CARD}" stroke="${primo ? BLUE_LINE : LINE}" stroke-width="2" filter="url(#softSmall)"/>`
      svg += `<circle cx="126" cy="${y + 52}" r="27" fill="${primo ? BLUE : GRAY_SOFT}"/><text x="126" y="${y + 61}" font-family="${FONT}" font-size="25" font-weight="800" fill="${primo ? CARD : MUTED}" text-anchor="middle">${i + 1}</text>`
      composites.push({ input: avatar[i], left: 176, top: y + 14 })
      svg += `<circle cx="214" cy="${y + 52}" r="40" fill="none" stroke="${primo ? BLUE_LINE : LINE}" stroke-width="2"/>`
      svg += `<text x="286" y="${y + 49}" font-family="${FONT}" font-size="34" font-weight="800" letter-spacing="-0.5" fill="${INK}">${esc(trunc(nomePulito(r.nome), 28))}</text>`
      svg += `<text x="288" y="${y + 82}" font-family="${FONT}" font-size="21" font-weight="700" fill="${FAINT}">${primo ? 'Primo posto' : `Posizione ${i + 1}`}</text>`
      svg += barra(560, y + 68, 330, count / max)
      svg += `<text x="${W - 104}" y="${y + 55}" font-family="${FONT}" font-size="42" font-weight="800" letter-spacing="-1" fill="${INK}" text-anchor="end">${esc(num(count))}</text>`
      svg += `<text x="${W - 104}" y="${y + 84}" font-family="${FONT}" font-size="18" font-weight="800" letter-spacing="3" fill="${FAINT}" text-anchor="end">MESSAGGI</text>`
    })
  }
  svg += piede(W, H)
  return sharp(Buffer.from(`<svg width="${W}" height="${H}">${svg}</svg>`)).composite(composites).png().toBuffer()
}

export async function cardPersona({ conn, jid, nome, titolo, sottotitolo, stats = [], streak }) {
  const W = 1200
  const H = 800
  const foto = await fotoProfilo(conn, jid)
  const avatar = await circleAvatar(foto, 252, iniziale(nome), 0)
  const celle = stats.slice(0, 4)
  let svg = fondo(W, H)
  svg += `<rect x="56" y="56" width="372" height="${H - 168}" rx="40" fill="${CARD}" stroke="${LINE}" stroke-width="2" filter="url(#soft)"/>`
  svg += `<rect x="56" y="56" width="372" height="300" rx="40" fill="${BLUE_SOFT}"/><rect x="56" y="316" width="372" height="40" fill="${BLUE_SOFT}"/>`
  svg += `<circle cx="242" cy="232" r="140" fill="${CARD}"/><circle cx="242" cy="232" r="140" fill="none" stroke="${BLUE_LINE}" stroke-width="2"/>`
  svg += `<text x="242" y="470" font-family="${FONT}" font-size="43" font-weight="800" letter-spacing="-1" fill="${INK}" text-anchor="middle">${esc(trunc(nomePulito(nome), 20))}</text>`
  svg += `<text x="242" y="506" font-family="${FONT}" font-size="19" font-weight="800" letter-spacing="4" fill="${FAINT}" text-anchor="middle">PROFILO CHATBRIDGE</text>`
  if (streak !== undefined && streak !== null) {
    svg += `<rect x="112" y="540" width="260" height="58" rx="29" fill="${BLUE}"/><text x="242" y="578" font-family="${FONT}" font-size="25" font-weight="800" fill="${CARD}" text-anchor="middle">${esc(num(streak))} giorni di serie</text>`
  } else {
    svg += `<rect x="112" y="540" width="260" height="58" rx="29" fill="${GRAY_SOFT}"/><text x="242" y="578" font-family="${FONT}" font-size="24" font-weight="800" fill="${INK}" text-anchor="middle">ChatBridge attivo</text>`
  }
  svg += marchio(492, 96, 'CHATBRIDGE · STATISTICHE')
  svg += `<text x="490" y="184" font-family="${FONT}" font-size="76" font-weight="800" letter-spacing="-2" fill="${INK}">${esc(trunc(titoloPulito(titolo), 16))}</text>`
  svg += `<text x="494" y="232" font-family="${FONT}" font-size="27" font-weight="600" fill="${MUTED}">${esc(trunc(sottotitolo, 40))}</text>`
  svg += `<rect x="494" y="260" width="104" height="7" rx="3.5" fill="${BLUE}"/>`
  celle.forEach((s, i) => {
    const col = i % 2
    const row = Math.floor(i / 2)
    const x = 492 + col * 330
    const y = 304 + row * 174
    const w = 306
    const h = 150
    svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="30" fill="${GRAY_SOFT}"/>`
    svg += `<circle cx="${x + 36}" cy="${y + 42}" r="8" fill="${BLUE}"/><text x="${x + 58}" y="${y + 50}" font-family="${FONT}" font-size="19" font-weight="800" letter-spacing="3" fill="${MUTED}">${esc(trunc(String(s.label || '').toUpperCase(), 20))}</text>`
    svg += `<text x="${x + 34}" y="${y + 118}" font-family="${FONT}" font-size="47" font-weight="800" letter-spacing="-1" fill="${INK}">${esc(trunc(s.value, 16))}</text>`
  })
  if (!celle.length) svg += `<text x="494" y="390" font-family="${FONT}" font-size="36" font-weight="800" fill="${INK}">Nessun dato disponibile</text>`
  svg += piede(W, H)
  return sharp(Buffer.from(`<svg width="${W}" height="${H}">${svg}</svg>`)).composite([{ input: avatar, left: 116, top: 106 }]).png().toBuffer()
}

async function fotoPannello(conn, jid, w, h, nome) {
  const buf = await fotoProfilo(conn, jid)
  const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="44" fill="#fff"/></svg>`)
  if (buf) {
    try {
      return await sharp(buf).rotate().resize(w, h, { fit: 'cover', position: 'centre' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
    } catch {}
  }
  const svg = `<svg width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dbeafe"/><stop offset="1" stop-color="#eff6ff"/></linearGradient></defs><rect width="${w}" height="${h}" rx="44" fill="url(#g)"/><circle cx="${w / 2}" cy="${h / 2 - 40}" r="110" fill="#ffffff" opacity="0.75"/><text x="50%" y="${h / 2 + 12}" font-family="${FONT}" font-size="120" font-weight="800" fill="${BLUE}" text-anchor="middle">${esc(iniziale(nome))}</text></svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

export async function cardWallet({ conn, jid, nome, portafoglio = 0, banca = 0, totale = 0, livello = 1, xp = 0 }) {
  const W = 1200
  const H = 800
  const foto = await fotoPannello(conn, jid, 430, H - 112, nome)
  const quotaXp = Math.min(1, Math.max(0.04, (Number(xp) || 0) / Math.max(500, (Number(livello) || 1) * 500)))
  let svg = fondo(W, H)
  let sopra = ''
  sopra += `<defs><linearGradient id="velo" x1="0" y1="0" x2="0" y2="1"><stop offset="0.55" stop-color="#0b1220" stop-opacity="0"/><stop offset="1" stop-color="#0b1220" stop-opacity="0.72"/></linearGradient></defs>`
  sopra += `<rect x="56" y="56" width="430" height="${H - 112}" rx="44" fill="url(#velo)"/>`
  sopra += `<rect x="92" y="92" width="196" height="52" rx="26" fill="#ffffff" opacity="0.92"/><circle cx="124" cy="118" r="8" fill="${BLUE}"/><text x="146" y="127" font-family="${FONT}" font-size="21" font-weight="800" letter-spacing="3" fill="${INK}">WALLET</text>`
  sopra += `<text x="94" y="${H - 150}" font-family="${FONT}" font-size="54" font-weight="800" letter-spacing="-1" fill="#ffffff">${esc(trunc(nomePulito(nome), 16))}</text>`
  sopra += `<text x="96" y="${H - 104}" font-family="${FONT}" font-size="22" font-weight="700" letter-spacing="3" fill="#dbeafe">BRIDGELIFE · CHATBRIDGE</text>`
  svg += marchio(560, 116, 'CHATBRIDGE · PORTAFOGLIO')
  svg += `<text x="558" y="196" font-family="${FONT}" font-size="24" font-weight="800" letter-spacing="4" fill="${FAINT}">PATRIMONIO TOTALE</text>`
  svg += `<text x="556" y="292" font-family="${FONT}" font-size="104" font-weight="800" letter-spacing="-3" fill="${INK}">${esc(num(totale))}<tspan font-size="44" fill="${BLUE}"> UC</tspan></text>`
  svg += `<rect x="560" y="326" width="118" height="8" rx="4" fill="${BLUE}"/>`
  const celle = [
    { label: 'PORTAFOGLIO', value: `${num(portafoglio)} UC`, x: 556 },
    { label: 'BANCA', value: `${num(banca)} UC`, x: 872 }
  ]
  celle.forEach(c => {
    svg += `<rect x="${c.x}" y="378" width="292" height="158" rx="34" fill="${CARD}" stroke="${LINE}" stroke-width="2" filter="url(#softSmall)"/>`
    svg += `<circle cx="${c.x + 38}" cy="424" r="8" fill="${BLUE}"/><text x="${c.x + 60}" y="433" font-family="${FONT}" font-size="19" font-weight="800" letter-spacing="3" fill="${MUTED}">${c.label}</text>`
    svg += `<text x="${c.x + 36}" y="506" font-family="${FONT}" font-size="46" font-weight="800" letter-spacing="-1" fill="${INK}">${esc(trunc(c.value, 15))}</text>`
  })
  svg += `<rect x="556" y="574" width="608" height="112" rx="34" fill="${BLUE_SOFT}"/>`
  svg += `<text x="594" y="622" font-family="${FONT}" font-size="30" font-weight="800" fill="${INK}">Livello ${esc(num(livello))}</text>`
  svg += `<text x="1126" y="622" font-family="${FONT}" font-size="26" font-weight="800" fill="${BLUE}" text-anchor="end">${esc(num(xp))} XP</text>`
  svg += barra(594, 646, 532, quotaXp)
  const velo = await sharp(Buffer.from(`<svg width="${W}" height="${H}">${sopra}</svg>`)).png().toBuffer()
  return sharp(Buffer.from(`<svg width="${W}" height="${H}">${svg}</svg>`)).composite([{ input: foto, left: 56, top: 56 }, { input: velo, left: 0, top: 0 }]).png().toBuffer()
}
