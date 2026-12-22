const CANALE_INVITO = '0029VaZVlJZHwXb8naJBQN0J'
const CANALE_NOME = 'ChatBridge'
let cache = null
let fallitoAt = 0
let promise = null

function codiceInvito() {
  const configurato = String(global.canaleChatBridge || '').trim()
  const codice = configurato.split('/').filter(Boolean).pop()
  return codice && /^[A-Za-z0-9]+$/.test(codice) ? codice : CANALE_INVITO
}

export function resetCanale() {
  cache = null
  fallitoAt = 0
  promise = null
}

export async function risolviCanale(conn) {
  const configurato = String(global.canaleChatBridge || '').trim()
  if (/^\d+@newsletter$/.test(configurato)) return { jid: configurato, nome: String(global.nomebot || CANALE_NOME) }
  if (cache) return cache
  if (Date.now() - fallitoAt < 300000) return null
  if (!conn || typeof conn.newsletterMetadata !== 'function') return null
  if (!promise) {
    promise = (async () => {
      try {
        const meta = await Promise.race([
          conn.newsletterMetadata('invite', codiceInvito()),
          new Promise((resolve, reject) => setTimeout(() => reject(new Error('timeout canale')), 4000))
        ])
        const id = meta?.id || meta?.jid || meta?.newsletterJid
        if (!id) { fallitoAt = Date.now(); return null }
        const jid = String(id).endsWith('@newsletter') ? String(id) : `${id}@newsletter`
        const nome = meta?.name || meta?.thread_metadata?.name?.text || meta?.newsletterName || global.nomebot || CANALE_NOME
        cache = { jid, nome: String(nome) }
        return cache
      } catch {
        fallitoAt = Date.now()
        return null
      } finally {
        promise = null
      }
    })()
  }
  return promise
}

export async function conInoltroCanale(conn, payload) {
  if (!payload || typeof payload !== 'object') return payload
  if (payload.contextInfo?.forwardedNewsletterMessageInfo) return payload
  const canale = await Promise.race([risolviCanale(conn).catch(() => null), new Promise(r => setTimeout(() => r(null), 700))])
  if (!canale) return payload
  return {
    ...payload,
    contextInfo: {
      ...(payload.contextInfo || {}),
      forwardingScore: 1,
      isForwarded: true,
      forwardedNewsletterMessageInfo: {
        newsletterJid: canale.jid,
        newsletterName: canale.nome,
        serverMessageId: 1
      }
    }
  }
}
