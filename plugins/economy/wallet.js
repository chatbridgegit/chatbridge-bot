import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { collectPassiveIncome, ensureBridgeProfile, formatCoins, getUserLabel, netWorth, targetUser } from '../../lib/uc-engine.js'
import { cardWallet } from '../../lib/card-chatbridge-stats.js'
import { box, inviaBottoniVeri } from '../../lib/stile-chatbridge.js'
import { bold } from '../../lib/bold.js'

const dataBreve = at => {
  const d = new Date(Number(at) || Date.now())
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })
}

async function wallet(m, extra) {
  const conn = extra?.conn || this
  const target = targetUser(m) || m.sender
  collectPassiveIncome(target)
  const profile = ensureBridgeProfile(target)
  const totale = netWorth(profile)
  const movimenti = (profile.transactions || []).slice(0, 5)
  const righeMovimenti = movimenti.length
    ? movimenti.map(t => `${t.amount >= 0 ? '📈' : '📉'} ${t.reason} · ${t.amount >= 0 ? '+' : '-'}${formatCoins(Math.abs(t.amount))} UC · ${dataBreve(t.at)}`)
    : ['Nessun movimento registrato']
  const bottoni = [[bold('Deposita'), '.deposita tutto'], [bold('Preleva'), '.ritira tutto'], [bold('Balance'), '.balance']]
  const nome = target === m.sender && m.pushName ? m.pushName : getUserLabel(target)
  try {
    const image = await cardWallet({
      conn,
      jid: target,
      nome,
      portafoglio: profile.coins,
      banca: profile.bank,
      totale,
      livello: profile.level,
      xp: profile.xp
    })
    return inviaBottoniVeri(conn, m.chat, {
      testo: box('💳', 'Ultimi movimenti', righeMovimenti),
      immagine: image,
      bottoni,
      quoted: m
    })
  } catch {
    return inviaBottoniVeri(conn, m.chat, {
      testo: box('💳', 'Wallet', [
        `Portafoglio: ${formatCoins(profile.coins)} UC`,
        `Banca: ${formatCoins(profile.bank)} UC`,
        `Totale: ${formatCoins(totale)} UC`,
        `Livello: ${profile.level} · ${formatCoins(profile.xp)} XP`,
        ...righeMovimenti
      ]),
      bottoni,
      quoted: m
    })
  }
}

export default defineBridgeLifePlugin(wallet, { name: 'bridgelife-wallet', command: ['wallet', 'portafoglio'], category: 'economy', description: 'Card wallet con portafoglio, banca e movimenti', icon: '💳', order: 9 })
