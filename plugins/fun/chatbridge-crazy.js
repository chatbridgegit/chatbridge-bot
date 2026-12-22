import { bold } from '../../lib/bold.js'
import { box, titolo, riga, freccia, onda, separatore, footerChatBridge, conStileChatBridge } from '../../lib/stile-chatbridge.js'
import { menzioneNativa, sameUser } from '../../lib/jid-tools.js'

const partite = new Map()
const corse = new Map()
const impostori = new Map()
const punti = new Map()
const ultimeRisposte = new Map()
const ultimoNumero = new Map()

const ARTISTI = [
  ['Kid Yugi', 'rapper pugliese, I nomi del diavolo'], ['Glocky', 'new wave italiana, Non mi basta'], ['Nabi', 'new wave, Lividi'], ['tha Supreme', 'produttore e rapper, 23 6451'], ['Faneto', 'trap italiana, Still Ballin'], ['Paky', 'rapper milanese, Salvatore'], ['Shiva', 'trap, Auto blu'], ['Tedua', 'La Divina Commedia'], ['Drake', 'rapper canadese, Hotline Bling'], ['Billie Eilish', 'cantante, Bad Guy']
]
const FILM = [
  ['Oppenheimer', 'bomba atomica, Nolan'], ['Barbie', 'bambola rosa, Greta Gerwig'], ['Toy Story', 'giocattoli Pixar, Woody'], ['Casino', 'Las Vegas, Scorsese'], ['Titanic', 'nave, iceberg, DiCaprio'], ['Matrix', 'pillola rossa o blu'], ['Joker', 'clown, Gotham'], ['Avatar', 'Pandora, Na vi'], ['Shrek', 'orco verde, Ciuchino'], ['Frozen', 'Elsa, ghiaccio, Olaf']
]
const LOGHI = [
  ['Nike', 'baffo sportivo'], ['Adidas', 'tre strisce'], ['Apple', 'mela morsicata'], ['McDonald', 'M gialla, fast food'], ['Ferrari', 'cavallino rampante'], ['Netflix', 'N rossa, streaming'], ['Spotify', 'cerchio verde, musica'], ['WhatsApp', 'fumetto verde, telefono'], ['Instagram', 'fotocamera, gradiente rosa'], ['YouTube', 'play rosso']
]
const PAROLE = ['chatbridge', 'gruppo', 'musica', 'estate', 'telefono', 'amicizia', 'avventura', 'campione', 'notturno', 'arcobaleno']
const QUIZ = [
  ['Capitale della Francia?', 'Parigi', ['Londra', 'Roma', 'Madrid']], ['Quanti minuti in 2 ore?', '120', ['60', '90', '180']], ['Pianeta rosso?', 'Marte', ['Venere', 'Giove', 'Saturno']], ['Autore della Divina Commedia?', 'Dante', ['Petrarca', 'Boccaccio', 'Leopardi']], ['Capitale del Giappone?', 'Tokyo', ['Seul', 'Pechino', 'Bangkok']], ['Quanti lati ha un esagono?', '6', ['5', '7', '8']], ['Formula chimica dell acqua?', 'H2O', ['CO2', 'O2', 'NaCl']], ['Chi ha dipinto la Gioconda?', 'Leonardo', ['Michelangelo', 'Raffaello', 'Caravaggio']], ['Continente del Brasile?', 'America', ['Africa', 'Asia', 'Europa']], ['Quanti secondi in un minuto?', '60', ['30', '90', '100']]
]
const PAROLE_IMPOSTORE = ['pizza', 'spiaggia', 'calcio', 'scuola', 'musica', 'viaggio', 'ospedale', 'aeroporto', 'biblioteca', 'ristorante', 'palestra', 'cinema']

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').trim()
const casuale = a => a[Math.floor(Math.random() * a.length)]
const mescola = a => [...a].sort(() => Math.random() - 0.5)
const tag = jid => menzioneNativa(jid).token
const chiavePunti = (chat, sender) => `${chat}|${sender}`

async function invia(m, conn, payload) {
  const mentions = payload.mentions?.length ? [...new Set(payload.mentions.filter(Boolean).map(jid => menzioneNativa(jid).jid))] : payload.mentions
  return conn.sendMessage(m.chat, await conStileChatBridge(conn, { ...payload, ...(mentions ? { mentions } : {}) }), { quoted: m })
}

function bottoni(opzioni) {
  return opzioni.map((o, i) => ({ buttonId: `.rispondicrazy ${i}`, buttonText: { displayText: bold(o) }, type: 1 }))
}

function puntiDi(chat) {
  const chatDb = global.db?.data?.chats?.[chat]
  if (chatDb) {
    if (!chatDb.puntiGiochi || typeof chatDb.puntiGiochi !== 'object') chatDb.puntiGiochi = {}
    return chatDb.puntiGiochi
  }
  return null
}

function aggiungiPunti(chat, sender, quanti) {
  const salvati = puntiDi(chat)
  if (salvati) {
    salvati[sender] = (Number(salvati[sender]) || 0) + quanti
    global.markDbDirty?.()
    return salvati[sender]
  }
  const chiave = chiavePunti(chat, sender)
  punti.set(chiave, (punti.get(chiave) || 0) + quanti)
  return punti.get(chiave)
}

function vinci(m, conn, partita) {
  partite.delete(m.chat)
  if (partita.timeout) clearTimeout(partita.timeout)
  const puntiVinti = partita.punti || 50
  const sender = m.senderPn || m.sender
  const totale = aggiungiPunti(m.chat, sender, puntiVinti)
  return invia(m, conn, {
    text: box('🎉', 'Corretto', [`${tag(sender)} ha vinto`, `Risposta: *${partita.rispostaOriginale}*`, `+${puntiVinti} punti · totale ${totale}`]),
    mentions: [sender],
    footer: footerChatBridge(),
    bottoniVeri: true,
    buttons: [{ buttonId: '.indovina artista facile', buttonText: { displayText: bold('Gioca ancora') }, type: 1 }, { buttonId: '.topgiochi', buttonText: { displayText: bold('Top giochi') }, type: 1 }],
    headerType: 1
  })
}

function avviaTimeout(m, conn, partita, secondi) {
  partita.timeout = setTimeout(async () => {
    if (partite.get(m.chat) !== partita) return
    partite.delete(m.chat)
    await conn.sendMessage(m.chat, await conStileChatBridge(conn, { text: box('⏰', 'Tempo scaduto', [`Era: *${partita.rispostaOriginale}*`]) })).catch(() => {})
  }, secondi * 1000)
}

async function avviaQuiz(m, conn, tipo, dataset, testo) {
  if (partite.has(m.chat)) return invia(m, conn, { text: box('⚠️', 'Partita in corso', ['Usa .skipcrazy per terminarla']) })
  const diff = /difficile/i.test(testo) ? { nome: 'difficile', secondi: 30, punti: 100 } : /medio/i.test(testo) ? { nome: 'medio', secondi: 45, punti: 75 } : { nome: 'facile', secondi: 60, punti: 50 }
  const candidati = dataset.filter(x => x[0] !== ultimeRisposte.get(`${m.chat}|${tipo}`))
  const scelto = casuale(candidati.length ? candidati : dataset)
  ultimeRisposte.set(`${m.chat}|${tipo}`, scelto[0])
  const opzioni = mescola([scelto[0], ...mescola(dataset.filter(x => x[0] !== scelto[0])).slice(0, 3).map(x => x[0])])
  const partita = { tipo, risposta: norm(scelto[0]), rispostaOriginale: scelto[0], opzioni, punti: diff.punti, tentativi: {}, avviatoDa: m.senderPn || m.sender }
  partite.set(m.chat, partita)
  avviaTimeout(m, conn, partita, diff.secondi)
  return invia(m, conn, {
    text: [titolo('🎮', `Indovina ${tipo}`), riga(`💡 ${scelto[1]}`), riga(`🕐 ${diff.secondi}s · ${diff.nome} · massimo 2 tentativi a testa`), riga(`Opzioni: ${opzioni.join(' · ')}`)].join('\n'),
    footer: footerChatBridge(),
    bottoniVeri: true,
    buttons: bottoni(opzioni),
    headerType: 1
  })
}

let handler = async (m, { conn, command, text = '', participants = [], isAdmin, isOwner, isROwner, isModerator }) => {
  const sender = m.senderPn || m.sender
  const giochiGruppo = ['indovina', 'rispondicrazy', 'skipcrazy', 'parolasegreta', 'numerosegreto', 'chie', 'topgiochi', 'quizbottoni', 'corsa', 'tocca', 'impostore', 'votaimpostore']
  if (giochiGruppo.includes(String(command || '').toLowerCase()) && !m.isGroup) return invia(m, conn, { text: box('🎮', 'Giochi', ['Questo gioco si fa in gruppo', '.dici e .brat funzionano anche qui']) })
  const cmd = String(command || '').toLowerCase()
  if (cmd === 'indovina') {
    const cosa = text.trim().toLowerCase()
    if (cosa.startsWith('artista')) return avviaQuiz(m, conn, 'artista', ARTISTI, text)
    if (cosa.startsWith('film')) return avviaQuiz(m, conn, 'film', FILM, text)
    if (cosa.startsWith('logo')) return avviaQuiz(m, conn, 'logo', LOGHI, text)
    return invia(m, conn, { text: box('🎮', 'Indovina', ['.indovina artista facile', '.indovina film medio', '.indovina logo difficile', 'Facile 60s · Medio 45s · Difficile 30s']) })
  }
  if (cmd === 'rispondicrazy') {
    const partita = partite.get(m.chat)
    if (!partita?.opzioni) return
    if ((partita.tentativi[m.sender] || 0) >= 2) return invia(m, conn, { text: box('⛔', 'Tentativi finiti', [`${tag(m.sender)} hai finito i 2 tentativi`]), mentions: [m.sender] })
    const scelta = partita.opzioni[parseInt(text, 10)] || partita.opzioni.find(o => norm(o) === norm(text))
    if (!scelta) return invia(m, conn, { text: box('🎮', 'Risposta', [`Scegli tra: ${partita.opzioni.join(' · ')}`]) })
    if (norm(scelta) === partita.risposta) return vinci(m, conn, partita)
    partita.tentativi[m.sender] = (partita.tentativi[m.sender] || 0) + 1
    return invia(m, conn, { text: box('❌', 'Sbagliato', [`Tentativi rimasti: ${2 - partita.tentativi[m.sender]}`]) })
  }
  if (cmd === 'skipcrazy') {
    const partita = partite.get(m.chat)
    if (!partita) return invia(m, conn, { text: box('⚠️', 'Nessuna partita', ['Avvia con .indovina artista']) })
    if (partita.avviatoDa && partita.avviatoDa !== sender && !isAdmin && !isOwner && !isROwner && !isModerator) return invia(m, conn, { text: box('⛔', 'Partita in corso', ['La può chiudere chi l ha avviata o un admin']) })
    if (partita.timeout) clearTimeout(partita.timeout)
    partite.delete(m.chat)
    return invia(m, conn, { text: box('⏹️', 'Partita terminata', [`Era: *${partita.rispostaOriginale}*`]) })
  }
  if (cmd === 'parolasegreta') {
    if (partite.has(m.chat)) return invia(m, conn, { text: box('⚠️', 'Partita in corso', ['Usa .skipcrazy']) })
    const parola = casuale(PAROLE)
    let anagramma = parola
    while (anagramma === parola) anagramma = mescola(parola.split('')).join('')
    const partita = { tipo: cmd, risposta: norm(parola), rispostaOriginale: parola, punti: 50, tentativi: {}, avviatoDa: sender }
    partite.set(m.chat, partita)
    avviaTimeout(m, conn, partita, 60)
    return invia(m, conn, { text: box('🔤', 'Parola segreta', [`Anagramma: *${anagramma.toUpperCase()}*`, 'Primo che scrive la parola vince · 60s']) })
  }
  if (cmd === 'numerosegreto') {
    if (partite.has(m.chat)) return invia(m, conn, { text: box('⚠️', 'Partita in corso', ['Usa .skipcrazy']) })
    const numero = 1 + Math.floor(Math.random() * 100)
    const partita = { tipo: cmd, numero, risposta: String(numero), rispostaOriginale: String(numero), punti: 50, tentativi: {}, avviatoDa: sender }
    partite.set(m.chat, partita)
    avviaTimeout(m, conn, partita, 120)
    return invia(m, conn, { text: box('🔢', 'Numero segreto', ['Numero da 1 a 100', 'Scrivete i numeri, dico caldo o freddo · 120s']) })
  }
  if (cmd === 'chie') {
    if (partite.has(m.chat)) return invia(m, conn, { text: box('⚠️', 'Partita in corso', ['Usa .skipcrazy']) })
    const botNumero = String(conn.user?.id || conn.user?.jid || '').split('@')[0].split(':')[0]
    const membri = participants.filter(u => u.phoneNumber && String(u.phoneNumber).split('@')[0].split(':')[0] !== botNumero)
    if (membri.length < 3) return invia(m, conn, { text: box('⚠️', 'Chi è', ['Servono almeno 3 membri']) })
    const scelto = casuale(membri)
    const sceltoJid = scelto.phoneNumber
    let nome = scelto.notify || scelto.name || ''
    if (!nome) nome = await conn.getName(sceltoJid).catch(() => '')
    const partita = { tipo: cmd, jid: sceltoJid, risposta: norm(nome), rispostaOriginale: nome || 'un membro del gruppo', punti: 60, tentativi: {}, avviatoDa: sender }
    partite.set(m.chat, partita)
    avviaTimeout(m, conn, partita, 60)
    let immagine = null
    try {
      const url = await conn.profilePictureUrl(sceltoJid, 'image').catch(() => null)
      if (url) {
        const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
        const buffer = Buffer.from(await res.arrayBuffer())
        const sharp = (await import('sharp')).default
        immagine = await sharp(buffer).resize(24, 24).resize(512, 512, { kernel: 'nearest' }).jpeg({ quality: 80 }).toBuffer()
      }
    } catch {}
    const indizio = nome ? `Inizia con *${nome[0].toUpperCase()}*, ${nome.length} lettere. Scrivi il nome o taggalo.` : 'Tagga la persona giusta.'
    if (immagine) return invia(m, conn, { image: immagine, caption: box('🕵️', 'Chi è', ['Avatar pixelato di un membro', indizio]) })
    return invia(m, conn, { text: box('🕵️', 'Chi è', ['Niente foto profilo', indizio]) })
  }
  if (cmd === 'topgiochi') {
    const salvati = puntiDi(m.chat)
    const prefisso = `${m.chat}|`
    const righe = (salvati ? Object.entries(salvati) : [...punti.entries()].filter(([chiave]) => chiave.startsWith(prefisso)).map(([chiave, p]) => [chiave.slice(prefisso.length), p]))
      .filter(([jid, p]) => jid.endsWith('@s.whatsapp.net') && Number(p) > 0).sort((a, b) => b[1] - a[1]).slice(0, 10)
    if (!righe.length) return invia(m, conn, { text: box('🏆', 'Top giochi', ['Nessun punto ancora', '.indovina artista facile']) })
    const medaglie = ['🥇', '🥈', '🥉']
    return invia(m, conn, { text: box('🏆', 'Top giochi', righe.map(([jid, p], i) => `${medaglie[i] || `${i + 1}.`} ${tag(jid)} · *${p}* punti`)), mentions: righe.map(([jid]) => jid) })
  }
  if (cmd === 'quizbottoni') {
    if (partite.has(m.chat)) return invia(m, conn, { text: box('⚠️', 'Partita in corso', ['Usa .skipcrazy']) })
    const quizCandidati = QUIZ.filter(q => q[0] !== ultimeRisposte.get(`${m.chat}|quiz`))
  const [domanda, risposta, sbagliate] = casuale(quizCandidati.length ? quizCandidati : QUIZ)
  ultimeRisposte.set(`${m.chat}|quiz`, domanda)
    const opzioni = mescola([risposta, ...sbagliate])
    const partita = { tipo: cmd, risposta: norm(risposta), rispostaOriginale: risposta, opzioni, punti: 40, tentativi: {}, avviatoDa: sender }
    partite.set(m.chat, partita)
    avviaTimeout(m, conn, partita, 45)
    return invia(m, conn, { text: box('🧠', 'Quiz', [domanda, `Opzioni: ${opzioni.join(' · ')}`, 'Massimo 2 tentativi a testa · 45s']), footer: footerChatBridge(), bottoniVeri: true, buttons: bottoni(opzioni), headerType: 1 })
  }
  if (cmd === 'corsa') {
    const attiva = corse.get(m.chat)
    if (attiva && Date.now() - attiva.avvio < 90000) return invia(m, conn, { text: box('🏁', 'Corsa', ['Corsa già in corso, tocca il bottone']) })
    corse.set(m.chat, { tocchi: {}, meta: 15, avvio: Date.now() })
    return invia(m, conn, { text: box('🏁', 'Corsa', ['Primo a 15 tocchi vince', 'Tocca il bottone più veloce che puoi']), footer: footerChatBridge(), bottoniVeri: true, buttons: [{ buttonId: '.tocca', buttonText: { displayText: bold('Tocca') }, type: 1 }, { buttonId: '.tocca', buttonText: { displayText: bold('Tocca') }, type: 1 }], headerType: 1 })
  }
  if (cmd === 'tocca') {
    const corsa = corse.get(m.chat)
    if (!corsa) return
    if (Date.now() - corsa.avvio >= 90000) { corse.delete(m.chat); return }
    corsa.tocchi[sender] = (corsa.tocchi[sender] || 0) + 1
    if (corsa.tocchi[sender] >= corsa.meta) {
      corse.delete(m.chat)
      const totale = aggiungiPunti(m.chat, sender, 50)
      return invia(m, conn, { text: box('🏆', 'Corsa vinta', [`${tag(sender)} primo a ${corsa.meta} tocchi`, `+50 punti · totale ${totale}`]), mentions: [sender] })
    }
    return
  }
  if (cmd === 'impostore') {
    const azione = text.trim().toLowerCase()
    if (azione === 'start' || azione === 'inizia') {
      const gioco = impostori.get(m.chat)
      if (gioco?.fase === 'gioco') return invia(m, conn, { text: box('🕵️', 'Impostore', ['Partita già iniziata', '.votaimpostore @utente per votare']) })
      if (!gioco || gioco.giocatori.length < 4) return invia(m, conn, { text: box('🕵️', 'Impostore', ['Servono almeno 4 giocatori', '.impostore per entrare']) })
      gioco.parola = casuale(PAROLE_IMPOSTORE)
      gioco.impostore = casuale(gioco.giocatori)
      gioco.fase = 'gioco'
      const nonRaggiunti = []
      for (const jid of gioco.giocatori) {
        const ok = await conn.sendMessage(jid, { text: jid === gioco.impostore ? '🕵️ Sei l impostore. Non conosci la parola, bluffa.' : `🔑 La parola segreta è: *${gioco.parola}*` }).then(() => true).catch(() => false)
        if (!ok) nonRaggiunti.push(jid)
      }
      if (nonRaggiunti.length) {
        gioco.fase = 'lobby'
        gioco.giocatori = gioco.giocatori.filter(jid => !nonRaggiunti.includes(jid))
        impostori.set(m.chat, gioco)
        return invia(m, conn, { text: box('🕵️', 'Impostore fermato', [`Non riesco a scrivere in privato a ${nonRaggiunti.map(tag).join(' ')}`, 'Li ho tolti dalla lobby: devono prima aprire la chat col bot', '.impostore start per riprovare']), mentions: nonRaggiunti })
      }
      return invia(m, conn, { text: box('🕵️', 'Impostore iniziato', [`${gioco.giocatori.length} giocatori`, 'Parola mandata in privato', '.votaimpostore @utente per votare']), mentions: gioco.giocatori })
    }
    let gioco = impostori.get(m.chat)
    if (gioco?.fase === 'gioco') return invia(m, conn, { text: box('🕵️', 'Impostore', ['Partita già iniziata, aspetta la prossima']) })
    if (!gioco || gioco.fase === 'fine') gioco = { giocatori: [], voti: {}, fase: 'lobby' }
    if (!gioco.giocatori.includes(sender) && gioco.giocatori.length >= 10) return invia(m, conn, { text: box('🕵️', 'Impostore', ['Lobby piena: 10/10']) })
    if (!gioco.giocatori.includes(sender)) gioco.giocatori.push(sender)
    impostori.set(m.chat, gioco)
    return invia(m, conn, { text: box('🕵️', 'Impostore', [`Giocatori: ${gioco.giocatori.length}/10`, '.impostore per entrare', '.impostore start per iniziare (minimo 4)']), mentions: gioco.giocatori })
  }
  if (cmd === 'votaimpostore') {
    const gioco = impostori.get(m.chat)
    if (!gioco || gioco.fase !== 'gioco') return
    const targetRaw = m.mentionedJid?.[0] || m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]
    if (!targetRaw) return invia(m, conn, { text: box('🗳️', 'Voto', ['Tagga chi vuoi votare']) })
    const votante = gioco.giocatori.find(jid => sameUser(jid, sender))
    if (!votante) return invia(m, conn, { text: box('🗳️', 'Voto', ['Votano solo i giocatori della partita']) })
    const target = gioco.giocatori.find(jid => sameUser(jid, targetRaw))
    if (!target) return invia(m, conn, { text: box('🗳️', 'Voto', ['Tagga un giocatore della partita']) })
    gioco.voti[votante] = target
    const conteggio = {}
    for (const v of Object.values(gioco.voti)) conteggio[v] = (conteggio[v] || 0) + 1
    const [sospetto, voti] = Object.entries(conteggio).sort((a, b) => b[1] - a[1])[0] || []
    if (voti > gioco.giocatori.length / 2) {
      const eraImpostore = sospetto === gioco.impostore
      impostori.delete(m.chat)
      return invia(m, conn, { text: box(eraImpostore ? '🎉' : '💀', eraImpostore ? 'Impostore scoperto' : 'Innocente eliminato', [`${tag(sospetto)} era ${eraImpostore ? 'l impostore' : 'innocente'}`, `Parola: *${gioco.parola}*`]), mentions: [sospetto] })
    }
    if (Object.keys(gioco.voti).length >= gioco.giocatori.length) {
      impostori.delete(m.chat)
      return invia(m, conn, { text: box('🕵️', 'Nessuna maggioranza', [`L impostore era ${tag(gioco.impostore)} e la fa franca`, `Parola: *${gioco.parola}*`]), mentions: [gioco.impostore] })
    }
    return invia(m, conn, { text: box('🗳️', 'Voto registrato', [`Voti: ${Object.keys(gioco.voti).length}/${gioco.giocatori.length}`]) })
  }
  if (cmd === 'dici') {
    const frase = text.trim().slice(0, 180)
    if (!frase) return invia(m, conn, { text: box('🎙️', 'Dici', ['.dici ciao a tutti']) })
    try {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=it&q=${encodeURIComponent(frase)}`
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) })
      if (!res.ok) throw new Error('tts')
      const audio = Buffer.from(await res.arrayBuffer())
      return conn.sendMessage(m.chat, await conStileChatBridge(conn, { audio, mimetype: 'audio/mpeg', ptt: true }), { quoted: m })
    } catch {
      return invia(m, conn, { text: box('❌', 'Dici', ['Voce non riuscita, riprova']) })
    }
  }
  if (cmd === 'brat') {
    let frase = (text.trim() || String(m.quoted?.text || m.quoted?.caption || '').trim()).slice(0, 80)
    let sfondo = '#8ace00'
    let colore = '#000'
    const variante = frase.match(/^(nero|bianco)\s+(.+)$/is)
    if (variante) {
      frase = variante[2].trim()
      sfondo = variante[1].toLowerCase() === 'nero' ? '#000' : '#fff'
      colore = variante[1].toLowerCase() === 'nero' ? '#fff' : '#000'
    }
    if (!frase) return invia(m, conn, { text: box('🟩', 'Brat', ['.brat la tua frase', '.brat nero la tua frase', '.brat bianco la tua frase', 'Oppure cita un messaggio con .brat']) })
    try {
      const sharp = (await import('sharp')).default
      const parole = frase.split(/\s+/).flatMap(parola => parola.length > 16 ? parola.match(/.{1,16}/g) : [parola])
      const righe = []
      let riga = ''
      for (const parola of parole) {
        if ((riga + ' ' + parola).trim().length > 16) { righe.push(riga.trim()); riga = parola } else riga += ' ' + parola
      }
      if (riga.trim()) righe.push(riga.trim())
      const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      const visibili = righe.slice(0, 6)
      const inizioY = Math.round(256 - ((visibili.length - 1) * 62) / 2 + 16)
      const svg = `<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" fill="${sfondo}"/>${visibili.map((r, i) => `<text x="36" y="${inizioY + i * 62}" font-family="sans-serif" font-size="46" font-weight="bold" fill="${colore}">${esc(r)}</text>`).join('')}</svg>`
      const sticker = await sharp(Buffer.from(svg)).webp().toBuffer()
      return conn.sendMessage(m.chat, { sticker }, { quoted: m })
    } catch {
      return invia(m, conn, { text: box('❌', 'Brat', ['Sticker non riuscito']) })
    }
  }
}

handler.before = async (m, { conn }) => {
  if (!m.isGroup || m.fromMe || !m.text) return false
  const partita = partite.get(m.chat)
  if (!partita) return false
  if (/^[.#/!]/.test(String(m.text).trim())) return false
  const testo = norm(m.text)
  if (!testo) return false
  if (partita.tipo === 'numerosegreto') {
    if (!/^\d{1,3}$/.test(String(m.text).trim())) return false
    const n = parseInt(String(m.text).trim(), 10)
    if (n === partita.numero) return vinci(m, conn, partita)
    const chiaveNumero = `${m.chat}|${m.senderPn || m.sender}`
    if (Date.now() - (ultimoNumero.get(chiaveNumero) || 0) < 2000) return true
    ultimoNumero.set(chiaveNumero, Date.now())
    const diff = Math.abs(n - partita.numero)
    const calore = diff <= 3 ? '🔥 bollente' : diff <= 10 ? '♨️ caldo' : diff <= 25 ? '🌤️ tiepido' : '🧊 freddo'
    await conn.sendMessage(m.chat, { text: `${calore} · ${n < partita.numero ? '⬆️ più alto' : '⬇️ più basso'}` }, { quoted: m }).catch(() => {})
    return true
  }
  if (partita.tipo === 'chie') {
    const menzioni = m.mentionedJid || m.message?.extendedTextMessage?.contextInfo?.mentionedJid || []
    if (menzioni.some(jid => sameUser(jid, partita.jid)) || (partita.risposta && testo === partita.risposta)) return vinci(m, conn, partita)
    return false
  }
  if (partita.opzioni) {
    if ((partita.tentativi[m.sender] || 0) >= 2) return false
    if (testo === partita.risposta) return vinci(m, conn, partita)
    if (partita.opzioni.some(o => norm(o) === testo)) {
      partita.tentativi[m.sender] = (partita.tentativi[m.sender] || 0) + 1
      await conn.sendMessage(m.chat, { text: box('❌', 'Sbagliato', [`Tentativi rimasti: ${2 - partita.tentativi[m.sender]}`]) }, { quoted: m }).catch(() => {})
      return true
    }
    return false
  }
  if (testo === partita.risposta) return vinci(m, conn, partita)
  return false
}

handler.command = ['indovina', 'rispondicrazy', 'skipcrazy', 'parolasegreta', 'numerosegreto', 'chie', 'topgiochi', 'quizbottoni', 'corsa', 'tocca', 'impostore', 'votaimpostore', 'dici', 'brat']
handler.help = ['indovina artista facile', 'parolasegreta', 'numerosegreto', 'chie', 'quizbottoni', 'corsa', 'impostore', 'dici testo', 'brat frase']
handler.tags = ['fun']

export default handler
