import { buildInternalAuthorization, evaluateGroupAuthorization } from './group-authorization.js'
import fs from 'fs'
import path from 'path'

function getJidKind(jid) {
  if (typeof jid !== 'string') return 'unknown'
  if (jid.endsWith('@lid')) return 'lid'
  if (jid.endsWith('@s.whatsapp.net')) return 'pn'
  if (jid.endsWith('@g.us')) return 'group'
  return 'unknown'
}

function normalizeJidValue(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.includes('@')) {
    const [user, server] = trimmed.split('@')
    const cleanUser = user.split(':')[0].replace(/\D/g, '')
    if (!cleanUser || !server) return null
    return `${cleanUser}@${server === 'c.us' ? 's.whatsapp.net' : server}`
  }
  const digits = trimmed.replace(/\D/g, '')
  return digits ? `${digits}@s.whatsapp.net` : null
}

function createLidMappingResolver(options = {}) {
  const ttlMs = Number(options.ttlMs) > 0 ? Number(options.ttlMs) : 15 * 60 * 1000
  const maxEntries = Number(options.maxEntries) > 0 ? Number(options.maxEntries) : 5000
  const map = new Map()
  const file = path.resolve(process.cwd(), 'storage', 'lid-mapping.json')
  let saveTimer = null
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const [lid, pn] of Object.entries(saved || {})) {
      const cleanLid = normalizeJidValue(lid)
      const cleanPn = normalizeJidValue(pn)
      if (getJidKind(cleanLid) === 'lid' && getJidKind(cleanPn) === 'pn') {
        map.set(cleanLid, { to: cleanPn, at: Date.now() })
        map.set(cleanPn, { to: cleanLid, at: Date.now() })
      }
    }
  } catch {}
  const persist = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        const out = {}
        for (const [from, entry] of map) if (getJidKind(from) === 'lid') out[from] = entry.to
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file + '.tmp', JSON.stringify(out))
        fs.renameSync(file + '.tmp', file)
      } catch {}
    }, 500)
    saveTimer.unref?.()
  }
  const put = (from, to) => {
    map.delete(from)
    map.set(from, { to, at: Date.now() })
    while (map.size > maxEntries * 2) map.delete(map.keys().next().value)
  }
  return {
    record(lid, pn) {
      const cleanLid = normalizeJidValue(lid)
      const cleanPn = normalizeJidValue(pn)
      if (getJidKind(cleanLid) !== 'lid' || getJidKind(cleanPn) !== 'pn') return false
      if (map.get(cleanLid)?.to === cleanPn && map.get(cleanPn)?.to === cleanLid) {
        map.get(cleanLid).at = Date.now()
        map.get(cleanPn).at = Date.now()
        return true
      }
      put(cleanLid, cleanPn)
      put(cleanPn, cleanLid)
      persist()
      return true
    },
    resolve(jid) {
      const clean = normalizeJidValue(jid)
      const entry = clean ? map.get(clean) : null
      if (!entry) return null
      if (Date.now() - entry.at > ttlMs) {
        map.delete(clean)
        return null
      }
      return entry.to
    }
  }
}

function identifiersOf(...values) {
  return [...new Set(values.map(normalizeJidValue).filter(value => value && ['lid', 'pn'].includes(getJidKind(value))))]
}

function extractSenderIdentity(message = {}, options = {}) {
  const key = message.key || {}
  const ids = identifiersOf(options.senderJid, options.senderPn, options.senderLid, key.participant, key.participantPn, key.participantLid, key.senderPn, key.senderLid, message.participant, message.participantPn, message.participantLid)
  return {
    identifiers: ids,
    lid: ids.find(id => getJidKind(id) === 'lid') || null,
    pn: ids.find(id => getJidKind(id) === 'pn') || null
  }
}

function sameIdentity(a, b, resolver) {
  const left = normalizeJidValue(a)
  const right = normalizeJidValue(b)
  if (!left || !right) return false
  if (left === right) return true
  return resolver?.resolve?.(left) === right || resolver?.resolve?.(right) === left
}

function authorized(identity, list, resolver) {
  const ids = identity?.identifiers || []
  return (list || []).some(jid => ids.some(id => sameIdentity(id, jid, resolver)))
}

function isAuthorizedOwner(identity, config, resolver) { return authorized(identity, config?.owners, resolver) }
function isAuthorizedSudo(identity, config, resolver) { return authorized(identity, config?.sudo, resolver) }

function normalizeConfiguredJids(entries = []) {
  const values = Array.isArray(entries) ? entries : [entries]
  return values
    .map(entry => Array.isArray(entry) ? entry[0] : entry)
    .map(normalizeJidValue)
    .filter(Boolean)
}

export function getIdentityResolver(conn) {
  return conn?.identityResolver || global.identityResolver
}

export function createProjectIdentityResolver() {
  return createLidMappingResolver({ ttlMs: 7 * 24 * 60 * 60 * 1000 })
}

export function recordLidMapping(resolver, lid, pn, source = 'protocol') {
  if (!resolver || getJidKind(normalizeJidValue(lid)) !== 'lid' || getJidKind(normalizeJidValue(pn)) !== 'pn') return false
  return resolver.record(lid, pn, source)
}

export function recordParticipantMappings(resolver, participants = [], source = 'group-metadata') {
  if (!resolver || !Array.isArray(participants)) return
  for (const participant of participants) {
    const sourceParticipant = typeof participant === 'string' ? { id: participant } : participant
    const candidates = [sourceParticipant?.lid, sourceParticipant?.id, sourceParticipant?.jid, sourceParticipant?.phoneNumber, sourceParticipant?.pn, sourceParticipant?.participantPn, sourceParticipant?.participantLid]
    const lid = candidates.find(value => getJidKind(normalizeJidValue(value)) === 'lid')
    const pn = candidates.find(value => getJidKind(normalizeJidValue(value)) === 'pn')
    recordLidMapping(resolver, lid, pn, source)
  }
}

export function serializeIncomingMessage(message, conn) {
  const key = message?.key || {}
  const remoteJid = normalizeJidValue(key.remoteJid || message?.remoteJid) || key.remoteJid || message?.remoteJid
  const isGroup = typeof remoteJid === 'string' && remoteJid.endsWith('@g.us')
  const participant = key.participant || message?.participant
  const participantPn = key.participantPn || message?.participantPn || key.senderPn || message?.senderPn
  const participantLid = key.participantLid || message?.participantLid || key.senderLid || message?.senderLid
  const resolver = getIdentityResolver(conn)
  const selfIds = identifiersOf(conn?.user?.id, conn?.user?.jid, conn?.user?.lid)
  const transportFromMe = key.fromMe === true
  const senderJid = participant || (transportFromMe ? selfIds[0] : (!isGroup ? remoteJid : undefined))

  const identity = extractSenderIdentity(message, {
    senderJid,
    senderPn: participantPn || (!isGroup && !transportFromMe && getJidKind(normalizeJidValue(remoteJid)) === 'pn' ? remoteJid : undefined) || (transportFromMe ? selfIds.find(id => getJidKind(id) === 'pn') : undefined),
    senderLid: participantLid || (!isGroup && !transportFromMe && getJidKind(normalizeJidValue(remoteJid)) === 'lid' ? remoteJid : undefined) || (transportFromMe ? selfIds.find(id => getJidKind(id) === 'lid') : undefined)
  })

  if (identity.lid && !identity.pn) {
    const mapped = resolver?.resolve?.(identity.lid)
    if (getJidKind(mapped) === 'pn') {
      identity.pn = mapped
      if (!identity.identifiers.includes(mapped)) identity.identifiers.push(mapped)
    }
  }
  if (identity.pn && !identity.lid) {
    const mapped = resolver?.resolve?.(identity.pn)
    if (getJidKind(mapped) === 'lid') {
      identity.lid = mapped
      if (!identity.identifiers.includes(mapped)) identity.identifiers.push(mapped)
    }
  }

  recordLidMapping(resolver, identity.lid, identity.pn, 'message-protocol')
  const sender = identity.pn || identity.lid || normalizeJidValue(senderJid) || null
  const isAuthenticatedSelf = transportFromMe && (!selfIds.length || identity.identifiers.some(id => selfIds.some(selfId => sameIdentity(id, selfId, resolver))))

  return {
    ...message,
    identity,
    sender,
    senderRaw: normalizeJidValue(participant) || normalizeJidValue(senderJid) || null,
    senderPn: identity.pn,
    senderLid: identity.lid,
    transportFromMe,
    isAuthenticatedSelf
  }
}

export function enrichIdentityFromParticipants(identity, participants = [], resolver) {
  if (!identity || !Array.isArray(participants)) return identity
  recordParticipantMappings(resolver, participants, 'group-metadata-enrich')
  const participant = findParticipantByIdentity(identity, participants, resolver)
  if (participant) {
    const found = participantIdentity(participant)
    for (const id of found.identifiers) if (!identity.identifiers.includes(id)) identity.identifiers.push(id)
    identity.lid = identity.lid || found.lid
    identity.pn = identity.pn || found.pn
  }
  if (identity.lid && !identity.pn) {
    const mapped = resolver?.resolve?.(identity.lid)
    if (getJidKind(mapped) === 'pn') {
      identity.pn = mapped
      if (!identity.identifiers.includes(mapped)) identity.identifiers.push(mapped)
    }
  }
  recordLidMapping(resolver, identity.lid, identity.pn, 'participant-enrich')
  return identity
}

export function participantIdentity(participant) {
  const source = typeof participant === 'string' ? { id: participant } : (participant || {})
  const candidates = [source.id, source.jid, source.phoneNumber, source.pn, source.participantPn, source.lid, source.participantLid]
  return extractSenderIdentity({}, {
    senderJid: source.id || source.jid || source.lid,
    senderPn: candidates.find(value => getJidKind(normalizeJidValue(value)) === 'pn'),
    senderLid: candidates.find(value => getJidKind(normalizeJidValue(value)) === 'lid')
  })
}

export function identityMatches(identity, candidate, resolver) {
  const left = identity?.identifiers || []
  const right = candidate?.identifiers || []
  return left.some(a => right.some(b => sameIdentity(a, b, resolver)))
}

export function identityMatchesJid(identity, jid, resolver) {
  const normalized = normalizeJidValue(Array.isArray(jid) ? jid[0] : jid)
  if (!normalized) return false
  return identityMatches(identity, participantIdentity({ id: normalized }), resolver)
}

export function findParticipantByIdentity(identity, participants, resolver) {
  if (!identity || !Array.isArray(participants)) return null
  return participants.find(participant => identityMatches(identity, participantIdentity(participant), resolver)) || null
}

export function getAuthorization(identity, conn, isSelf = false) {
  const resolver = getIdentityResolver(conn)
  const ownerConfig = {
    owners: normalizeConfiguredJids(global.owner || []),
    sudo: normalizeConfiguredJids(global.mods || [])
  }
  const isROwner = isAuthorizedOwner(identity, ownerConfig, resolver)
  const isSudo = isAuthorizedSudo(identity, ownerConfig, resolver)
  return {
    resolver,
    ...buildInternalAuthorization({
      isConfiguredOwner: isROwner,
      isConfiguredSudo: isSudo,
      isAuthenticatedSelf: isSelf
    })
  }
}

export function getGroupAuthorization(identity, participants, resolver, options = {}) {
  return evaluateGroupAuthorization({
    identity,
    participants,
    metadataAvailable: options.metadataAvailable !== false,
    metadataAge: options.metadataAge,
    matchParticipant: (senderIdentity, participant) => identityMatches(
      senderIdentity,
      participantIdentity(participant),
      resolver
    )
  })
}

export function isGroupAdmin(identity, participants, resolver) {
  return getGroupAuthorization(identity, participants, resolver).isAdmin
}
