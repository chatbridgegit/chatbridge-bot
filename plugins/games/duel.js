import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { creditCoins, debitCoins, ensureBridgeProfile, formatCoins, gameWin, getUserLabel, recordTournamentWin, targetUser, withEconomyLock } from '../../lib/uc-engine.js'
import { sameUser } from '../../lib/jid-tools.js'

const box = (title, rows) => pluginUi.box(`🎮 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function duel(m, extra) {
  const target = targetUser(m)
  const amount = Number(extra.args.find(value => /^\d{1,6}$/.test(value) && value !== String(target || '').split('@')[0])) || 100
  if (!target || sameUser(target, m.sender)) return m.reply(box('Duello', [row('ℹ️', 'Uso:', '.duel @utente [premio UC]')]))
  return withEconomyLock(() => {
    debitCoins(m.sender, amount, 'Premio Duello')
    const winner = Math.random() < 0.5 ? m.sender : target
    creditCoins(winner, amount, 'Premio Duello')
    const profile = ensureBridgeProfile(winner)
    profile.stats.pvpWins = (profile.stats.pvpWins || 0) + 1
    gameWin(profile)
    recordTournamentWin(winner)
    return m.reply(box('Duello concluso', [row('🏆', 'Vincitore:', getUserLabel(winner)), row('🎁', 'Premio:', `${formatCoins(amount)} UC`), row('⚔️', 'Avversario:', getUserLabel(winner === m.sender ? target : m.sender))]))
  })
}

export default defineBridgeLifePlugin(duel, { name: 'bridgelife-duel', command: ['duel', 'duello'], category: 'games', description: 'Sfida direttamente un altro utente', icon: '⚔️', order: 30 })
