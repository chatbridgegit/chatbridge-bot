const normalizza = valore => {
  const pulito = String(valore || '').trim().toLowerCase()
  if (!pulito) return ''
  const [utente, server] = pulito.split('@')
  const cifre = utente.split(':')[0].replace(/\D/g, '')
  if (!cifre) return ''
  if (server === 'lid') return `${cifre}@lid`
  return cifre
}
const numeriEnv = nome => [...new Set((process.env[nome] || '').split(',').map(normalizza).filter(Boolean))]
export const ownerPredefiniti = []
export const modsPredefiniti = []
export const premsPredefiniti = []
export const ruoliChatBridge = () => ({
  owner: numeriEnv('CHATBRIDGE_OWNER').map(n => [n, 'owner', true]),
  mods: numeriEnv('CHATBRIDGE_MODS'),
  prems: numeriEnv('CHATBRIDGE_PREMS')
})
