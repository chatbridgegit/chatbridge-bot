const chiave = nome => process.env[nome] || ''
export const apiChatBridge = () => ({
  endpoints: {
    xteam: 'https://api.xteam.xyz',
    dzx: 'https://api.dhamzxploit.my.id',
    lol: 'https://api.lolhuman.xyz',
    violetics: 'https://violetics.pw',
    neoxr: 'https://api.neoxr.my.id',
    zenzapis: 'https://api.zahwazein.xyz',
    akuari: 'https://api.akuari.my.id',
    akuari2: 'https://apimu.my.id',
    fgmods: 'https://api-fgmods.ddns.net',
    botcahx: 'https://api.botcahx.biz.id',
    ibeng: 'https://api.ibeng.tech/docs',
    rose: 'https://api.itsrose.site',
    popcat: 'https://api.popcat.xyz',
    xcoders: 'https://api-xcoders.site'
  },
  chiavi: {
    'https://api.xteam.xyz': chiave('XTEAM_API_KEY'),
    'https://api.lolhuman.xyz': chiave('LOLHUMAN_API_KEY'),
    'https://api.neoxr.my.id': chiave('NEOXR_API_KEY'),
    'https://violetics.pw': chiave('VIOLETICS_API_KEY'),
    'https://api.zahwazein.xyz': chiave('ZENZ_API_KEY'),
    'https://api-fgmods.ddns.net': chiave('FGMODS_API_KEY'),
    'https://api.botcahx.biz.id': chiave('BOTCAHX_API_KEY'),
    'https://api.ibeng.tech/docs': chiave('IBENG_API_KEY'),
    'https://api.itsrose.site': chiave('ITSROSE_API_KEY'),
    'https://api-xcoders.site': chiave('XCODERS_API_KEY')
  },
  singole: {
    openai: chiave('OPENAI_API_KEY'),
    openaiOrg: chiave('OPENAI_ORG_ID'),
    zens: chiave('ZENZ_API_KEY'),
    xteam: chiave('XTEAM_API_KEY'),
    neoxr: chiave('NEOXR_API_KEY'),
    itsrose: chiave('ITSROSE_API_KEY'),
    nyckel: chiave('NYCKEL_TOKEN'),
    lastfm: chiave('LASTFM_API_KEY'),
    gemini: chiave('GEMINI_API_KEY'),
    groq: chiave('GROQ_API_KEY')
  }
})
