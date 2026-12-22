export const identitaChatBridge = {
  nomeBot: process.env.CHATBRIDGE_NOME_BOT || 'ChatBridge Bot',
  nomePack: process.env.CHATBRIDGE_PACKNAME || '⋆ ChatBridge ⋆',
  autore: process.env.CHATBRIDGE_AUTHOR || 'ChatBridge',
  sito: process.env.CHATBRIDGE_SITO || 'https://chatbridge.it',
  canale: process.env.CHATBRIDGE_CANALE || 'https://whatsapp.com/channel/0029VaZVlJZHwXb8naJBQN0J',
  versione: process.env.BOT_VERSION || '',
  attesa: '⋆ 𝐂𝐀𝐑𝐈𝐂𝐀𝐌𝐄𝐍𝐓𝐎 ⋆'
}
export const regoleChatBridge = {
  moltiplicatore: Number(process.env.CHATBRIDGE_MULTIPLIER || 69),
  maxWarn: Number(process.env.CHATBRIDGE_MAXWARN || 4),
  giorniInattivita: Number(process.env.CHATBRIDGE_INACTIVE_DAYS || 30),
  prefissi: process.env.CHATBRIDGE_PREFIX || 'xzXZ/i!#$%+£¢€¥^°=¶∆×÷π√✓©®:;?&.\\-'
}
