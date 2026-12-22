import { bold } from '../../lib/bold.js'
import { box, footerChatBridge, conStileChatBridge } from '../../lib/stile-chatbridge.js'
import { menzioneNativa } from '../../lib/jid-tools.js'
import { creditCoins, ensureBridgeProfile, formatCoins, withEconomyLock } from '../../lib/uc-engine.js'

const partite = new Map()
const CANZONI = [['Blinding Lights', 'The Weeknd', 'synth anni 80, luce accecante'], ['Shape of You', 'Ed Sheeran', 'il corpo ha la forma perfetta'], ['Bohemian Rhapsody', 'Queen', 'mamma ho appena ucciso un uomo'], ['Imagine', 'John Lennon', 'immagina tutte le persone'], ['Hallelujah', 'Leonard Cohen', 'accordo segreto, re Davide'], ['Viva la Vida', 'Coldplay', 'una volta governavo il mondo'], ['Someone Like You', 'Adele', 'qualcuno come te'], ['Rolling in the Deep', 'Adele', 'fuoco nel cuore'], ['Perfect', 'Ed Sheeran', 'ballo al buio con te'], ['Believer', 'Imagine Dragons', 'dolore che ti rende credente'], ['Levitating', 'Dua Lipa', 'vuoi volare via con me'], ['As It Was', 'Harry Styles', 'non e piu come prima']]
const BANDIERE = [['Italia', 'it'], ['Francia', 'fr'], ['Germania', 'de'], ['Spagna', 'es'], ['Brasile', 'br'], ['Giappone', 'jp'], ['Canada', 'ca'], ['Australia', 'au'], ['Argentina', 'ar'], ['Messico', 'mx'], ['Corea del Sud', 'kr'], ['Sudafrica', 'za'], ['Svezia', 'se'], ['Grecia', 'gr'], ['Turchia', 'tr'], ['India', 'in']]
const FILM = [['Titanic', '🚢🧊💔 nave e iceberg'], ['Matrix', '💊🔴🔵 pillola rossa o blu'], ['Joker', '🤡🃏 clown di Gotham'], ['Avatar', '🔵🌿 Pandora'], ['Shrek', '🟢🧅 orco e Ciuchino'], ['Frozen', '❄️👸 Olaf e ghiaccio'], ['Harry Potter', '⚡🧙 Hogwarts'], ['Spider-Man', '🕷️🕸️ New York'], ['Il Re Leone', '🦁👑 Simba'], ['Toy Story', '🤠🚀 Woody e Buzz'], ['Jurassic Park', '🦖🌴 dinosauri clonati'], ['Barbie', '🎀💗 bambola rosa']]
const LOGHI = [['Nike', 'nike.com', 'baffo sportivo'], ['Apple', 'apple.com', 'mela morsicata'], ['Spotify', 'spotify.com', 'cerchio verde musica'], ['Netflix', 'netflix.com', 'N rossa streaming'], ['Ferrari', 'ferrari.com', 'cavallino rampante'], ['Adidas', 'adidas.com', 'tre strisce'], ['YouTube', 'youtube.com', 'play rosso'], ['Instagram', 'instagram.com', 'gradiente rosa'], ['WhatsApp', 'whatsapp.com', 'fumetto verde'], ['McDonald', 'mcdonalds.com', 'M gialla'], ['Amazon', 'amazon.com', 'freccia dalla A alla Z'], ['Tesla', 'tesla.com', 'T elettrica']]
const CAPITALI = [['Francia', 'Parigi'], ['Giappone', 'Tokyo'], ['Australia', 'Canberra'], ['Canada', 'Ottawa'], ['Brasile', 'Brasilia'], ['Egitto', 'Il Cairo'], ['Spagna', 'Madrid'], ['Germania', 'Berlino'], ['Argentina', 'Buenos Aires'], ['Corea del Sud', 'Seul'], ['Turchia', 'Ankara'], ['India', 'Nuova Delhi']]
const ANIMALI = [['Elefante', '🐘 proboscide e zanne'], ['Pinguino', '🐧 non vola, nuota in Antartide'], ['Giraffa', '🦒 collo lunghissimo'], ['Panda', '🐼 mangia bambu'], ['Leone', '🦁 re della savana'], ['Delfino', '🐬 intelligente, salta in mare'], ['Gufo', '🦉 occhi grandi, notte'], ['Canguro', '🦘 marsupio australiano'], ['Polpo', '🐙 otto tentacoli'], ['Tigre', '🐅 strisce arancioni'], ['Zebra', '🦓 strisce bianche e nere'], ['Koala', '🐨 eucalipto australiano']]
const PERSONAGGI = [['Spider-Man', '🕷️ Peter Parker, New York'], ['Batman', '🦇 Bruce Wayne, Gotham'], ['Goku', '🐉 Saiyan, Dragon Ball'], ['Naruto', '🍥 ninja di Konoha'], ['Mario', '🍄 idraulico Nintendo'], ['Pikachu', '⚡ topo elettrico Pokemon'], ['Elsa', '❄️ regina di ghiaccio'], ['Sherlock Holmes', '🔎 detective di Baker Street'], ['Harry Potter', '⚡ cicatrice a saetta'], ['Wonder Woman', '🛡️ amazzone Diana'], ['Iron Man', '🤖 Tony Stark'], ['Luffy', '🏴‍☠️ cappello di paglia']]

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').trim()
const casuale = a => a[Math.floor(Math.random() * a.length)]
const mescola = a => [...a].sort(() => Math.random() - 0.5)
const tag = jid => menzioneNativa(jid).token

async function invia(m, conn, payload) {
  const mentions = payload.mentions?.length ? [...new Set(payload.mentions.filter(Boolean).map(jid => menzioneNativa(jid).jid))] : payload.mentions
  return conn.sendMessage(m.chat, await conStileChatBridge(conn, { ...payload, ...(mentions ? { mentions } : {}) }), { quoted: m })
}

function opzioniDa(dati, risposta, indice = 0) {
  const altre = mescola(dati.map(d => d[indice]).filter(v => norm(v) !== norm(risposta))).slice(0, 3)
  return mescola([risposta, ...altre])
}

async function vinci(m, conn, partita) {
  if (partita.chiusa) return true
  partita.chiusa = true
  partite.delete(m.chat)
  if (partita.timeout) clearTimeout(partita.timeout)
  const sender = m.senderPn || m.sender
  let saldo = ''
  try {
    await withEconomyLock(() => {
      ensureBridgeProfile(sender)
      creditCoins(sender, partita.premio, `Vittoria ${partita.tipo}`)
    })
    saldo = ` · +${formatCoins(partita.premio)}`
  } catch {}
  const chatDb = global.db?.data?.chats?.[m.chat]
  if (chatDb) {
    if (!chatDb.puntiGiochi || typeof chatDb.puntiGiochi !== 'object') chatDb.puntiGiochi = {}
    chatDb.puntiGiochi[sender] = (Number(chatDb.puntiGiochi[sender]) || 0) + 50
    global.markDbDirty?.()
  }
  await invia(m, conn, {
    text: box('🎉', 'Corretto', [`${tag(sender)} ha indovinato`, `Risposta: *${partita.rispostaOriginale}*`, `+50 punti giochi${saldo}`]),
    mentions: [sender],
    footer: footerChatBridge(),
    bottoniVeri: true,
    buttons: [{ buttonId: `.${partita.comando}`, buttonText: { displayText: bold('Gioca ancora') }, type: 1 }, { buttonId: '.topgiochi', buttonText: { displayText: bold('Top giochi') }, type: 1 }],
    headerType: 1
  })
  return true
}

async function rispondi(m, conn, scelta) {
  const partita = partite.get(m.chat)
  if (!partita || partita.chiusa) return invia(m, conn, { text: box('🎮', 'Nessuna partita', ['Avvia .indovinacanzone .bandiera .capitale']) })
  const chiave = m.senderPn || m.sender
  if ((partita.tentativi[chiave] || 0) >= 2) return invia(m, conn, { text: box('🚫', 'Tentativi finiti', ['Aspetta la prossima partita']) })
  if (norm(scelta) === partita.risposta) return vinci(m, conn, partita)
  partita.tentativi[chiave] = (partita.tentativi[chiave] || 0) + 1
  return invia(m, conn, { text: box('❌', 'Sbagliato', [`Tentativi rimasti: ${2 - partita.tentativi[chiave]}`]) })
}

async function avvia(m, conn, tipo, comando, titolo, indizio, risposta, opzioni, immagine = null, audio = null) {
  const vecchia = partite.get(m.chat)
  if (vecchia?.timeout) clearTimeout(vecchia.timeout)
  const partita = { tipo, comando, risposta: norm(risposta), rispostaOriginale: risposta, opzioni, tentativi: {}, premio: 300, chiusa: false }
  partita.timeout = setTimeout(() => {
    if (partite.get(m.chat) === partita && !partita.chiusa) {
      partite.delete(m.chat)
      invia(m, conn, { text: box('⏰', 'Tempo scaduto', [`Era: *${risposta}*`]) }).catch(() => {})
    }
  }, 60000)
  partita.timeout.unref?.()
  partite.set(m.chat, partita)
  const payload = {
    text: box('🎮', titolo, [indizio, 'Tocca una risposta o scrivila in chat', 'Max 2 tentativi a testa · 60 secondi']),
    footer: footerChatBridge(),
    bottoniVeri: true,
    buttons: opzioni.map((o, i) => ({ buttonId: `.rispondigioco ${i}`, buttonText: { displayText: bold(o) }, type: 1 })),
    headerType: immagine ? 4 : 1
  }
  if (audio) await conn.sendMessage(m.chat, await conStileChatBridge(conn, { audio: { url: audio }, mimetype: 'audio/mpeg', ptt: true }), { quoted: m }).catch(() => {})
  if (immagine) {
    try {
      const res = await fetch(immagine, { signal: AbortSignal.timeout(8000) })
      if (res.ok) payload.image = Buffer.from(await res.arrayBuffer())
    } catch {}
  }
  return invia(m, conn, payload)
}

async function audioCanzone(titolo, artista) {
  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(`${titolo} ${artista}`)}&entity=song&limit=1`, { signal: AbortSignal.timeout(6000) })
    const dati = await res.json()
    return dati?.results?.[0]?.previewUrl || null
  } catch {
    return null
  }
}

const handler = async (m, { conn, command, text }) => {
  const cmd = String(command || '').toLowerCase()
  if (cmd === 'rispondigioco') {
    const partita = partite.get(m.chat)
    const indice = parseInt(String(text || '').trim(), 10)
    if (!partita || !partita.opzioni[indice]) return invia(m, conn, { text: box('🎮', 'Nessuna partita', ['Avvia un gioco prima']) })
    return rispondi(m, conn, partita.opzioni[indice])
  }
  if (cmd === 'indovinacanzone') {
    const [titolo, artista, indizio] = casuale(CANZONI)
    const audio = await audioCanzone(titolo, artista)
    return avvia(m, conn, 'canzone', cmd, 'Indovina la canzone', audio ? `🎧 Ascolta l anteprima · artista: ${artista}` : `🎵 ${indizio} · artista: ${artista}`, titolo, opzioniDa(CANZONI, titolo), null, audio)
  }
  if (cmd === 'bandiera') {
    const [paese, codice] = casuale(BANDIERE)
    return avvia(m, conn, 'bandiera', cmd, 'Indovina la bandiera', '🏳️ Di che paese e questa bandiera?', paese, opzioniDa(BANDIERE, paese), `https://flagcdn.com/w640/${codice}.png`)
  }
  if (cmd === 'indovinafilm') {
    const [titolo, indizio] = casuale(FILM)
    return avvia(m, conn, 'film', cmd, 'Indovina il film', indizio, titolo, opzioniDa(FILM, titolo))
  }
  if (cmd === 'logo') {
    const [nome, dominio, indizio] = casuale(LOGHI)
    return avvia(m, conn, 'logo', cmd, 'Indovina il logo', `🏷️ ${indizio}`, nome, opzioniDa(LOGHI, nome), `https://logo.clearbit.com/${dominio}?size=512`)
  }
  if (cmd === 'capitale') {
    const [paese, capitale] = casuale(CAPITALI)
    return avvia(m, conn, 'capitale', cmd, 'Indovina la capitale', `🌍 Capitale di: ${paese}`, capitale, opzioniDa(CAPITALI, capitale, 1))
  }
  if (cmd === 'animale') {
    const [nome, indizio] = casuale(ANIMALI)
    return avvia(m, conn, 'animale', cmd, 'Indovina l animale', indizio, nome, opzioniDa(ANIMALI, nome))
  }
  if (cmd === 'personaggio') {
    const [nome, indizio] = casuale(PERSONAGGI)
    return avvia(m, conn, 'personaggio', cmd, 'Indovina il personaggio', indizio, nome, opzioniDa(PERSONAGGI, nome))
  }
}

handler.before = async (m, { conn }) => {
  if (!m.isGroup || m.fromMe || !m.text) return false
  const partita = partite.get(m.chat)
  if (!partita || partita.chiusa) return false
  if (/^[.#/!]/.test(String(m.text).trim())) return false
  const testo = norm(m.text)
  if (!partita.opzioni.some(o => norm(o) === testo)) return false
  await rispondi(m, conn, m.text)
  return true
}

handler.command = ['indovinacanzone', 'bandiera', 'indovinafilm', 'logo', 'capitale', 'animale', 'personaggio', 'rispondigioco']
handler.help = ['indovinacanzone', 'bandiera', 'indovinafilm', 'logo', 'capitale', 'animale', 'personaggio']
handler.tags = ['fun']

export default handler
