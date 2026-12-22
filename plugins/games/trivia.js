import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { creditCoins, ensureBridgeProfile, formatCoins, gameWin, withEconomyLock } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`🎮 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))
const questions = [{ question: 'Quale linguaggio usa Node.js?', options: ['Python', 'JavaScript', 'Ruby'], answer: 2 }, { question: 'Quanti lati ha un esagono?', options: ['5', '6', '8'], answer: 2 }, { question: 'Quale pianeta e rosso?', options: ['Marte', 'Venere', 'Giove'], answer: 1 }, { question: 'Quanti minuti ci sono in due ore?', options: ['60', '90', '120'], answer: 3 }, { question: 'Quale oceano bagna la California?', options: ['Atlantico', 'Pacifico', 'Indiano'], answer: 2 }, { question: 'Chi ha dipinto la Gioconda?', options: ['Leonardo da Vinci', 'Michelangelo', 'Raffaello'], answer: 1 }, { question: 'Quale gas respiriamo per vivere?', options: ['Azoto', 'Ossigeno', 'Elio'], answer: 2 }, { question: 'Quanti continenti ci sono?', options: ['5', '6', '7'], answer: 3 }]

async function trivia(m, extra) {
  return withEconomyLock(() => {
    const profile = ensureBridgeProfile(m.sender)
    const answer = extra.args.join(' ').trim()
    if (!profile.activeGame || profile.activeGame.type !== 'trivia' || Date.now() - (profile.activeGame.createdAt || 0) > 300000) {
      const item = questions[Math.floor(Math.random() * questions.length)]
      profile.activeGame = { type: 'trivia', ...item, createdAt: Date.now() }
      global.markDbDirty?.()
      return m.reply(box('Quiz', [row('❓', 'Domanda:', item.question), ...item.options.map((option, index) => row(`${index + 1}.`, 'Risposta:', option)), row('⌨️', 'Rispondi:', `.${extra.command} <numero>`) ]))
    }
    const game = profile.activeGame
    if (!answer) return m.reply(box('Quiz', [row('❓', 'Domanda:', game.question), ...game.options.map((option, index) => row(`${index + 1}.`, 'Risposta:', option)), row('⌨️', 'Rispondi:', `.${extra.command} <numero>`)]))
    profile.activeGame = null
    const win = Number(answer) === game.answer
    if (win) { creditCoins(m.sender, 500, 'Vittoria Quiz'); gameWin(profile); profile.stats.quizWins++ }
    return m.reply(box(win ? 'Risposta corretta' : 'Risposta errata', [row(win ? '✅' : '❌', 'Esito:', win ? 'corretto' : `risposta: ${game.answer}`), ...(win ? [row('💠', 'Premio:', '+500 UC')] : [])]))
  })
}

export default defineBridgeLifePlugin(trivia, { name: 'bridgelife-trivia', command: ['trivia', 'quiz'], category: 'games', description: 'Quiz a risposta multipla con premi UC', icon: '🧠', order: 20 })
