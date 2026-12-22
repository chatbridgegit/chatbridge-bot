import fs from 'fs'
try {
  for (const riga of fs.readFileSync(new URL('./.env', import.meta.url), 'utf8').split(/\r?\n/)) {
    const pulita = riga.trim().replace(/^export\s+/, '')
    const i = pulita.indexOf('=')
    if (i <= 0 || pulita.startsWith('#')) continue
    const chiave = pulita.slice(0, i).trim()
    let valore = pulita.slice(i + 1).trim()
    if ((valore.startsWith('"') && valore.endsWith('"')) || (valore.startsWith("'") && valore.endsWith("'"))) valore = valore.slice(1, -1)
    global.__chiaviEnvFile = global.__chiaviEnvFile || new Set()
    if (chiave && (!process.env[chiave] || global.__chiaviEnvFile.has(chiave))) { process.env[chiave] = valore; global.__chiaviEnvFile.add(chiave) }
  }
} catch {}
import { watchFile } from 'fs'
import { fileURLToPath, pathToFileURL } from 'url'
import { createRequire } from 'module'
import { identitaChatBridge, regoleChatBridge } from './config/identita.js'
import { ruoliChatBridge } from './config/ruoli.js'
import { apiChatBridge } from './config/api.js'
const require = createRequire(import.meta.url)
const packageInfo = require('./package.json')
Object.assign(identitaChatBridge, {
  nomeBot: process.env.CHATBRIDGE_NOME_BOT || identitaChatBridge.nomeBot,
  nomePack: process.env.CHATBRIDGE_PACKNAME || identitaChatBridge.nomePack,
  autore: process.env.CHATBRIDGE_AUTHOR || identitaChatBridge.autore,
  sito: process.env.CHATBRIDGE_SITO || identitaChatBridge.sito,
  canale: process.env.CHATBRIDGE_CANALE || identitaChatBridge.canale,
  versione: process.env.BOT_VERSION || identitaChatBridge.versione
})
const numeroValido = (valore, fallback, min = 1) => {
  const n = Number(valore)
  return Number.isFinite(n) && n >= min ? n : fallback
}
Object.assign(regoleChatBridge, {
  moltiplicatore: numeroValido(process.env.CHATBRIDGE_MULTIPLIER, regoleChatBridge.moltiplicatore),
  maxWarn: numeroValido(process.env.CHATBRIDGE_MAXWARN, regoleChatBridge.maxWarn),
  giorniInattivita: numeroValido(process.env.CHATBRIDGE_INACTIVE_DAYS, regoleChatBridge.giorniInattivita, 0),
  prefissi: process.env.CHATBRIDGE_PREFIX || regoleChatBridge.prefissi
})
const ruoli = ruoliChatBridge()
const api = apiChatBridge()
global.chatbridge = { identita: identitaChatBridge, regole: regoleChatBridge, ruoli, api }
global.botnumber = process.env.CHATBRIDGE_BOT_NUMBER || ''
global.botNumberCode = global.botnumber
global.confirmCode = process.env.CHATBRIDGE_CONFIRM_CODE || ''
global.canaleChatBridge = identitaChatBridge.canale
global.sitoChatBridge = identitaChatBridge.sito
global.nomebot = identitaChatBridge.nomeBot
global.packname = identitaChatBridge.nomePack
global.author = identitaChatBridge.autore
global.vs = identitaChatBridge.versione || packageInfo.version || ''
global.collab = identitaChatBridge.nomeBot
global.wm = identitaChatBridge.nomeBot
global.wait = identitaChatBridge.attesa
global.owner = ruoli.owner
global.mods = ruoli.mods
global.prems = ruoli.prems
global.multiplier = regoleChatBridge.moltiplicatore
global.maxwarn = regoleChatBridge.maxWarn
global.inactiveDays = regoleChatBridge.giorniInattivita
global.prefix = new RegExp('^[' + (typeof global.opts?.prefix === 'string' && global.opts.prefix ? global.opts.prefix : regoleChatBridge.prefissi).replace(/[|\\{}()[\]^$+*?.\-^]/g, '\\$&') + ']')
global.openai_key = api.singole.openai
global.openai_org_id = api.singole.openaiOrg
global.keysZens = [api.singole.zens].filter(Boolean)
global.keysxxx = api.singole.zens
global.keysxteammm = [api.singole.xteam].filter(Boolean)
global.keysxteam = api.singole.xteam
global.keysneoxrrr = [api.singole.neoxr].filter(Boolean)
global.keysneoxr = api.singole.neoxr
global.itsrose = [api.singole.itsrose].filter(Boolean)
global.nyckelToken = api.singole.nyckel
global.APIs = api.endpoints
global.APIKeys = api.chiavi
global.fetch = globalThis.fetch
global.rpg = { emoticon() { return '' } }
const file = fileURLToPath(import.meta.url)
const ricaricaConfig = () => {
  console.log('Config ChatBridge aggiornato')
  import(`${pathToFileURL(file).href}?update=${Date.now()}`).catch(error => console.error('Errore ricarica config', error))
}
if (!global.__configWatcher) {
  global.__configWatcher = true
  watchFile(file, { persistent: false }, ricaricaConfig)
  try { watchFile(new URL('./.env', import.meta.url), { persistent: false }, ricaricaConfig) } catch {}
}
