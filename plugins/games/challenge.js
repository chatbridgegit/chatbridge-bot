import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { creditCoins, debitCoins, ensureBridgeProfile, formatCoins, gameWin, getUserLabel, recordTournamentWin, targetUser, withEconomyLock } from '../../lib/uc-engine.js'
import { sameUser } from '../../lib/jid-tools.js'

const box = (title, rows) => pluginUi.box(`🎮 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function challenge(m, extra) {
  const action = String(extra.args[0] || '').toLowerCase()
  return withEconomyLock(() => {
    const state = global.db.data.unityLife && typeof global.db.data.unityLife === 'object' ? global.db.data.unityLife : (global.db.data.unityLife = {})
    state.challenges = Array.isArray(state.challenges) ? state.challenges : []
    state.challenges = state.challenges.filter(item => item && item.status === 'pending' && Date.now() - (item.at || 0) < 600000)
    if (['accetta', 'accept', 'rifiuta', 'reject'].includes(action)) {
      const index = state.challenges.findIndex(item => sameUser(item.to, m.sender))
      if (index < 0) return m.reply(box('Sfida', [row('ℹ️', 'Stato:', 'nessuna sfida in attesa per te')]))
      const item = state.challenges[index]
      state.challenges.splice(index, 1)
      global.markDbDirty?.()
      if (action === 'rifiuta' || action === 'reject') return m.reply(box('Sfida rifiutata', [row('⚔️', 'Sfidante:', getUserLabel(item.from))]))
      debitCoins(item.from, item.amount, 'Premio Sfida')
      const winner = Math.random() < 0.5 ? item.from : m.sender
      creditCoins(winner, item.amount, 'Premio Sfida')
      const profile = ensureBridgeProfile(winner)
      profile.stats.pvpWins = (profile.stats.pvpWins || 0) + 1
      gameWin(profile)
      recordTournamentWin(winner)
      return m.reply(box('Sfida conclusa', [row('🏆', 'Vincitore:', getUserLabel(winner)), row('🎁', 'Premio:', `${formatCoins(item.amount)} UC`), row('⚔️', 'Avversario:', getUserLabel(winner === m.sender ? item.from : m.sender))]))
    }
    const target = targetUser(m)
    const amount = Number(extra.args.find(value => /^\d{1,6}$/.test(value) && value !== String(target || '').split('@')[0])) || 100
    if (!target || sameUser(target, m.sender)) return m.reply(box('Sfida', [row('ℹ️', 'Uso:', '.challenge @utente [premio UC]'), row('ℹ️', 'Accetta:', '.challenge accetta')]))
    if (state.challenges.some(item => sameUser(item.from, m.sender) && sameUser(item.to, target))) return m.reply(box('Sfida', [row('ℹ️', 'Stato:', 'hai già una sfida in attesa con questo utente')]))
    state.challenges.unshift({ from: m.sender, to: target, amount, at: Date.now(), status: 'pending' })
    state.challenges = state.challenges.slice(0, 100)
    global.markDbDirty?.()
    return m.reply(box('Sfida inviata', [row('⚔️', 'Avversario:', getUserLabel(target)), row('🎁', 'Premio:', `${formatCoins(amount)} UC`), row('ℹ️', 'Durata:', '10 minuti'), row('ℹ️', 'Accetta:', '.challenge accetta')]))
  })
}

export default defineBridgeLifePlugin(challenge, { name: 'bridgelife-challenge', command: ['challenge', 'sfida'], category: 'games', description: 'Invia o accetta una sfida a un utente', icon: '📣', order: 33 })
