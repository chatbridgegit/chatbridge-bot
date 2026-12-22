import { smsg } from './lib/simple.js'
import { format } from 'util'
import { fileURLToPath } from 'url'
import path, { join } from 'path'
import fs from 'fs'
import chalk from 'chalk'
import { messageQueue, commandQueue, mediaQueue } from './lib/queue.js'
import {
  findParticipantByIdentity,
  getGroupAuthorization,
  getAuthorization,
  getIdentityResolver,
  identityMatchesJid,
  participantIdentity,
  recordParticipantMappings,
  enrichIdentityFromParticipants
} from './lib/whatsapp-identity.js'
import { pluginRolesAllowed } from './lib/plugin-registry.js'
import { ensureGroupState, identityKey, markDatabaseDirty } from './lib/group-state.js'
import { recordUnityActivity } from './lib/uc-engine.js'
import { allowsUnverifiedGroupUser, isCompleteGroupMetadata, requiresVerifiedGroupAuthorization } from './lib/group-authorization.js'
import { pluginUi } from './lib/plugin-font.js'

const isNumber = x => typeof x === 'number' && !isNaN(x)
const safeArray = x => Array.isArray(x) ? x : []
const delay = ms => isNumber(ms) && ms > 0 ? new Promise(resolve => setTimeout(resolve, ms)) : null
const storicoComandiSpam = new Map()
const bloccatiSpamComandi = new Map()
const recidiveSpamComandi = new Map()
function spamComandiSevero(chiave) {
  const now = Date.now()
  if (now < (bloccatiSpamComandi.get(chiave) || 0)) return true
  const recenti = (storicoComandiSpam.get(chiave) || []).filter(t => now - t < 3000)
  recenti.push(now)
  storicoComandiSpam.set(chiave, recenti)
  if (recenti.length > 3) {
    const recidive = (recidiveSpamComandi.get(chiave) || []).filter(t => now - t < 10 * 60 * 1000)
    recidive.push(now)
    recidiveSpamComandi.set(chiave, recidive)
    const blocco = recidive.length >= 3 ? 15 * 60 * 1000 : recidive.length === 2 ? 5 * 60 * 1000 : 60 * 1000
    bloccatiSpamComandi.set(chiave, now + blocco)
    storicoComandiSpam.set(chiave, [])
    return true
  }
  return false
}
let permissionPreviewThumbnail
let permissionPreviewLoaded = false

function loadPermissionPreview() {
  if (!permissionPreviewLoaded) {
    permissionPreviewLoaded = true
    try {
      permissionPreviewThumbnail = fs.readFileSync(join(process.cwd(), 'media', 'principale.jpeg'))
    } catch {}
  }
  return permissionPreviewThumbnail
}

async function getPromotionQuote(conn, chatId, actor, target, action) {
  const participant = actor || target || null
  const timestampPart = Date.now().toString(36).toUpperCase().slice(-8).padStart(8, '0')
  const quotedId = `3EB0${timestampPart}${Math.random().toString(36).slice(2, 10).toUpperCase()}`
  const isPromote = action === 'promote'
  const quotedText = isPromote
    ? '🔔 Notifica promozione amministratore'
    : '🔔 Notifica retrocessione amministratore'
  loadPermissionPreview()

  if (permissionPreviewThumbnail && typeof conn?.waUploadToServer === 'function') {
    try {
      const { generateWAMessage } = await import('@itsliaaa/baileys')
      const quoted = await generateWAMessage(chatId, {
        image: permissionPreviewThumbnail,
        caption: quotedText
      }, {
        userJid: conn.user?.jid || conn.user?.id || chatId,
        upload: conn.waUploadToServer.bind(conn)
      })

      quoted.key = {
        ...quoted.key,
        remoteJid: chatId,
        fromMe: false,
        ...(participant ? { participant } : {})
      }
      if (participant) quoted.participant = participant
      return quoted
    } catch (error) {
      console.error('Errore creazione quoted immagine evento', error)
    }
  }

  return {
    key: {
      remoteJid: chatId,
      fromMe: false,
      id: quotedId,
      ...(participant ? { participant } : {})
    },
    message: {
      ...(permissionPreviewThumbnail
        ? {
            imageMessage: {
              mimetype: 'image/jpeg',
              jpegThumbnail: permissionPreviewThumbnail,
              fileLength: permissionPreviewThumbnail.length,
              caption: quotedText
            }
          }
        : {
            extendedTextMessage: {
              text: quotedText
            }
          })
    },
    ...(participant ? { participant } : {}),
    messageTimestamp: Math.floor(Date.now() / 1000)
  }
}

function pluginRoles(plugin) {
  const roles = Array.isArray(plugin?.roles)
    ? plugin.roles
    : Array.isArray(plugin?.permissions?.roles)
      ? plugin.permissions.roles
      : []
  return roles.map(role => String(role).toLowerCase())
}

function explicitRoleNotice(plugin) {
  const roles = pluginRoles(plugin)
  if (plugin?.admin === true) return 'admin'
  if (plugin?.moderator === true) return 'moderator'
  if (!roles.includes('user') && (roles.includes('moderator') || roles.includes('mod'))) return 'moderator'
  if (!roles.includes('user') && roles.includes('admin')) return 'admin'
  return null
}

async function simulateHumanTyping(conn, chatId) {
  if (!conn || !chatId) return
  try {
    await conn.sendPresenceUpdate('composing', chatId)
  } catch (error) {
    console.error('[TYPING] Errore:', error)
  }
}

async function stopTyping(conn, chatId) {
  if (!conn || !chatId) return
  try {
    await conn.sendPresenceUpdate('paused', chatId)
  } catch (error) {
    console.error('[TYPING] Errore stop:', error)
  }
}

global.processedMessages = global.processedMessages || new Set()
global.groupMetaCache = global.groupMetaCache || new Map()
global.kickReasons = global.kickReasons || new Map()

const DUPLICATEWINDOW = 3000
const GROUPMETACACHETTL = 120000
const groupMetaInCorso = new Map()
const lastForcedGroupRefresh = new Map()
const dirname = path.join(path.dirname(fileURLToPath(import.meta.url)), './plugins')

function getRuntimeSystems() {
  if (global.runtimeSystems?.initialized) return global.runtimeSystems

  const manager = global.connectionManager

  const rawRateLimiter = manager?.subsystems?.rateLimiter
  const antiBan = rawRateLimiter
    ? {
        reportError() { rawRateLimiter.reportError() },
        reportSuccess() { rawRateLimiter.reportSuccess() },
        getAdaptiveDelay() { return 0 },
        getStats() { return rawRateLimiter.status || {} }
      }
    : {
        reportError() {},
        reportSuccess() {},
        getAdaptiveDelay() { return 0 },
        getStats() { return {} }
      }

  const rawMetrics = manager?.subsystems?.metrics
  const metricsTimers = new Map()
  const metrics = rawMetrics
    ? {
        startTimer(name) {
          const id = Symbol(name || 'timer')
          metricsTimers.set(id, rawMetrics.startTimer(name || 'unnamed'))
          return id
        },
        endTimer(id) {
          const stopFn = metricsTimers.get(id)
          if (stopFn) { stopFn(); metricsTimers.delete(id) }
        },
        recordMessageSent() { rawMetrics.increment('messages.sent') },
        recordError() { rawMetrics.increment('errors') },
        getReport() { return rawMetrics.snapshot() }
      }
    : {
        startTimer() { return Date.now() },
        endTimer() {},
        recordMessageSent() {},
        recordError() {},
        getReport() { return {} }
      }

  global.runtimeSystems = {
    initialized: true,
    antiBan,
    metrics
  }

  return global.runtimeSystems
}

function selectQueue(m) {
  if (m.isCommand || (typeof m.text === 'string' && (m.text.startsWith('.') || m.text.startsWith('#')))) return commandQueue
  if (m.mtype?.includes('image') || m.mtype?.includes('video')) return messageQueue
  if (m.mtype?.includes('audio') || m.mtype?.includes('document') || m.mtype?.includes('sticker')) return mediaQueue
  return messageQueue
}

function getJidUser(jid) {
  return typeof jid === 'string' ? jid.split('@')[0].split(':')[0] : ''
}

function toReasonString(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function normalizeKickReasonInput(input) {
  if (typeof input === 'string') {
    return {
      type: 'manual',
      reason: input.trim() || 'motivo non specificato',
      details: '',
      source: 'unknown',
      messageId: null,
      rawText: '',
      extra: null
    }
  }

  if (!input || typeof input !== 'object') {
    return {
      type: 'manual',
      reason: 'motivo non specificato',
      details: '',
      source: 'unknown',
      messageId: null,
      rawText: '',
      extra: null
    }
  }

  return {
    type: toReasonString(input.type || 'manual') || 'manual',
    reason: toReasonString(input.reason) || 'motivo non specificato',
    details: toReasonString(input.details),
    source: toReasonString(input.source || 'unknown') || 'unknown',
    messageId: input.messageId || null,
    rawText: toReasonString(input.rawText),
    extra: input.extra ?? null
  }
}

function setKickReason(chatId, userId, input, by = null) {
  if (!chatId || !userId) return false
  const key = `${chatId}:${userId}`
  const normalized = normalizeKickReasonInput(input)

  global.kickReasons.set(key, {
    ...normalized,
    by: by || null,
    at: Date.now()
  })

  setTimeout(() => global.kickReasons.delete(key), 5 * 60 * 1000)
  return true
}

function getKickReason(chatId, userId) {
  if (!chatId || !userId) return null
  return global.kickReasons.get(`${chatId}:${userId}`) || null
}

function deleteKickReason(chatId, userId) {
  if (!chatId || !userId) return false
  return global.kickReasons.delete(`${chatId}:${userId}`)
}

function invalidateGroupMetaCache(chatId, conn = null) {
  if (!chatId) return
  global.groupMetaCache.delete(chatId)
  const decoded = conn?.decodeJid?.(chatId) || chatId
  global.groupCache?.del?.(chatId)
  if (decoded !== chatId) global.groupCache?.del?.(decoded)
}

function hasUsableGroupMetadata(metadata, conn = null, chatId = null) {
  if (!isCompleteGroupMetadata(metadata)) return false
  if (!chatId || typeof metadata.id !== 'string') return false
  const expected = conn?.decodeJid?.(chatId) || chatId
  const actual = conn?.decodeJid?.(metadata.id) || metadata.id
  return actual === expected
}

async function getGroupMetadataCached(conn, chatId, force = false) {
  const cached = global.groupMetaCache.get(chatId)
  if (!force && cached && Date.now() - cached.timestamp < GROUPMETACACHETTL) {
    recordParticipantMappings(getIdentityResolver(conn), cached.data?.participants, 'group-metadata-cache')
    return cached.data
  }
  if (force && cached && hasUsableGroupMetadata(cached.data, conn, chatId) && Date.now() - (lastForcedGroupRefresh.get(chatId) || 0) < 15000) {
    return cached.data
  }
  if (force) {
    if (lastForcedGroupRefresh.size > 1000) lastForcedGroupRefresh.clear()
    lastForcedGroupRefresh.set(chatId, Date.now())
  }
  if (groupMetaInCorso.has(chatId)) return groupMetaInCorso.get(chatId)
  const lavoro = (async () => {
    const metadata = await conn.groupMetadata(chatId).catch(() => null)
    if (hasUsableGroupMetadata(metadata, conn, chatId)) {
      recordParticipantMappings(getIdentityResolver(conn), metadata.participants, 'group-metadata')
      global.groupMetaCache.set(chatId, { data: metadata, timestamp: Date.now() })
      try { global.groupCache?.set?.(chatId, metadata) } catch {}
      return metadata
    }
    return cached?.data || global.groupCache?.get?.(chatId) || null
  })()
  groupMetaInCorso.set(chatId, lavoro)
  try { return await lavoro } finally { groupMetaInCorso.delete(chatId) }
}

function hasAdminRole(participant) {
  const role = typeof participant?.admin === 'string'
    ? participant.admin.toLowerCase()
    : participant?.admin === true
      ? 'admin'
      : ''
  return role === 'admin' || role === 'superadmin' || role === 'owner'
}

function findParticipantByJid(conn, jid, participants, identity = null) {
  const target = identity || participantIdentity({ id: jid })
  return findParticipantByIdentity(target, safeArray(participants), getIdentityResolver(conn))
}

function normalizeGroupParticipants(conn, participants) {
  return safeArray(participants).map(participant => {
    const source = typeof participant === 'string' ? { id: participant } : (participant || {})
    const rawId = source.id || source.jid || source.phoneNumber || source.pn || source.lid || ''
    const normalizedId = typeof rawId === 'string' && conn.decodeJid ? conn.decodeJid(rawId) : rawId
    return {
      ...source,
      id: normalizedId || rawId,
      jid: source.jid || normalizedId || rawId
    }
  })
}

function getGroupRoleState(conn, message, metadata, resolver, groupState) {
  const participants = safeArray(metadata?.participants)
  const normalizedParticipants = normalizeGroupParticipants(conn, participants)
  const metadataTimestamp = global.groupMetaCache.get(message.chat)?.timestamp
  const metadataAge = Number.isFinite(metadataTimestamp) ? Date.now() - metadataTimestamp : Infinity
  const senderAuthorization = getGroupAuthorization(
    message.identity,
    normalizedParticipants,
    resolver,
    {
      metadataAvailable: hasUsableGroupMetadata(metadata, conn, message.chat),
      metadataAge
    }
  )
  const participantUser = senderAuthorization.present
    ? findParticipantByJid(conn, message.sender, normalizedParticipants, message.identity)
    : null
  const bot = findParticipantByJid(conn, conn.user?.jid || conn.user?.id, normalizedParticipants)
  const configuredModerators = safeArray(groupState?.moderators)
  const isConfiguredModerator = senderAuthorization.present && configuredModerators.some(jid => identityMatchesJid(message.identity, jid, resolver))

  return {
    participants,
    normalizedParticipants,
    participantUser,
    bot,
    senderAuthorization,
    isRAdmin: senderAuthorization.isGroupOwner,
    isAdmin: senderAuthorization.isAdmin,
    isBotAdmin: senderAuthorization.verified && hasAdminRole(bot),
    isConfiguredModerator
  }
}

function isSuspiciousText(text) {
  if (typeof text !== 'string') return false
  if (text.length > 12000) return true
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text)) return true
  if (/(.)\1{150,}/s.test(text)) return true
  return false
}

function sanitizeText(text) {
  if (typeof text !== 'string') return ''
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
}

function commandNameFromText(text) {
  if (typeof text !== 'string' || !global.prefix) return ''
  global.prefix.lastIndex = 0
  const match = global.prefix.exec(text)
  if (!match) return ''
  return text.slice(match[0].length).trim().split(/\s+/)[0]?.toLowerCase() || ''
}

function isFastCommandText(text) {
  const command = commandNameFromText(text)
  return command === 'ping' || command === 'ds' || command.includes('menu')
}

function isKnownCommandText(text, activePlugins) {
  const command = commandNameFromText(text)
  if (!command) return false
  return activePlugins.some(([, plugin]) => {
    const declared = plugin?.command
    if (typeof declared === 'string') return declared.toLowerCase() === command
    if (declared instanceof RegExp) {
      declared.lastIndex = 0
      return declared.test(command)
    }
    if (Array.isArray(declared)) return declared.some(cmd => {
      if (cmd instanceof RegExp) {
        cmd.lastIndex = 0
        return cmd.test(command)
      }
      return String(cmd).toLowerCase() === command
    })
    return false
  })
}

async function safeReply(conn, m, text) {
  if (!text) return
  const systems = getRuntimeSystems()
  const adaptiveDelay = Number(systems.antiBan.getAdaptiveDelay?.() || 0)
  if (adaptiveDelay > 0) await delay(adaptiveDelay)

  try {
    const result = await conn.sendMessage(m.chat, { text }, { quoted: m })
    systems.antiBan.reportSuccess?.()
    systems.metrics.recordMessageSent?.()
    return result
  } catch (error) {
    systems.antiBan.reportError?.(error, { context: 'safeReply' })
    systems.metrics.recordError?.(error?.message || 'safeReplyError')
    throw error
  }
}

export async function handler(chatUpdate) {
  const systems = getRuntimeSystems()
  const opts = global.opts || {}
  if (!global.db?.data) await global.loadDatabase?.().catch(() => {})
  if (!global.db?.data) return
    if (!global.db.data.stats) global.db.data.stats = {}
    const stats = global.db.data.stats
    if (!stats.commands || typeof stats.commands !== 'object' || Array.isArray(stats.commands)) stats.commands = {}
  const activePlugins = Object.entries(global.plugins || {}).filter(([, plugin]) => plugin && !plugin.disabled)

  this.msgqueque = this.msgqueque || []
  if (!chatUpdate?.messages?.length) return
  if (chatUpdate.type && chatUpdate.type !== 'notify') return

  try {
    this.pushMessage(chatUpdate.messages).catch(console.error)

    for (let rawMessage of safeArray(chatUpdate.messages)) {
      if (!rawMessage?.key?.id) continue

      const msgId = rawMessage.key.id
      const processedKey = `${rawMessage.key.remoteJid || ''}|${rawMessage.key.participant || ''}|${msgId}`
      if (global.processedMessages.has(processedKey)) continue
      global.processedMessages.add(processedKey)
      setTimeout(() => global.processedMessages.delete(processedKey), DUPLICATEWINDOW)

      if (global.db.data == null) await global.loadDatabase()

      let m = smsg(this, rawMessage, rawMessage)
      if (!m) continue

      if (typeof m.text !== 'string') m.text = ''
      if (m.isAuthenticatedSelf === true || opts['self']) continue
      if (isSuspiciousText(m.text)) continue
      m.text = sanitizeText(m.text)

      for (const [name, plugin] of activePlugins) {
        const filename = join(dirname, name)
        if (typeof plugin?.all === 'function') {
          try {
            await plugin.all.call(this, m, chatUpdate, { dirname, filename })
          } catch (e) {
            console.error('Errore in plugin.all', name, e)
            systems.metrics.recordError?.(`pluginAll:${name}`)
          }
        }
      }

      if (m.commandBlocked) continue

      const queue = selectQueue(m)
      const eseguiMessaggio = async () => {
        const timerId = systems.metrics.startTimer?.('processMessage')
        try {
          const adaptiveDelay = Number(systems.antiBan.getAdaptiveDelay?.() || 0)
          if (adaptiveDelay > 0) await delay(adaptiveDelay)

          await processMessage.call(this, m, chatUpdate, stats, activePlugins, systems)
          systems.antiBan.reportSuccess?.()
        } catch (error) {
          systems.antiBan.reportError?.(error, { context: 'messageProcess', messageId: msgId, chat: m.chat })
          systems.metrics.recordError?.(error?.message || 'processError')
          if (error?.message !== 'timeout') console.error('Errore processamento messaggio', msgId, error.message)
        } finally {
          systems.metrics.endTimer?.(timerId)
        }
      }
      const gestisciErroreCoda = async err => {
        systems.antiBan.reportError?.(err, { context: 'queueAdd' })
        systems.metrics.recordError?.(err?.message || 'queueError')
        if (err.message !== 'timeout') console.error('Errore coda', err)
      }
      if (isFastCommandText(m.text)) await eseguiMessaggio().catch(gestisciErroreCoda)
      else await queue.add(eseguiMessaggio, { timeout: 120000 }).catch(gestisciErroreCoda)
    }
  } catch (error) {
    systems.antiBan.reportError?.(error, { context: 'handlerRoot' })
    systems.metrics.recordError?.(error?.message || 'handlerRootError')
    console.error(error)
  }
}

async function processMessage(m, chatUpdate, stats, activePlugins, systems) {
  const opts = global.opts || {}
  const botJid = this.user?.jid || this.user?.id || 'bot'
  try {
    m.exp = 0

    try {
      let user = global.db.data.users[m.sender]
      if (!user || typeof user !== 'object' || Array.isArray(user)) global.db.data.users[m.sender] = user = {}
      if (user) {
        if (!isNumber(user.messaggi)) user.messaggi = 0
        if (!isNumber(user.blasphemy)) user.blasphemy = 0
        if (!isNumber(user.exp)) user.exp = 0
        if (!isNumber(user.warn)) user.warn = 0
        if (!isNumber(user.comandi)) user.comandi = 0
        if (!isNumber(user.joincount)) user.joincount = 2
        if (!('premium' in user)) user.premium = false
        if (!isNumber(user.premiumDate)) user.premiumDate = -1
        if (!('name' in user)) user.name = m.name
        if (!('muto' in user)) user.muto = false
        if (!isNumber(user.level)) user.level = 0
        if (!isNumber(user.premiumTime)) user.premiumTime = 0
      } else global.db.data.users[m.sender] = {
        messaggi: 0,
        blasphemy: 0,
        exp: 0,
        warn: 0,
        comandi: 0,
        joincount: 2,
        premium: false,
        premiumDate: -1,
        premiumTime: 0,
        level: 0,
        name: m.name,
        muto: false
      }

      let chat = global.db.data.chats[m.chat]
      if (!chat || typeof chat !== 'object' || Array.isArray(chat)) global.db.data.chats[m.chat] = {}
      chat = global.db.data.chats[m.chat]

      if (!('isBanned' in chat)) chat.isBanned = false
      if (!('detect' in chat)) chat.detect = true
      if (!('delete' in chat)) chat.delete = false
      if (!('antiLink' in chat)) chat.antiLink = true
      if (!('antiTraba' in chat)) chat.antiTraba = true
      if (!('antispia' in chat)) chat.antispia = true
      if (!('antioneview' in chat)) chat.antioneview = true
      if (!('modlog' in chat)) chat.modlog = true
      if (!('modlogSpam' in chat)) chat.modlogSpam = true
      if (!('modlogAntilink' in chat)) chat.modlogAntilink = true
      if (!('modlogAntitraba' in chat)) chat.modlogAntitraba = true
      if (!('modlogKick' in chat)) chat.modlogKick = true
      if (!('modlogBan' in chat)) chat.modlogBan = true
      if (!('modlogManual' in chat)) chat.modlogManual = true
      if (!('modlogUnknown' in chat)) chat.modlogUnknown = true
      if (!isNumber(chat.expired)) chat.expired = 0
      if (!isNumber(chat.messaggi)) chat.messaggi = 0
       if (!('name' in chat) || !chat.name || typeof chat.name === 'object') {
         chat.name = await Promise.resolve(this.getName(m.chat)).catch(() => m.chat)
       }
      if (!('antispamcomandi' in chat)) chat.antispamcomandi = false
      if (!('welcome' in chat)) chat.welcome = true
      if (!('bye' in chat)) chat.bye = 'welcome' in chat ? !!chat.welcome : true
       if (m.isGroup) ensureGroupState(chat)

      let settings = global.db.data.settings[botJid]
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) global.db.data.settings[botJid] = settings = {}
      if (settings) {
        if (!('self' in settings)) settings.self = false
        if (!('autoread' in settings)) settings.autoread = false
        if (!('restrict' in settings)) settings.restrict = true
        if (!('antiCall' in settings)) settings.antiCall = false
        if (!('sologruppo' in settings)) settings.sologruppo = false
      } else global.db.data.settings[botJid] = {
        self: false,
        autoread: false,
        restrict: true,
        antiCall: false,
        sologruppo: false
      }
    } catch (e) {
      console.error(e)
      systems.metrics.recordError?.(e?.message || 'dbInitError')
    }

    if (opts['nyimak']) return
    if (m.isAuthenticatedSelf === true || opts['self']) return
    if (opts['pconly'] && m.chat.endsWith('g.us')) return
    if (opts['gconly'] && !m.chat.endsWith('g.us')) return
    if (global.db.data.settings?.[botJid]?.sologruppo && !m.isGroup) return

        if (typeof m.text !== 'string') m.text = ''
    m.text = sanitizeText(m.text)

    let authorization = getAuthorization(m.identity, this, m.isAuthenticatedSelf)
    let { resolver, isROwner, isOwner: isOwner2, isMods } = authorization
    const isConfiguredPrem = safeArray(global.prems).some(entry => identityMatchesJid(m.identity, entry, resolver))
    const isPrems = isROwner || isOwner2 || isMods || isConfiguredPrem || (global.db.data.users[m.sender]?.premiumTime > 0)

    if (opts['queque'] && m.text && !isMods && !isPrems) {
      let queque = this.msgqueque
      let time = 5000
      const previousID = queque[queque.length - 1]
      queque.push(m.id || m.key.id)
      const interval = setInterval(async function () {
        if (queque.indexOf(previousID) === -1) {
          clearInterval(interval)
          await delay(time)
        }
      }, time)
    }

    if (m.isGroup) {
      const groupState = ensureGroupState(global.db.data.chats[m.chat])
      const activityKey = identityKey(m.senderPn || m.identity?.pn || m.sender)
      if (activityKey) groupState.memberActivity[activityKey] = Date.now()
      markDatabaseDirty()
    }

    m.exp += Math.ceil(Math.random() * 10)
    let usedPrefix

    let user = global.db.data?.users?.[m.sender]
    let groupMetadata
    const isGroupChat = m.isGroup || String(m.chat || '').endsWith('@g.us')
    if (isGroupChat) groupMetadata = await getGroupMetadataCached(this, m.chat)

    const groupState = m.isGroup ? ensureGroupState(global.db.data.chats[m.chat]) : null
    let participants = isGroupChat ? safeArray(groupMetadata?.participants) : []
    let normalizedParticipants = isGroupChat ? normalizeGroupParticipants(this, participants) : []
    if (isGroupChat) {
      enrichIdentityFromParticipants(m.identity, participants, resolver)
      if (m.identity?.pn) { m.senderPn = m.identity.pn; m.sender = m.identity.pn }
      authorization = getAuthorization(m.identity, this, m.isAuthenticatedSelf)
      ;({ resolver, isROwner, isOwner: isOwner2, isMods } = authorization)
    }
    let participantUser = isGroupChat ? findParticipantByJid(this, m.sender, normalizedParticipants, m.identity) : {}
    let bot = isGroupChat ? findParticipantByJid(this, botJid, normalizedParticipants) : {}
    const initialMetadataTimestamp = global.groupMetaCache.get(m.chat)?.timestamp
    let senderAuthorization = isGroupChat
      ? getGroupAuthorization(m.identity, normalizedParticipants, resolver, {
        metadataAvailable: hasUsableGroupMetadata(groupMetadata, this, m.chat),
        metadataAge: Number.isFinite(initialMetadataTimestamp) ? Date.now() - initialMetadataTimestamp : Infinity
      })
      : null
    let isRAdmin = senderAuthorization?.isGroupOwner || false
    let isAdmin = senderAuthorization?.isAdmin || false
    let isBotAdmin = isGroupChat && senderAuthorization?.verified && hasAdminRole(bot)
    let isConfiguredModerator = isGroupChat && senderAuthorization?.present && safeArray(groupState?.moderators).some(jid => identityMatchesJid(m.identity, jid, resolver))
    let isModerator = isAdmin || isOwner2 || isMods || isConfiguredModerator

    if (isGroupChat && (
      !participantUser || !Object.keys(participantUser).length ||
      !bot || !Object.keys(bot).length ||
      !senderAuthorization?.verified || !senderAuthorization?.present
    )) {
      const freshMetadata = await getGroupMetadataCached(this, m.chat, true)
      const freshParticipants = safeArray(freshMetadata?.participants)
      if (hasUsableGroupMetadata(freshMetadata, this, m.chat)) {
        groupMetadata = freshMetadata
        participants = freshParticipants
        normalizedParticipants = normalizeGroupParticipants(this, freshParticipants)
        enrichIdentityFromParticipants(m.identity, freshParticipants, resolver)
        if (m.identity?.pn) { m.senderPn = m.identity.pn; m.sender = m.identity.pn }
        authorization = getAuthorization(m.identity, this, m.isAuthenticatedSelf)
        ;({ resolver, isROwner, isOwner: isOwner2, isMods } = authorization)
        participantUser = findParticipantByJid(this, m.sender, normalizedParticipants, m.identity)
        bot = findParticipantByJid(this, botJid, normalizedParticipants)
        senderAuthorization = getGroupAuthorization(m.identity, normalizedParticipants, resolver, {
          metadataAvailable: true,
          metadataAge: 0
        })
        isRAdmin = senderAuthorization.isGroupOwner
        isAdmin = senderAuthorization.isAdmin
        isBotAdmin = senderAuthorization.verified && hasAdminRole(bot)
        isConfiguredModerator = senderAuthorization.present && safeArray(groupState?.moderators).some(jid => identityMatchesJid(m.identity, jid, resolver))
        isModerator = isAdmin || isOwner2 || isMods || isConfiguredModerator
      }
    }

    const privilegedSender = isROwner || isOwner2 || isMods || isAdmin || isConfiguredModerator
    const senderKey = identityKey(m.senderPn || m.identity?.pn || m.sender)

    const legacyMuted = global.db.data.users[m.sender]?.muto === true ||
      (typeof global.db.data.users[m.sender]?.muto === 'object' && global.db.data.users[m.sender].muto?.[m.chat])
    const mutedSender = !!(groupState?.mutedUsers?.[senderKey] || legacyMuted)

    if (m.isGroup && mutedSender && !privilegedSender) {
      if (isBotAdmin) {
        await this.sendMessage(m.chat, {
          delete: {
            remoteJid: m.chat,
            fromMe: !!m.key.fromMe,
            id: m.key.id,
            participant: m.key.participant || m.sender
          }
        }).catch(() => {})
      }
      return
    }

    if (m.isGroup && !privilegedSender) {
      const normalizedText = String(m.text || '').toLocaleLowerCase('it-IT')
      const bannedWord = safeArray(groupState?.bannedWords).find(word => {
        const normalizedWord = String(word || '').trim().toLocaleLowerCase('it-IT')
        if (!normalizedWord) return false
        const escaped = normalizedWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'iu').test(normalizedText)
      })

      if (bannedWord) {
        if (isBotAdmin) {
          await this.sendMessage(m.chat, {
            delete: {
              remoteJid: m.chat,
              fromMe: !!m.key.fromMe,
              id: m.key.id,
              participant: m.key.participant || m.sender
            }
          }).catch(() => {})
        }
        return
      }
    }

    if (m.commandBlocked) return

    for (const [name, plugin] of activePlugins) {
      const filename = join(dirname, name)
      if (!opts['restrict'] && plugin?.tags?.includes('admin')) continue
      if (typeof plugin?.before === 'function') {
        try {
          const shouldContinue = await plugin.before.call(this, m, {
            conn: this,
            participants: normalizedParticipants,
            groupMetadata,
            user: participantUser,
            bot,
            isROwner,
            isOwner: isOwner2,
            isRAdmin,
            isGroupOwner: senderAuthorization?.isGroupOwner || false,
            isAdmin,
            isBotAdmin,
            isModerator,
            isPrems,
            chatUpdate,
            dirname,
            filename,
            setKickReason
          })
          if (shouldContinue) {
            if (m.commandBlocked) break
            continue
          }
        } catch (e) {
          console.error('Errore in plugin.before', name, e)
          systems.metrics.recordError?.(`pluginBefore:${name}`)
        }
      }
    }

    if (m.commandBlocked) return
    if (m.isGroup && !privilegedSender && global.db.data.chats[m.chat]?.antispamcomandi === true && !['tocca', 'rispondicrazy', 'votaimpostore'].includes(commandNameFromText(m.text)) && isKnownCommandText(m.text, activePlugins)) {
      if (spamComandiSevero(m.chat + '|' + (senderKey || m.sender))) return
    }
    if (m.isBaileys) return
    if (!user || typeof user !== 'object') {
      user = global.db.data.users[m.sender] = { messaggi: 0, exp: 0, warn: 0, comandi: 0, level: 0, premiumTime: 0, name: m.name, muto: false }
    }

    for (const [name, plugin] of activePlugins) {
      const filename = join(dirname, name)
      if (!opts['restrict'] && plugin?.tags?.includes('admin')) continue

      const str2Regex = str => str.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&')
      let prefix = plugin.customPrefix ? plugin.customPrefix : this.prefix ? this.prefix : global.prefix
      if (prefix instanceof RegExp) prefix.lastIndex = 0
      let match = prefix instanceof RegExp
        ? prefix.exec(m.text)
        : Array.isArray(prefix)
          ? prefix.map(p => {
              let re = p instanceof RegExp ? p : new RegExp(str2Regex(p))
              re.lastIndex = 0
              return [re.exec(m.text), re]
            }).find(p => p[0])
          : typeof prefix === 'string'
            ? [new RegExp(str2Regex(prefix)).exec(m.text), new RegExp(str2Regex(prefix))]
            : [new RegExp().exec(m.text), new RegExp()]

      if (Array.isArray(match)) {
        if (!match[0]) continue
        match = match[0]
      }

      if (typeof plugin !== 'function') continue
      if (!match) continue

      usedPrefix = match[0]
      let noPrefix = m.text.replace(usedPrefix, '')
      let [command, ...args] = noPrefix.trim().split(/\s+/).filter(v => v)
      args = noPrefix.trim().split(/\s+/).slice(1)
      let text = sanitizeText(args.join(' ')).slice(0, 4096)
      command = (command || '').toLowerCase()

      let fail = typeof plugin.fail === 'function' ? plugin.fail : global.dfail

      let isAccept = plugin.command instanceof RegExp
        ? (plugin.command.lastIndex = 0, plugin.command.test(command))
        : Array.isArray(plugin.command)
          ? plugin.command.some(cmd => cmd instanceof RegExp ? (cmd.lastIndex = 0, cmd.test(command)) : cmd === command)
          : typeof plugin.command === 'string'
            ? plugin.command === command
            : false

      if (!isAccept) continue

      const ruoliDichiarati = pluginRoles(plugin)
      const soloRuoloGlobale = !plugin.admin && !plugin.moderator && !plugin.botAdmin &&
        ((isROwner || isOwner2) && (plugin.owner || plugin.rowner || (ruoliDichiarati.length && ruoliDichiarati.every(r => r === 'owner'))) ||
         isMods && (plugin.mods || (ruoliDichiarati.length && ruoliDichiarati.every(r => r === 'mod' || r === 'moderator'))))
      const requiresGroupAuthorization = isGroupChat && !soloRuoloGlobale && requiresVerifiedGroupAuthorization(plugin)
      if (requiresGroupAuthorization) {
        const freshMetadata = await getGroupMetadataCached(this, m.chat, true)
        const roleState = getGroupRoleState(this, m, freshMetadata, resolver, groupState)
        groupMetadata = freshMetadata
        participants = roleState.participants
        normalizedParticipants = roleState.normalizedParticipants
        participantUser = roleState.participantUser
        bot = roleState.bot
        senderAuthorization = roleState.senderAuthorization
        isRAdmin = roleState.isRAdmin
        isAdmin = roleState.isAdmin
        isBotAdmin = roleState.isBotAdmin
        isConfiguredModerator = roleState.isConfiguredModerator
        isModerator = isAdmin || isOwner2 || isMods || isConfiguredModerator
      }

      if (requiresGroupAuthorization && !allowsUnverifiedGroupUser(plugin) && (!senderAuthorization?.verified || !senderAuthorization.present)) {
        await fail(explicitRoleNotice(plugin) || 'moderator', m, this)
        break
      }

      m.plugin = name

      if (m.chat in global.db.data.chats || m.sender in global.db.data.users) {
        let chat = global.db.data.chats[m.chat]
        let userDb = global.db.data.users[m.sender]
        const isChatUnban = command === 'unbanchat' || name === 'owner/unbanchat.js' || plugin?.name === 'owner-unbanchat'
        if (chat?.isBanned && !isChatUnban) return
        if (!['owner-unbanuser.js', 'owner/unbanuser.js'].includes(name) && userDb?.banned) return
      }

      let chatDb = global.db.data.chats[m.chat]
      const adminMode = [true, 1, '1', 'true', 'on'].includes(chatDb?.soloadmin)
      let mystica = plugin.botAdmin || plugin.admin || plugin.group || plugin.command

      const hasSoloAdminAccess = isOwner2 || isROwner || isMods || isConfiguredModerator || isAdmin
      if (adminMode && isGroupChat && !hasSoloAdminAccess && mystica) {
        const roleNotice = explicitRoleNotice(plugin)
        if (roleNotice) await fail(roleNotice, m, this)
        break
      }

      if (plugin.rowner && plugin.owner && !isROwner && !isOwner2) {
        await fail('owner', m, this)
        break
      }
      if (plugin.rowner && !isROwner) {
        await fail('rowner', m, this)
        break
      }
      if (plugin.owner && !isOwner2) {
        await fail('owner', m, this)
        break
      }
      if (plugin.mods && !isMods) {
        await fail('mods', m, this)
        break
      }
      if (plugin.premium && !isPrems) {
        await fail('premium', m, this)
        break
      }
      if (plugin.group && !m.isGroup) {
        await fail('group', m, this)
        break
      }
      if (plugin.botAdmin && !isBotAdmin) {
        await fail('botAdmin', m, this)
        break
      }
      if (plugin.private && m.isGroup) {
        await fail('private', m, this)
        break
      }
      if (plugin.register === true && user?.registered === false) {
        await fail('unreg', m, this)
        break
      }

      const hasCustomModeratorRole = m.isGroup
        ? isOwner2 || isROwner || isMods || isConfiguredModerator
        : false

      const canUseModeratorCommand = isModerator || hasCustomModeratorRole

      if (plugin.admin || plugin.moderator) {
        if (!canUseModeratorCommand) {
          await fail(plugin.admin && !plugin.moderator ? 'admin' : 'moderator', m, this)
          break
        }
      }

      const declaredRoles = Array.isArray(plugin.roles)
        ? plugin.roles
        : Array.isArray(plugin.permissions?.roles)
          ? plugin.permissions.roles
          : []

      if (declaredRoles.length && !pluginRolesAllowed(declaredRoles, {
        isROwner,
        isOwner: isOwner2,
        isMods,
        isAdmin: isAdmin || isOwner2 || isROwner,
        isModerator
      })) {
        const denialType = declaredRoles.length === 1 && declaredRoles.includes('owner')
          ? 'owner'
          : declaredRoles.includes('admin') && !declaredRoles.includes('mod')
            ? 'admin'
            : 'moderator'
        await fail(denialType, m, this)
        break
      }

      m.isCommand = true
      user.comandi = (isNumber(user.comandi) ? user.comandi : 0) + 1
      stats.commands[command] = (isNumber(stats.commands[command]) ? stats.commands[command] : 0) + 1
      let xp = 'exp' in plugin ? parseInt(plugin.exp) : 17
      if (xp > 2000) {
        await safeReply(this, m, 'Exp limit')
        break
      }
      m.exp += xp
      if ((plugin.level || 0) > (user?.level || 0)) {
        await safeReply(this, m, 'livello troppo basso')
        break
      }

      let extra = {
        match,
        usedPrefix,
        noPrefix,
        args,
        command,
        text,
        conn: this,
        normalizedParticipants,
        participants,
        groupMetadata,
        user: participantUser,
        bot,
        isROwner,
        isOwner: isOwner2,
         isRAdmin,
          isGroupOwner: senderAuthorization?.isGroupOwner || false,
         isAdmin,
         isBotAdmin,
         isModerator,
         isGroupModerator: isConfiguredModerator,
         isConfiguredModerator,
         isPrems,
         chatUpdate,
         groupState,
        dirname,
        filename,
        mentionedJid: safeArray(m.mentionedJid),
        setKickReason
      }

      const comandoRapido = command === 'ping' || command === 'ds' || command.includes('menu')
      let typingStarted = false
      try {
        if (!comandoRapido) {
          typingStarted = true
          await simulateHumanTyping(this, m.chat)
        }

        const pluginTimer = systems.metrics.startTimer?.(`plugin:${name}`)
        await plugin.call(this, m, extra)
        systems.metrics.endTimer?.(pluginTimer)

        systems.antiBan.reportSuccess?.()
      } catch (e) {
        m.error = e
        systems.antiBan.reportError?.(e, { context: 'pluginCall', plugin: name, command })
        systems.metrics.recordError?.(e?.message || `pluginCall:${name}`)
        console.error(e)
        if (e) {
          let textErr = plugin?.target === 'group' || !(isOwner2 || isROwner)
            ? '⚠️ Operazione non riuscita. Riprova tra poco.'
            : format(e)
          if (plugin?.target !== 'group' && (isOwner2 || isROwner)) {
            for (let key of Object.values(global.APIKeys || {})) {
              if (typeof key === 'string' && key.length >= 4) textErr = textErr.split(key).join('HIDDEN')
            }
          }
          textErr = sanitizeText(textErr.slice(0, 3000))
          await safeReply(this, m, textErr).catch(() => {})
        }
      } finally {
        if (typingStarted) await stopTyping(this, m.chat)

        if (typeof plugin.after === 'function') {
          try {
            await plugin.after.call(this, m, extra)
          } catch (e) {
            console.error('Errore in plugin.after', name, e)
            systems.metrics.recordError?.(`pluginAfter:${name}`)
          }
        }
      }
      break
    }
  } catch (e) {
    console.error(e)
    systems.antiBan.reportError?.(e, { context: 'processMessageRoot' })
    systems.metrics.recordError?.(e?.message || 'processMessageRoot')
  } finally {
    if (opts['queque'] && m.text) {
      const quequeIndex = this.msgqueque.indexOf(m.id || m.key.id)
      if (quequeIndex !== -1) this.msgqueque.splice(quequeIndex, 1)
    }

    if (m?.sender) {
      let user = global.db.data.users[m.sender]
      let chat = global.db.data.chats[m.chat]

      if (user) {
        recordUnityActivity(m.sender)
        user.exp += m.exp || 0
        user.messaggi += 1
      }
      if (chat) chat.messaggi += 1
    }

    if (m?.plugin) {
      let now = new Date()
      if (!stats[m.plugin]) stats[m.plugin] = { total: 0, success: 0, last: 0, lastSuccess: 0 }
      const stat = stats[m.plugin]
      stat.total += 1
      stat.last = now
      if (!m.error) {
        stat.success += 1
        stat.lastSuccess = now
      }
    }

    const sysStats = systems.antiBan.getStats?.() || {}
    global.db.data.system = global.db.data.system || {}
    global.db.data.system.metrics = systems.metrics.getReport?.()
    global.db.data.system.antiBan = sysStats

    if (typeof global.markDbDirty === 'function') global.markDbDirty()

    try {
      if (!opts['noprint']) {
        const print = (await import('./lib/print.js')).default
        if (typeof print === 'function') print(m, this)
      }
    } catch (e) {
      console.log(m, m.quoted, e)
    }

    if (opts['autoread']) await this.readMessages([m.key]).catch(() => {})
  }
}

function getEventActor(update, fallback = null) {
  const candidates = [
    update?.author,
    update?.authorPn,
    update?.participant,
    update?.actor,
    update?.sender,
    fallback
  ]

  for (const candidate of candidates) {
    const value = typeof candidate === 'string'
      ? candidate
      : candidate?.phoneNumber || candidate?.pn || candidate?.participantPn || candidate?.jid || candidate?.id || candidate?.lid
    if (typeof value === 'string' && value.length) return value
  }
  return null
}

function nativeMentionJid(conn, jid, participants = []) {
  if (!jid || typeof jid !== 'string') return null
  const decoded = conn.decodeJid ? conn.decodeJid(jid) : jid
  const match = findParticipantByIdentity(participantIdentity({ id: decoded }), safeArray(participants), getIdentityResolver(conn))
  const candidato = match?.id || match?.jid || decoded
  if (typeof candidato !== 'string') return null
  const pulito = conn.decodeJid ? conn.decodeJid(candidato) : candidato
  return pulito.endsWith('@lid') || pulito.endsWith('@s.whatsapp.net') ? pulito : null
}
export async function participantsUpdate(update) {
  const systems = getRuntimeSystems()
  const opts = global.opts || {}
  if (opts['self']) return
  if (this.isInit) return
  if (!global.db?.data) await global.loadDatabase?.().catch(() => {})
  if (!global.db?.data) return

  const id = update?.id
  const participantEntries = safeArray(update?.participants).map(participant => (
    typeof participant === 'string' ? { id: participant } : (participant || {})
  ))
  const rawParticipants = participantEntries
    .map(participant => participant.id || participant.jid || participant.phoneNumber || participant.pn || participant.lid)
    .filter(value => typeof value === 'string' && value)
  const action = update?.action
  const eventAuthor = getEventActor(update)

  if (!id || !rawParticipants.length || !action) return

  invalidateGroupMetaCache(id, this)

  let chat = global.db.data.chats[id]
  if (!chat || typeof chat !== 'object' || Array.isArray(chat)) global.db.data.chats[id] = {}
  chat = global.db.data.chats[id]

  if (!('welcome' in chat)) chat.welcome = true
  if (!('bye' in chat)) chat.bye = true
  if (!('modlog' in chat)) chat.modlog = true
  if (!('modlogSpam' in chat)) chat.modlogSpam = true
  if (!('modlogAntilink' in chat)) chat.modlogAntilink = true
  if (!('modlogAntitraba' in chat)) chat.modlogAntitraba = true
  if (!('modlogKick' in chat)) chat.modlogKick = true
  if (!('modlogBan' in chat)) chat.modlogBan = true
  if (!('modlogManual' in chat)) chat.modlogManual = true
  if (!('modlogUnknown' in chat)) chat.modlogUnknown = true

  const groupMetadata = await this.groupMetadata(id).catch(() => this.chats[id]?.metadata || {})
  const groupName = groupMetadata?.subject || await this.getName(id)
  const groupParticipants = safeArray(groupMetadata?.participants)

  if ((action === 'remove' || action === 'promote' || action === 'demote') && rawParticipants.length > 3) {
    let targets = [...new Set(rawParticipants)]
    if (action === 'remove') {
      targets = targets.filter(participant => !getKickReason(id, participant))
      for (const participant of rawParticipants) deleteKickReason(id, participant)
      if (!chat.bye || !targets.length) return
    }
    const mentionJids = []
    for (const participant of targets.slice(0, 20)) {
      const mentionJid = nativeMentionJid(this, participant, groupParticipants)
      if (mentionJid && !mentionJids.includes(mentionJid)) mentionJids.push(mentionJid)
    }
    const tags = mentionJids.map(user => `@${getJidUser(user)}`).join(' ')
    const extra = targets.length > mentionJids.length ? ` e altri ${targets.length - mentionJids.length}` : ''
    const title = action === 'remove' ? '👋 Uscita dal gruppo' : action === 'promote' ? '⬆️ Promozione amministratore' : '⬇️ Retrocessione amministratore'
    const text = pluginUi.box(title, [
      pluginUi.row('👥', 'Gruppo:', groupName),
      pluginUi.rawRow('👤', sanitizeText(`${tags}${extra}`))
    ])
    await this.sendMessage(id, { text, mentions: mentionJids }).catch(error => {
      systems.antiBan.reportError?.(error, { context: `participantsUpdate:${action}` })
      systems.metrics.recordError?.(error?.message || `participantsUpdate:${action}`)
    })
    return
  }

  switch (action) {
case 'add': {
  if (!chat.welcome) break

  const mentionJids = []
  for (const participant of [...new Set(rawParticipants)]) {
    const normalized = nativeMentionJid(this, participant, groupParticipants)
    if (normalized && !mentionJids.includes(normalized)) mentionJids.push(normalized)
  }

  if (!mentionJids.length) break

  const tags = mentionJids.map(user => `@${getJidUser(user) || 'sconosciuto'}`).join(' ')
  const welcomeText = (chat.sWelcome || 'Benvenut^ @user in @group')
    .replace(/@subject/g, groupName)
    .replace(/@group/g, groupName)
    .replace(/@desc/g, groupMetadata?.desc?.toString() || 'Nessuna descrizione disponibile')
    .replace(/@user/g, tags)

   const text = pluginUi.box('👋 Benvenuto', [
     pluginUi.row('👤', 'Utente:', tags),
     pluginUi.row('👥', 'Gruppo:', groupName),
     pluginUi.rawRow('💬', sanitizeText(welcomeText))
   ])

if (chat.sWelcomeMedia && chat.sWelcomeMediaType) {
  const fs = await import('fs')
  const mediaPath = chat.sWelcomeMedia
  const mediaType = chat.sWelcomeMediaType
  const isGif = chat.sWelcomeIsGif || false

  if (fs.existsSync(mediaPath)) {
    const buffer = fs.readFileSync(mediaPath)

    if (mediaType === 'image') {
      await this.sendMessage(id, {
        image: buffer,
        caption: text,
        mentions: mentionJids,
        mimetype: 'image/jpeg'
      })
    } else if (mediaType === 'video') {
      await this.sendMessage(id, {
        video: buffer,
        caption: text,
        mentions: mentionJids,
        mimetype: 'video/mp4',  // ← DEVE ESSERE video/mp4
        gifPlayback: isGif       // ← QUESTO FA LA DIFFERENZA
      })
    } else if (mediaType === 'sticker') {
      await this.sendMessage(id, {
        sticker: buffer,
        mimetype: 'image/webp'
      })
      await this.sendMessage(id, {
        text,
        mentions: mentionJids
      })
    }
  } else {
    await this.sendMessage(id, {
      text,
      mentions: mentionJids
    })
  }
} else {
  await this.sendMessage(id, {
    text,
    mentions: mentionJids
  })
}

  systems.antiBan.reportSuccess?.()
  systems.metrics.recordMessageSent?.()
  break
}

    case 'remove': {
      for (const participant of rawParticipants) {
        const user = nativeMentionJid(this, participant, groupParticipants) || participant
        const kickInfo = getKickReason(id, participant) || getKickReason(id, user)

        if (kickInfo) {
          deleteKickReason(id, participant)
          deleteKickReason(id, user)
          continue
        }

        if (!chat.bye) continue

         const byeText = pluginUi.box('👋 Uscita dal gruppo', [
           pluginUi.row('👤', 'Utente:', `@${getJidUser(user) || 'sconosciuto'}`),
           pluginUi.row('👥', 'Gruppo:', groupName),
           pluginUi.rawRow('💬', sanitizeText((chat.sBye || 'Arrivederci @user')
           .replace(/@group/g, groupName)
           .replace(/@user/g, `@${getJidUser(user) || 'sconosciuto'}`)))
         ])

        if (chat.sByeMedia && chat.sByeMediaType) {
  const fs = await import('fs')
  const mediaPath = chat.sByeMedia
  const mediaType = chat.sByeMediaType
  const isGif = chat.sByeIsGif || mediaPath.toLowerCase().endsWith('.gif')

  if (fs.existsSync(mediaPath)) {
    const buffer = fs.readFileSync(mediaPath)

    if (mediaType === 'image') {
      await this.sendMessage(id, {
        image: buffer,
        caption: byeText,
        mentions: [user],
        mimetype: 'image/jpeg'
      })
    } else if (mediaType === 'video') {
      await this.sendMessage(id, {
        video: buffer,
        caption: byeText,
        mentions: [user],
        mimetype: isGif ? 'image/gif' : 'video/mp4',
        gifPlayback: isGif
      })
    } else if (mediaType === 'sticker') {
      await this.sendMessage(id, {
        sticker: buffer,
        mimetype: 'image/webp'
      })
      await this.sendMessage(id, {
        text: byeText,
        mentions: [user]
      })
    }
  } else {
    await this.sendMessage(id, {
      text: byeText,
      mentions: [user]
    })
  }
} else {
  await this.sendMessage(id, {
    text: byeText,
    mentions: [user]
  })
}
      }
      break
    }

    case 'promote':
    case 'demote': {
      const isPromote = action === 'promote'
      const eventActor = eventAuthor || null

      for (const participant of rawParticipants) {
        const user = nativeMentionJid(this, participant, groupParticipants) || participant
        const normalizedUser = user
        const normalizedParticipant = nativeMentionJid(this, participant, groupParticipants) || participant
        const commandAuthor = global.groupActionAuthors?.get(`${action}:${id}:${normalizedParticipant}`) || global.groupActionAuthors?.get(`${action}:${id}:${participant}`)
        const actor = commandAuthor || eventActor || null

        const normalizedActor = nativeMentionJid(this, actor, groupParticipants) || actor
        const actorTag = normalizedActor ? `@${getJidUser(normalizedActor) || 'admin'}` : '@admin'
        const userTag = `@${getJidUser(normalizedUser) || 'sconosciuto'}`

        let eventText = isPromote
          ? (chat.sPromote || 'Un membro è stato promosso ad amministratore.')
          : (chat.sDemote || 'Un membro non è più amministratore.')

        eventText = eventText
          .replace(/@group/g, groupName)
          .replace(/@user/g, userTag)
          .replace(/@author/g, actorTag)

        const text = pluginUi.box(
          isPromote ? '⬆️ Promozione amministratore' : '⬇️ Retrocessione amministratore',
          [
            pluginUi.row('👤', isPromote ? 'Promosso:' : 'Retrocesso:', userTag),
            pluginUi.row('🛡️', 'Eseguito da:', actorTag),
            pluginUi.rawRow('💬', sanitizeText(eventText))
          ]
        )

        await this.sendMessage(
          id,
          {
            text,
            mentions: [normalizedUser, normalizedActor].filter(Boolean)
          },
          { quoted: await getPromotionQuote(this, id, normalizedActor, normalizedUser, action) }
        ).catch(error => {
          systems.antiBan.reportError?.(error, { context: `participantsUpdate:${action}` })
          systems.metrics.recordError?.(error?.message || `participantsUpdate:${action}`)
        })
      }
      break
    }
  }
}

export async function groupsUpdate(groupsUpdate) {
  const systems = getRuntimeSystems()
  const opts = global.opts || {}
  if (opts['self']) return
  if (!global.db?.data) return

  for (const groupUpdate of safeArray(groupsUpdate)) {
    const id = groupUpdate?.id
    if (!id) continue

    invalidateGroupMetaCache(id, this)

    const chats = global.db.data.chats[id] && typeof global.db.data.chats[id] === 'object' && !Array.isArray(global.db.data.chats[id]) ? global.db.data.chats[id] : {}
    if (chats.detect === false) continue
    let text = ''
    if (groupUpdate.icon) text = (chats.sIcon || this.sIcon || 'immagine modificata').replace('@icon', groupUpdate.icon)
    if (groupUpdate.revoke) text = (chats.sRevoke || this.sRevoke || 'link reimpostato, nuovo link: @revoke').replace('@revoke', groupUpdate.revoke)
    if (!text) continue

    const groupName = chats.name || await this.getName(id).catch(() => id)
    text = pluginUi.box('⚙️ Aggiornamento gruppo', [
      pluginUi.row('👥', 'Gruppo:', groupName),
      pluginUi.rawRow('🔔', sanitizeText(text))
    ])
    const adaptiveDelay = Number(systems.antiBan.getAdaptiveDelay?.() || 0)
    if (adaptiveDelay > 0) await delay(adaptiveDelay)

    await this.sendMessage(id, { text, mentions: safeArray(this.parseMention?.(text)) })
      .then(() => {
        systems.antiBan.reportSuccess?.()
        systems.metrics.recordMessageSent?.()
      })
      .catch(error => {
        systems.antiBan.reportError?.(error, { context: 'groupsUpdate' })
        systems.metrics.recordError?.(error?.message || 'groupsUpdate')
      })
  }
}

export async function callUpdate(callUpdate) {
  const systems = getRuntimeSystems()
  let isAnticall = global.db?.data?.settings?.[this.user?.jid || this.user?.id]?.antiCall
  if (!isAnticall) return

  for (let nk of safeArray(callUpdate)) {
    if (!nk?.isGroup && nk?.status === 'offer') {
      const adaptiveDelay = Number(systems.antiBan.getAdaptiveDelay?.() || 0)
      if (adaptiveDelay > 0) await delay(adaptiveDelay)

      let callmsg = await this.reply(
        nk.from,
        `ciao @${nk.from.split('@')[0]}, c'è l'anticall.`,
        false,
        { mentions: [nk.from] }
      ).catch(console.error)

      await this.updateBlockStatus(nk.from, 'block').catch(console.error)
      systems.metrics.recordMessageSent?.()
    }
  }
}

global.dfail = async function (type, m, conn) {
  const notices = {
    rowner: ['⚠️ Accesso negato', 'Solo il proprietario reale può usare questo comando.'],
    owner: ['⚠️ Accesso negato', 'Solo il proprietario può usare questo comando.'],
    mods: ['⚠️ Accesso negato', 'Solo i moderatori possono usare questo comando.'],
    premium: ['⚠️ Accesso negato', 'Solo gli utenti premium possono usare questo comando.'],
    group: ['⚠️ Comando non disponibile', 'Questo comando si può usare solo nei gruppi.'],
    private: ['⚠️ Comando non disponibile', 'Questo comando si può usare solo in privato.'],
    admin: ['⚠️ Permessi insufficienti', 'Solo gli admin possono usare questo comando.'],
    moderator: ['⚠️ Permessi insufficienti', 'Solo i moderatori possono usare questo comando.'],
    botAdmin: ['⚠️ Permessi mancanti', 'Il bot deve essere admin per usare questo comando.'],
    restrict: ['⚠️ Funzione limitata', 'Questa funzione non è disponibile ora.'],
    unreg: ['⚠️ Registrazione richiesta', 'Registrati prima di usare questo comando.']
  }[type]

  if (!notices || !conn?.sendMessage || !m?.chat) return

  const text = pluginUi.box(notices[0], [
    pluginUi.row('❍', 'Stato:', notices[1])
  ])

  try {
    return await conn.sendMessage(m.chat, { text }, { quoted: m })
  } catch (error) {
    console.error('Errore invio messaggio permessi', error)
    return null
  }
}
