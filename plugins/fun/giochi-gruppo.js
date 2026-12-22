import { bold } from '../../lib/bold.js'
import { box, footerChatBridge, conStileChatBridge } from '../../lib/stile-chatbridge.js'
import { menzioneNativa } from '../../lib/jid-tools.js'
import { creditCoins, ensureBridgeProfile, formatCoins, withEconomyLock } from '../../lib/uc-engine.js'

const partite = new Map()
const attese = new Map()
const EMOJI = [['Cuore spezzato', '💔😢'], ['Festa di compleanno', '🎂🎉🥳'], ['Viaggio in aereo', '✈️🧳🌍'], ['Notte stellata', '🌙⭐✨'], ['Caffe del mattino', '☕🌅'], ['Partita di calcio', '⚽🏟️🥅'], ['Giorno di pioggia', '🌧️☂️'], ['Amore a prima vista', '😍💘'], ['Pizza margherita', '🍕🍅🧀'], ['Mare destate', '🏖️🌊☀️'], ['Studio matto', '📚🧠✏️'], ['Musica dal vivo', '🎤🎸🎶']]
const PAROLE = [['Cane', 'C _ _ E · animale che abbaia'], ['Luna', 'L _ _ A · brilla di notte'], ['Mare', 'M _ _ E · acqua salata'], ['Sole', 'S _ _ E · scalda la terra'], ['Libro', 'L _ _ _ O · si legge'], ['Fiore', 'F _ _ _ E · profuma in primavera'], ['Ponte', 'P _ _ _ E · collega due sponde'], ['Notte', 'N _ _ _ E · buio e stelle'], ['Cuore', 'C _ _ _ E · batte nel petto'], ['Vento', 'V _ _ _ O · soffia forte'], ['Stella', 'S _ _ _ _ A · brilla nel cielo'], ['Treno', 'T _ _ _ O · corre sui binari']]
const CITTA = [['Roma', '🏛️ Colosseo e Fori Imperiali'], ['Parigi', '🗼 Torre Eiffel'], ['Londra', '🎡 Big Ben e Tamigi'], ['New York', '🗽 Statua della Liberta'], ['Tokyo', '🗾 Shibuya e ciliegi'], ['Venezia', '🚣 gondole e canali'], ['Barcellona', '⛪ Sagrada Familia'], ['Dubai', '🏙️ Burj Khalifa'], ['Napoli', '🌋 Vesuvio e pizza'], ['Milano', '⛪ Duomo e moda'], ['Sydney', '🎭 Opera House a vela'], ['Rio de Janeiro', '✝️ Cristo Redentore']]
const CALCIATORI = [['Lionel Messi', '🇦🇷 numero 10, piede sinistro magico'], ['Cristiano Ronaldo', '🇵🇹 CR7, salto altissimo'], ['Kylian Mbappe', '🇫🇷 velocita devastante'], ['Erling Haaland', '🇳🇴 cyborg del gol'], ['Lamine Yamal', '🇪🇸 talento giovanissimo Barcellona'], ['Jude Bellingham', '🏴 centrocampista Real Madrid'], ['Vinicius Junior', '🇧🇷 dribbling brasiliano'], ['Harry Kane', '🏴 bomber inglese'], ['Mohamed Salah', '🇪🇬 re egiziano di Liverpool'], ['Lautaro Martinez', '🇦🇷 capitano Inter, Toro'], ['Rafael Leao', '🇵🇹 ala Milan velocissima'], ['Neymar', '🇧🇷 magia e dribbling']]
const VIDEOGIOCHI = [['Minecraft', '⛏️ cubi, creeper e crafting'], ['Fortnite', '🏝️ battle royale e costruzioni'], ['FIFA', '⚽ calcio virtuale Ultimate Team'], ['GTA', '🚗 Los Santos e rapine'], ['Mario Kart', '🏎️ gusci e banane'], ['Pokemon', '⚡ catturali tutti'], ['Call of Duty', '🎖️ sparatutto militare'], ['Among Us', '🚀 chi e limpostore'], ['Roblox', '🧱 mondi creati dai giocatori'], ['Zelda', '🗡️ Link e Hyrule'], ['Tetris', '🧩 blocchi che cadono'], ['Pac-Man', '🟡 mangia pallini e fantasmi']]
const PIATTI = [['Pizza', '🍕 forno a legna, mozzarella'], ['Sushi', '🍣 riso e pesce crudo giapponese'], ['Pasta alla carbonara', '🍝 guanciale, uovo, pecorino'], ['Hamburger', '🍔 pane, carne, cheddar'], ['Tiramisu', '🍰 caffe, mascarpone, cacao'], ['Lasagna', '🍝 strati, ragu, besciamella'], ['Gelato', '🍦 cono o coppetta'], ['Ramen', '🍜 brodo giapponese e noodles'], ['Paella', '🥘 riso spagnolo allo zafferano'], ['Croissant', '🥐 sfoglia francese a mezzaluna'], ['Kebab', '🌯 carne allo spiedo'], ['Risotto', '🍚 mantecato, zafferano milanese']]
const COLORI = [['Rosso', '🔴 come una fragola matura'], ['Blu', '🔵 come il mare profondo'], ['Verde', '🟢 come lerba fresca'], ['Giallo', '🟡 come il sole'], ['Viola', '🟣 come luva'], ['Arancione', '🟠 come un tramonto'], ['Rosa', '🌸 come i fiori di ciliegio'], ['Nero', '⚫ come la notte senza luna'], ['Bianco', '⚪ come la neve'], ['Marrone', '🟤 come il cioccolato'], ['Grigio', '🌫️ come la nebbia'], ['Oro', '🏆 come una medaglia']]
const STRUMENTI = [['Chitarra', '🎸 sei corde'], ['Pianoforte', '🎹 tasti bianchi e neri'], ['Violino', '🎻 arco e quattro corde'], ['Batteria', '🥁 bacchette e piatti'], ['Tromba', '🎺 ottone e tre pistoni'], ['Flauto', '🪈 soffio traverso'], ['Sassofono', '🎷 jazz dorato'], ['Arpa', '🪉 corde pizzicate celestiali'], ['Fisarmonica', '🪗 mantice e tasti'], ['Ukulele', '🎸 quattro corde hawaiane'], ['Clarinetto', '🎵 legno e ancia singola'], ['Contrabbasso', '🎻 il piu grande e grave']]
const QUIZ = {
  indovinaemoji: ['Indovina la frase emoji', EMOJI, ''],
  parolacorta: ['Completa la parola', PAROLE, '🔤 '],
  citta: ['Indovina la citta', CITTA, ''],
  calciatore: ['Indovina il calciatore', CALCIATORI, '⚽ '],
  videogioco: ['Indovina il videogioco', VIDEOGIOCHI, '🎮 '],
  piatto: ['Indovina il piatto', PIATTI, ''],
  colore: ['Indovina il colore', COLORI, '🎨 '],
  strumento: ['Indovina lo strumento', STRUMENTI, '']
}
const MOSSE = { sasso: '✊ Sasso', carta: '✋ Carta', forbice: '✌️ Forbice' }
const VINCE = { sasso: 'forbice', carta: 'sasso', forbice: 'carta' }

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').trim()
const casuale = a => a[Math.floor(Math.random() * a.length)]
const mescola = a => [...a].sort(() => Math.random() - 0.5)
const tag = jid => menzioneNativa(jid).token
const bottone = (id, testo) => ({ buttonId: id, buttonText: { displayText: bold(testo) }, type: 1 })

async function invia(m, conn, payload) {
  const mentions = payload.mentions?.length ? [...new Set(payload.mentions.filter(Boolean).map(jid => menzioneNativa(jid).jid))] : payload.mentions
  return conn.sendMessage(m.chat, await conStileChatBridge(conn, { ...payload, ...(mentions ? { mentions } : {}) }), { quoted: m })
}

async function premio(m, sender, importo, motivo, punti) {
  let saldo = ''
  try {
    await withEconomyLock(() => {
      ensureBridgeProfile(sender)
      creditCoins(sender, importo, motivo)
    })
    saldo = ` · +${formatCoins(importo)} UC`
  } catch {}
  const chatDb = global.db?.data?.chats?.[m.chat]
  if (chatDb) {
    if (!chatDb.puntiGiochi || typeof chatDb.puntiGiochi !== 'object') chatDb.puntiGiochi = {}
    chatDb.puntiGiochi[sender] = (Number(chatDb.puntiGiochi[sender]) || 0) + punti
    global.markDbDirty?.()
  }
  return saldo
}

function inAttesa(sender) {
  const ora = Date.now()
  if ((attese.get(sender) || 0) > ora) return Math.ceil((attese.get(sender) - ora) / 1000)
  attese.set(sender, ora + 10000)
  return 0
}

async function vinciQuiz(m, conn, partita) {
  if (partita.chiusa) return true
  partita.chiusa = true
  partite.delete(m.chat)
  if (partita.timeout) clearTimeout(partita.timeout)
  const sender = m.senderPn || m.sender
  const saldo = await premio(m, sender, 300, `Vittoria ${partita.comando}`, 50)
  return invia(m, conn, {
    text: box('🎉', 'Corretto', [`${tag(sender)} ha indovinato`, `Risposta: *${partita.rispostaOriginale}*`, `+50 punti giochi${saldo}`]),
    mentions: [sender],
    footer: footerChatBridge(),
    bottoniVeri: true,
    buttons: [bottone(`.${partita.comando}`, 'Gioca ancora'), bottone('.topgiochi', 'Top giochi')],
    headerType: 1
  })
}

async function rispondiQuiz(m, conn, scelta) {
  const partita = partite.get(m.chat)
  if (!partita || partita.chiusa) return invia(m, conn, { text: box('🎮', 'Nessuna partita', ['Avvia .indovinaemoji .bandiera .citta']) })
  const chiave = m.senderPn || m.sender
  if ((partita.tentativi[chiave] || 0) >= 2) return invia(m, conn, { text: box('🚫', 'Tentativi finiti', ['Aspetta la prossima partita']) })
  if (norm(scelta) === partita.risposta) return vinciQuiz(m, conn, partita)
  partita.tentativi[chiave] = (partita.tentativi[chiave] || 0) + 1
  return invia(m, conn, { text: box('❌', 'Sbagliato', [`Tentativi rimasti: ${2 - partita.tentativi[chiave]}`]) })
}

async function avviaQuiz(m, conn, comando) {
  const [titolo, dati, prefisso] = QUIZ[comando]
  const [risposta, indizio] = casuale(dati)
  const opzioni = mescola([risposta, ...mescola(dati.map(d => d[0]).filter(v => norm(v) !== norm(risposta))).slice(0, 3)])
  const vecchia = partite.get(m.chat)
  if (vecchia?.timeout) clearTimeout(vecchia.timeout)
  const partita = { comando, risposta: norm(risposta), rispostaOriginale: risposta, opzioni, tentativi: {}, chiusa: false }
  partita.timeout = setTimeout(() => {
    if (partite.get(m.chat) === partita && !partita.chiusa) {
      partite.delete(m.chat)
      invia(m, conn, { text: box('⏰', 'Tempo scaduto', [`Era: *${risposta}*`]) }).catch(() => {})
    }
  }, 60000)
  partita.timeout.unref?.()
  partite.set(m.chat, partita)
  return invia(m, conn, {
    text: box('🎮', titolo, [`${prefisso}${indizio}`, 'Tocca una risposta o scrivila in chat', 'Max 2 tentativi a testa · 60 secondi · premio 300 UC']),
    footer: footerChatBridge(),
    bottoniVeri: true,
    buttons: opzioni.map((o, i) => bottone(`.rispondigruppo ${i}`, o)),
    headerType: 1
  })
}

async function sasso(m, conn, mossa) {
  const sender = m.senderPn || m.sender
  if (!MOSSE[mossa]) {
    return invia(m, conn, {
      text: box('✊', 'Sasso Carta Forbice', [`${tag(sender)} scegli la tua mossa`, 'Vincente: 150 UC · 30 punti giochi']),
      mentions: [sender],
      footer: footerChatBridge(),
      bottoniVeri: true,
      buttons: [bottone('.sasso sasso', '✊ Sasso'), bottone('.sasso carta', '✋ Carta'), bottone('.sasso forbice', '✌️ Forbice')],
      headerType: 1
    })
  }
  const attesa = inAttesa(sender)
  if (attesa) return invia(m, conn, { text: box('⏳', 'Aspetta', [`Riprova tra ${attesa} secondi`]) })
  const bot = casuale(Object.keys(MOSSE))
  const esito = mossa === bot ? 'pareggio' : VINCE[mossa] === bot ? 'vinto' : 'perso'
  const saldo = esito === 'vinto' ? await premio(m, sender, 150, 'Vittoria sasso carta forbice', 30) : ''
  return invia(m, conn, {
    text: box(esito === 'vinto' ? '🎉' : esito === 'pareggio' ? '🤝' : '💀', esito === 'vinto' ? 'Hai vinto' : esito === 'pareggio' ? 'Pareggio' : 'Hai perso', [`${tag(sender)}: ${MOSSE[mossa]}`, `ChatBridge: ${MOSSE[bot]}`, esito === 'vinto' ? `+30 punti giochi${saldo}` : 'Rigioca e vendicati']),
    mentions: [sender],
    footer: footerChatBridge(),
    bottoniVeri: true,
    buttons: [bottone('.sasso', 'Gioca ancora'), bottone('.topgiochi', 'Top giochi')],
    headerType: 1
  })
}

async function dado(m, conn, lancia) {
  const sender = m.senderPn || m.sender
  if (!lancia) {
    return invia(m, conn, {
      text: box('🎲', 'Sfida ai dadi', [`${tag(sender)} contro ChatBridge`, 'Numero piu alto vince 150 UC · 30 punti giochi']),
      mentions: [sender],
      footer: footerChatBridge(),
      bottoniVeri: true,
      buttons: [bottone('.dado lancia', '🎲 Lancia il dado')],
      headerType: 1
    })
  }
  const attesa = inAttesa(sender)
  if (attesa) return invia(m, conn, { text: box('⏳', 'Aspetta', [`Riprova tra ${attesa} secondi`]) })
  const facce = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅']
  const mio = Math.floor(Math.random() * 6) + 1
  const bot = Math.floor(Math.random() * 6) + 1
  const esito = mio === bot ? 'pareggio' : mio > bot ? 'vinto' : 'perso'
  const saldo = esito === 'vinto' ? await premio(m, sender, 150, 'Vittoria sfida ai dadi', 30) : ''
  return invia(m, conn, {
    text: box(esito === 'vinto' ? '🎉' : esito === 'pareggio' ? '🤝' : '💀', esito === 'vinto' ? 'Hai vinto' : esito === 'pareggio' ? 'Pareggio' : 'Hai perso', [`${tag(sender)}: ${facce[mio - 1]} ${mio}`, `ChatBridge: ${facce[bot - 1]} ${bot}`, esito === 'vinto' ? `+30 punti giochi${saldo}` : 'Rilancia e vendicati']),
    mentions: [sender],
    footer: footerChatBridge(),
    bottoniVeri: true,
    buttons: [bottone('.dado lancia', '🎲 Rilancia'), bottone('.topgiochi', 'Top giochi')],
    headerType: 1
  })
}

const handler = async (m, { conn, command, text }) => {
  const cmd = String(command || '').toLowerCase()
  const arg = norm(text).split(' ')[0]
  if (QUIZ[cmd]) return avviaQuiz(m, conn, cmd)
  if (cmd === 'città') return avviaQuiz(m, conn, 'citta')
  if (cmd === 'rispondigruppo') {
    const partita = partite.get(m.chat)
    const indice = parseInt(String(text || '').trim(), 10)
    if (!partita || !partita.opzioni[indice]) return invia(m, conn, { text: box('🎮', 'Nessuna partita', ['Avvia un gioco prima']) })
    return rispondiQuiz(m, conn, partita.opzioni[indice])
  }
  if (cmd === 'sasso') return sasso(m, conn, arg)
  if (cmd === 'dado') return dado(m, conn, arg === 'lancia')
}

handler.before = async (m, { conn }) => {
  if (!m.isGroup || m.fromMe || !m.text) return false
  const partita = partite.get(m.chat)
  if (!partita || partita.chiusa) return false
  if (/^[.#/!]/.test(String(m.text).trim())) return false
  const testo = norm(m.text)
  if (!partita.opzioni.some(o => norm(o) === testo)) return false
  await rispondiQuiz(m, conn, m.text)
  return true
}

handler.command = ['indovinaemoji', 'parolacorta', 'citta', 'città', 'calciatore', 'videogioco', 'piatto', 'colore', 'strumento', 'sasso', 'dado', 'rispondigruppo']
handler.help = ['indovinaemoji', 'parolacorta', 'citta', 'calciatore', 'videogioco', 'piatto', 'colore', 'strumento', 'sasso', 'dado']
handler.tags = ['fun']

export default handler
