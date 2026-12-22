import axios from 'axios'
import sharp from 'sharp'
import { conStileChatBridge } from '../../lib/stile-chatbridge.js'
import { definePlugin } from '../../lib/plugin-utils.js'
import { pluginUi } from '../../lib/plugin-font.js'

const WEATHER_TIMEOUT = 12000
const WEATHER_COOLDOWN = 8000
const WEATHER_MAX_CITY_LENGTH = 80
const requests = new Map()

function formatTemperature(value) {
  const number = Number(value)
  return Number.isFinite(number) ? `${Math.round(number)}°C` : 'N/D'
}

function formatWind(value) {
  const number = Number(value)
  return Number.isFinite(number) ? `${Math.round(number)} km/h` : 'N/D'
}

function getCooldownKey(m) {
  return `${m.chat}:${m.sender}`
}

function isRateLimited(m) {
  const key = getCooldownKey(m)
  const expiresAt = requests.get(key) || 0
  const now = Date.now()
  if (expiresAt > now) return Math.ceil((expiresAt - now) / 1000)
  requests.set(key, now + WEATHER_COOLDOWN)
  setTimeout(() => {
    if ((requests.get(key) || 0) <= Date.now()) requests.delete(key)
  }, WEATHER_COOLDOWN)
  return 0
}

function weatherIcon(code) {
  const value = Number(code)
  if (value === 113) return '☀️'
  if ([116, 119, 122].includes(value)) return '⛅'
  if ([143, 248, 260].includes(value)) return '🌫️'
  if ([176, 263, 266, 293, 296, 299, 302, 305, 308, 353, 356, 359].includes(value)) return '🌧️'
  if ([179, 182, 185, 227, 230, 323, 326, 329, 332, 335, 338, 368, 371].includes(value)) return '❄️'
  if ([200, 386, 389, 392, 395].includes(value)) return '⛈️'
  return '🌤️'
}

const CONDIZIONI_IT = {
  113: 'Sereno', 116: 'Parzialmente nuvoloso', 119: 'Nuvoloso', 122: 'Coperto',
  143: 'Foschia', 176: 'Pioggia leggera a tratti', 179: 'Neve leggera a tratti',
  182: 'Nevischio a tratti', 185: 'Pioviggine gelata a tratti', 200: 'Possibili temporali',
  227: 'Neve trasportata dal vento', 230: 'Tormenta di neve', 248: 'Nebbia',
  260: 'Nebbia gelata', 263: 'Pioviggine leggera a tratti', 266: 'Pioviggine leggera',
  281: 'Pioviggine gelata', 284: 'Pioviggine gelata intensa', 293: 'Pioggia leggera a tratti',
  296: 'Pioggia leggera', 299: 'Pioggia moderata a tratti', 302: 'Pioggia moderata',
  305: 'Pioggia intensa a tratti', 308: 'Pioggia intensa', 311: 'Pioggia gelata leggera',
  314: 'Pioggia gelata moderata o intensa', 317: 'Nevischio leggero',
  320: 'Nevischio moderato o intenso', 323: 'Neve leggera a tratti', 326: 'Neve leggera',
  329: 'Neve moderata a tratti', 332: 'Neve moderata', 335: 'Neve intensa a tratti',
  338: 'Neve intensa', 350: 'Grandine fine', 353: 'Rovesci leggeri',
  356: 'Rovesci moderati o intensi', 359: 'Rovesci torrenziali',
  362: 'Rovesci di nevischio leggeri', 365: 'Rovesci di nevischio moderati o intensi',
  368: 'Rovesci di neve leggeri', 371: 'Rovesci di neve moderati o intensi',
  374: 'Rovesci leggeri di grandine fine', 377: 'Rovesci moderati o intensi di grandine fine',
  386: 'Pioggia leggera e temporali a tratti', 389: 'Pioggia moderata o intensa con temporali',
  392: 'Neve leggera e temporali a tratti', 395: 'Neve moderata o intensa con temporali'
}

function condizioniItaliano(current) {
  return CONDIZIONI_IT[Number(current?.weatherCode)] || 'Condizioni non disponibili'
}

function tipoMeteo(code) {
  const value = Number(code)
  if (value === 113) return 'sole'
  if ([143, 248, 260].includes(value)) return 'nebbia'
  if ([200, 386, 389, 392, 395].includes(value)) return 'temporale'
  if ([179, 182, 185, 227, 230, 281, 284, 311, 314, 317, 320, 323, 326, 329, 332, 335, 338, 350, 362, 365, 368, 371, 374, 377].includes(value)) return 'neve'
  if ([176, 263, 266, 293, 296, 299, 302, 305, 308, 353, 356, 359].includes(value)) return 'pioggia'
  return 'nuvoloso'
}

function iconaVettoriale(code) {
  const tipo = tipoMeteo(code)
  const nuvola = '<g fill="#ffffff" fill-opacity="0.94"><circle cx="72" cy="96" r="44"/><circle cx="128" cy="72" r="58"/><circle cx="188" cy="98" r="42"/><rect x="38" y="88" width="184" height="50" rx="25"/></g>'
  if (tipo === 'sole') {
    const raggi = [0, 45, 90, 135, 180, 225, 270, 315].map(gradi => `<line x1="130" y1="8" x2="130" y2="34" stroke="#ffd166" stroke-width="11" stroke-linecap="round" transform="rotate(${gradi} 130 96)"/>`).join('')
    return `<g transform="translate(655,165)">${raggi}<circle cx="130" cy="96" r="52" fill="#ffd166"/></g>`
  }
  if (tipo === 'pioggia') {
    const gocce = [70, 115, 160, 200].map(x => `<line x1="${x}" y1="158" x2="${x - 14}" y2="196" stroke="#7dd3fc" stroke-width="11" stroke-linecap="round"/>`).join('')
    return `<g transform="translate(655,145)">${nuvola}${gocce}</g>`
  }
  if (tipo === 'neve') {
    const fiocchi = [70, 120, 170, 205].map(x => `<g stroke="#ffffff" stroke-width="7" stroke-linecap="round"><line x1="${x - 12}" y1="172" x2="${x + 12}" y2="172"/><line x1="${x}" y1="160" x2="${x}" y2="184"/><line x1="${x - 9}" y1="163" x2="${x + 9}" y2="181"/><line x1="${x + 9}" y1="163" x2="${x - 9}" y2="181"/></g>`).join('')
    return `<g transform="translate(655,145)">${nuvola}${fiocchi}</g>`
  }
  if (tipo === 'temporale') {
    return `<g transform="translate(655,145)">${nuvola}<polygon points="140,140 104,202 136,202 116,244 178,178 144,178 168,140" fill="#fde047"/></g>`
  }
  if (tipo === 'nebbia') {
    const righe = [162, 190, 218].map(y => `<line x1="55" y1="${y}" x2="205" y2="${y}" stroke="#e0f2fe" stroke-width="11" stroke-linecap="round" stroke-opacity="0.85"/>`).join('')
    return `<g transform="translate(655,130)">${nuvola}${righe}</g>`
  }
  return `<g transform="translate(655,160)"><circle cx="82" cy="58" r="40" fill="#ffd166"/>${nuvola}</g>`
}

function describeCurrent(current) {
  const description = condizioniItaliano(current)
  return [
    pluginUi.row(weatherIcon(current.weatherCode), 'Condizioni:', description),
    pluginUi.row('🌡️', 'Temperatura:', formatTemperature(current.temp_C)),
    pluginUi.row('🤝', 'Percepita:', formatTemperature(current.FeelsLikeC)),
    pluginUi.row('💧', 'Umidità:', `${current.humidity || 'N/D'}%`),
    pluginUi.row('💨', 'Vento:', formatWind(current.windspeedKmph))
  ]
}

function describeForecast(days) {
  return days.slice(0, 3).map(day => {
    const date = new Date(`${day.date}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit' })
    const rain = Number(day.hourly?.reduce((total, hour) => total + Number(hour.chanceofrain || 0), 0) / Math.max(day.hourly?.length || 1, 1))
    const rainText = Number.isFinite(rain) ? `${Math.round(rain)}% pioggia` : 'pioggia N/D'
    return pluginUi.row(weatherIcon(day.hourly?.[4]?.weatherCode), date, `${formatTemperature(day.mintempC)} / ${formatTemperature(day.maxtempC)} · ${rainText}`)
  })
}


const escXml = value => String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
async function meteoCard(location, current, days) {
  const icon = iconaVettoriale(current.weatherCode)
  const forecast = days.slice(0, 3).map((day, i) => {
    const date = new Date(`${day.date}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit' })
    return `<g transform="translate(${70 + i * 300},470)"><rect width="260" height="120" rx="24" fill="#ffffff" fill-opacity="0.14"/><text x="130" y="42" text-anchor="middle" font-size="30" fill="#dbeafe" font-family="Plus Jakarta Sans, Arial">${escXml(date)}</text><text x="130" y="88" text-anchor="middle" font-size="36" font-weight="bold" fill="white" font-family="Plus Jakarta Sans, Arial">${formatTemperature(day.mintempC)} / ${formatTemperature(day.maxtempC)}</text></g>`
  }).join('')
  const svg = `<svg width="1000" height="650"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b2447"/><stop offset=".55" stop-color="#155e8a"/><stop offset="1" stop-color="#0ea5a4"/></linearGradient></defs><rect width="1000" height="650" fill="url(#g)"/><circle cx="850" cy="110" r="170" fill="#ffffff" fill-opacity="0.10"/><text x="70" y="105" font-size="54" font-weight="bold" fill="white" font-family="Plus Jakarta Sans, Arial">${escXml(location)}</text><text x="70" y="165" font-size="34" fill="#dbeafe" font-family="Plus Jakarta Sans, Arial">${escXml(condizioniItaliano(current))}</text><text x="70" y="330" font-size="150" font-weight="bold" fill="white" font-family="Plus Jakarta Sans, Arial">${formatTemperature(current.temp_C)}</text>${icon}<text x="70" y="405" font-size="34" fill="#e0f2fe" font-family="Plus Jakarta Sans, Arial">Percepita ${formatTemperature(current.FeelsLikeC)} · Umidità ${current.humidity || 'N/D'}% · Vento ${formatWind(current.windspeedKmph)}</text>${forecast}<text x="930" y="625" text-anchor="end" font-size="24" fill="#bae6fd" font-family="Plus Jakarta Sans, Arial">ChatBridge · chatbridge.it</text></svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

async function weather(m, { text, usedPrefix, command }) {
  const city = String(text || '').trim()
  if (!city) {
    return m.reply(pluginUi.box('🌤️ Meteo', [
      pluginUi.row('ℹ️', 'Uso:', `${usedPrefix}${command} <città>`),
      pluginUi.row('✨', 'Esempio:', `${usedPrefix}${command} Milano`)
    ]))
  }

  if (city.length > WEATHER_MAX_CITY_LENGTH) {
    return m.reply(pluginUi.box('⚠️ Meteo', [pluginUi.row('🚫', 'Limite:', `${WEATHER_MAX_CITY_LENGTH} caratteri massimi`)]))
  }

  const remaining = isRateLimited(m)
  if (remaining) {
    return m.reply(pluginUi.box('⏱️ Meteo', [pluginUi.row('🕒', 'Attendi:', `${remaining} secondi prima di una nuova richiesta`)]))
  }

  try {
    const response = await axios.get(`https://wttr.in/${encodeURIComponent(city)}`, {
      params: { format: 'j1' },
      timeout: WEATHER_TIMEOUT,
      headers: { 'User-Agent': 'ChatBridge-Bot/14.0' }
    })
    const data = response.data
    const area = data.nearest_area?.[0] || {}
    const current = data.current_condition?.[0]
    if (!current) throw new Error('Dati meteo non disponibili')

    const paese = { Italy: 'Italia', France: 'Francia', Spain: 'Spagna', Germany: 'Germania', Switzerland: 'Svizzera', Austria: 'Austria' }[area.country?.[0]?.value] || area.country?.[0]?.value
    const citta = area.areaName?.[0]?.value || city
    const location = [citta, paese].filter(Boolean).join(', ')
    const rows = [
      pluginUi.row('📍', 'Luogo:', location),
      ...describeCurrent(current),
      pluginUi.row('📅', 'Aggiornato:', current.localObsDateTime || 'ora locale')
    ]
    const forecast = describeForecast(data.weather || [])
    if (forecast.length) rows.push(...forecast)
    try {
      const image = await meteoCard(location, current, data.weather || [])
      return this.sendMessage(m.chat, await conStileChatBridge(this, { image, caption: [pluginUi.row('📍', citta, formatTemperature(current.temp_C)), pluginUi.footer()].join('\n') }), { quoted: m })
    } catch {
      return m.reply(pluginUi.box('🌤️ Meteo', rows))
    }
  } catch (error) {
    console.error('[tools-weather]', error)
    return m.reply(pluginUi.box('⚠️ Meteo', [
      pluginUi.row('🚫', 'Stato:', 'Città non trovata o servizio temporaneamente non disponibile')
    ]))
  }
}

export default definePlugin(weather, {
  name: 'tools-weather',
  command: ['meteo', 'weather'],
  category: 'tools',
  target: 'all',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Mostra condizioni attuali e previsioni per una città',
  icon: '🌤️',
  order: 4,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
})
