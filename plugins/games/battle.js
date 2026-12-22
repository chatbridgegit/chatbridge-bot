import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { creditCoins, debitCoins, ensureBridgeProfile, formatCoins, gameWin, getUserLabel, recordTournamentWin, targetUser, withEconomyLock } from '../../lib/uc-engine.js'
import { sameUser } from '../../lib/jid-tools.js'

const box = (title, rows) => pluginUi.box(`🎮 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function battle(m, extra) {
  const target = targetUser(m)
  const amount = Number(extra.args.find(value => /^\d{1,6}$/.test(value) && value !== String(target || '').split('@')[0])) || 250
  if (!target || sameUser(target, m.sender)) return m.reply(box('Battaglia', [row('ℹ️', 'Uso:', '.battle @utente [premio UC]')]))
  return withEconomyLock(() => {
    debitCoins(m.sender, amount, 'Premio Battaglia')
    const winner = Math.random() < 0.5 ? m.sender : target
    creditCoins(winner, amount, 'Premio Battaglia')
    const profile = ensureBridgeProfile(winner)
    profile.stats.pvpWins = (profile.stats.pvpWins || 0) + 1
    gameWin(profile)
    recordTournamentWin(winner)
    return m.reply(box('Battaglia conclusa', [row('🏆', 'Vincitore:', getUserLabel(winner)), row('🎁', 'Premio:', `${formatCoins(amount)} UC`), row('🛡️', 'Sconfitto:', getUserLabel(winner === m.sender ? target : m.sender))]))
  })
}

export default defineBridgeLifePlugin(battle, { name: 'bridgelife-battle', command: ['battle', 'battaglia'], category: 'games', description: 'Battaglia virtuale tra utenti', icon: '🛡️', order: 31 })
