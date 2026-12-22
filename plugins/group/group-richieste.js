import { definePlugin } from '../../lib/plugin-utils.js'

const messages = {
  'richieste.invalidNumber': 'Inserisci un numero maggiore di zero.',
  'richieste.acceptedSuccess': '✅ Accettate {count} richieste di ingresso.',
  'richieste.errorAccepting': '❌ Errore durante l\'accettazione delle richieste.',
  'richieste.accepted39Success': '✅ Accettate {count} richieste da numeri italiani.',
  'richieste.no39Found': 'Nessuna richiesta da un numero italiano trovata.',
  'richieste.invalidInput': 'Risposta non valida. Inserisci un numero oppure 39.',
  'richieste.noBotAdmin': 'Il bot deve essere amministratore del gruppo.',
  'richieste.noAdmin': 'Solo gli amministratori possono gestire le richieste.',
  'richieste.noPending': 'Non ci sono richieste di ingresso in attesa.',
  'richieste.pendingCount': '📥 Ci sono {count} richieste di ingresso in attesa.',
  'richieste.menuFooter': 'Scegli un\'azione per gestire le richieste.',
  'richieste.buttonAcceptAll': 'Accetta tutte',
  'richieste.buttonRejectAll': 'Rifiuta tutte',
  'richieste.buttonAccept39': 'Accetta numeri italiani',
  'richieste.buttonManage': 'Scegli una quantità',
  'richieste.rejectedSuccess': '✅ Rifiutate {count} richieste di ingresso.',
  'richieste.errorRejecting': '❌ Errore durante il rifiuto delle richieste.',
  'richieste.manageCustom': 'Quante richieste vuoi accettare? Comando: {command} accetta <numero>',
  'richieste.manageFooter': 'Seleziona il numero massimo di richieste da accettare.'
}

function t(key, _userId, _groupId, variables = {}) {
  const message = messages[key] ?? key
  return message.replace(/\{(\w+)\}/g, (_, name) =>
    String(variables[name] ?? `{${name}}`)
  )
}

const numeroItaliano = p => String(p.phoneNumber || p.pn || (String(p.jid || '').endsWith('@s.whatsapp.net') ? p.jid : '')).replace(/\D/g, '').startsWith('39')
async function aggiornaInBatch(conn, groupId, jidList, action) {
  for (let i = 0; i < jidList.length; i += 50) {
    await conn.groupRequestParticipantsUpdate(groupId, jidList.slice(i, i + 50), action)
    if (i + 50 < jidList.length) await new Promise(resolve => setTimeout(resolve, 500))
  }
}

async function richieste(m, {
  isAdmin,
  isOwner,
  isROwner,
  isBotAdmin,
  args,
  usedPrefix,
  command
}) {
  if (!m.isGroup) return

  const userId = m.sender
  const groupId = m.chat

  if (!isBotAdmin) {
    return m.reply(
      t(
        'richieste.noBotAdmin',
        userId,
        groupId
      )
    )
  }

  if (!isAdmin && !isOwner && !isROwner) {
    return m.reply(
      t(
        'richieste.noAdmin',
        userId,
        groupId
      )
    )
  }

  const pending =
    await this.groupRequestParticipantsList(groupId)

  if (!pending.length) {
    return m.reply(
      t(
        'richieste.noPending',
        userId,
        groupId
      )
    )
  }

  const azione = String(args[0] || '').toLowerCase()

  if (!azione) {
    return this.sendMessage(
      m.chat,
      {
        text: t(
          'richieste.pendingCount',
          userId,
          groupId,
          { count: pending.length }
        ),
        footer: t(
          'richieste.menuFooter',
          userId,
          groupId
        ),
        buttons: [
          {
            buttonId: `${usedPrefix}${command} accetta`,
            buttonText: {
              displayText: t(
                'richieste.buttonAcceptAll',
                userId,
                groupId
              )
            },
            type: 1
          },
          {
            buttonId: `${usedPrefix}${command} rifiuta`,
            buttonText: {
              displayText: t(
                'richieste.buttonRejectAll',
                userId,
                groupId
              )
            },
            type: 1
          },
          {
            buttonId: `${usedPrefix}${command} accetta39`,
            buttonText: {
              displayText: t(
                'richieste.buttonAccept39',
                userId,
                groupId
              )
            },
            type: 1
          }
        ],
        headerType: 1,
        bottoniVeri: true
      },
      { quoted: m }
    )
  }

  if (azione === 'accetta') {
    if (args[1] !== undefined && !/^\d+$/.test(String(args[1]))) return m.reply(t('richieste.invalidNumber', userId, groupId))
    const numero = parseInt(args[1])
    if (args[1] !== undefined && numero <= 0) return m.reply(t('richieste.invalidNumber', userId, groupId))
    const daAccettare = args[1] === undefined ? pending : pending.slice(0, numero)
    try {
      const jidList = daAccettare.map(p => p.jid).filter(Boolean)
      await aggiornaInBatch(this, groupId, jidList, 'approve')
      return m.reply(t('richieste.acceptedSuccess', userId, groupId, { count: jidList.length }))
    } catch {
      return m.reply(t('richieste.errorAccepting', userId, groupId))
    }
  }

  if (azione === 'rifiuta') {
    try {
      const jidList = pending.map(p => p.jid).filter(Boolean)
      await aggiornaInBatch(this, groupId, jidList, 'reject')
      return m.reply(t('richieste.rejectedSuccess', userId, groupId, { count: jidList.length }))
    } catch {
      return m.reply(t('richieste.errorRejecting', userId, groupId))
    }
  }

  if (azione === 'accetta39') {
    const daAccettare = pending.filter(numeroItaliano)
    if (!daAccettare.length) return m.reply(t('richieste.no39Found', userId, groupId))
    try {
      const jidList = daAccettare.map(p => p.jid).filter(Boolean)
      await aggiornaInBatch(this, groupId, jidList, 'approve')
      return m.reply(t('richieste.accepted39Success', userId, groupId, { count: jidList.length }))
    } catch {
      return m.reply(t('richieste.errorAccepting', userId, groupId))
    }
  }

  if (azione === 'gestisci') {
    return this.sendMessage(m.chat, {
      text: t('richieste.manageCustom', userId, groupId, { command: `${usedPrefix}${command}` }),
      footer: t('richieste.manageFooter', userId, groupId),
      bottoniVeri: true,
      buttons: [10, 50, 100].map(n => ({
        buttonId: `${usedPrefix}${command} accetta ${n}`,
        buttonText: { displayText: String(n) },
        type: 1
      })),
      headerType: 1
    }, { quoted: m })
  }

  return m.reply(t('richieste.invalidInput', userId, groupId))
}

export default definePlugin(richieste, {
  name: 'group-requests',
  command: ['richieste', 'richiesta'],
  category: 'group',
  target: 'group',
  roles: ['admin', 'owner'],
  description: 'Gestisce le richieste di ingresso al gruppo',
  icon: '📥',
  permissions: { roles: ['admin', 'owner'], botAdmin: true }
}, { group: true, botAdmin: true })
