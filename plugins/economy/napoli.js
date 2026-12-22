import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { cooldownRemaining, debitCoins, ensureBridgeProfile, formatCoins, formatDuration, setCooldown, targetUser, transferCoins, withEconomyLock } from '../../lib/uc-engine.js'
import { box, inviaBottoniVeri } from '../../lib/stile-chatbridge.js'
import { bold } from '../../lib/bold.js'

const COOLDOWN = 30 * 60 * 1000
const tag = jid => `@${String(jid).split('@')[0].split(':')[0]}`

async function napoli(m, extra) {
  const conn = extra?.conn || this
  const target = targetUser(m)
  const bottoni = [[bold('Wallet'), '.wallet'], [bold('Balance'), '.balance']]
  const invia = (titolo, righe, mentions = []) => inviaBottoniVeri(conn, m.chat, { testo: box('🍕', titolo, righe), bottoni, quoted: m, mentions })
  if (!target) return invia('Napoli', ['Uso: .napoli @utente', 'Provi a rubare UC dal portafoglio, la banca è al sicuro', 'Rischio multa se ti beccano'])
  if (target === m.sender) return invia('Napoli', ['Non puoi rubare a te stesso'])
  if (String(target).split('@')[0].split(':')[0] === String(conn?.user?.id || '').split('@')[0].split(':')[0]) return invia('Napoli', ['Al bot non si ruba'])
  return withEconomyLock(() => {
    const ladro = ensureBridgeProfile(m.sender)
    const vittima = ensureBridgeProfile(target)
    const attesa = cooldownRemaining(ladro, 'napoli', COOLDOWN)
    if (attesa > 0) return invia('Napoli', [`Devi sparire per un po', riprova tra ${formatDuration(attesa)}`])
    if (vittima.coins < 200) return invia('Napoli', [`${tag(target)} ha il portafoglio quasi vuoto, non vale il rischio`], [target])
    setCooldown(ladro, 'napoli')
    if (Math.random() < 0.45) {
      const bottino = Math.max(50, Math.min(5000, Math.floor(vittima.coins * (0.08 + Math.random() * 0.1))))
      transferCoins(target, m.sender, bottino, 'Furto Napoli')
      return invia('Colpo riuscito', [`${tag(m.sender)} ha fregato ${tag(target)}`, `Bottino: +${formatCoins(bottino)} UC`, `Portafoglio: ${formatCoins(ensureBridgeProfile(m.sender).coins)} UC`], [m.sender, target])
    }
    const multa = Math.min(ladro.coins, 150 + Math.floor(Math.random() * 251))
    if (multa > 0) debitCoins(m.sender, multa, 'Multa furto Napoli')
    return invia('Beccato', [`${tag(m.sender)} è stato beccato a rubare a ${tag(target)}`, multa > 0 ? `Multa: -${formatCoins(multa)} UC` : 'Multa evitata, portafoglio vuoto', `Portafoglio: ${formatCoins(ensureBridgeProfile(m.sender).coins)} UC`], [m.sender, target])
  })
}

export default defineBridgeLifePlugin(napoli, { name: 'bridgelife-napoli', command: ['napoli', 'ruba'], category: 'economy', description: 'Prova a rubare UC dal portafoglio di un utente', icon: '🍕', order: 15 })
