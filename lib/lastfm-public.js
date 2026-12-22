import { createHash } from 'node:crypto'

const BASE = 'https://www.last.fm'
const RSS_BASE = /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?$/.test(process.env.LASTFM_RSS_BASE || '') ? process.env.LASTFM_RSS_BASE : 'https://lfm.xiffy.nl'
const NOW_BASE = /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?$/.test(process.env.LASTFM_NOW_BASE || '') ? process.env.LASTFM_NOW_BASE : 'https://tools4music.com'
const UA = '222Bot/1.0 (public Last.fm profile reader; WhatsApp bot)'
const PERIODS = {
    '7day': 'LAST_7_DAYS',
    '1month': 'LAST_30_DAYS',
    '3month': 'LAST_90_DAYS',
    '6month': 'LAST_180_DAYS',
    '12month': 'LAST_365_DAYS',
    overall: 'ALL'
}
const cache = new Map()
const inflight = new Map()
let active = 0
let lastStart = 0
const queue = []

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function setCache(key, data) {
    cache.delete(key)
    cache.set(key, { data, timestamp: Date.now() })
    while (cache.size > 500) cache.delete(cache.keys().next().value)
}
const enc = encodeURIComponent

function limited(fn) {
    return new Promise((resolve, reject) => {
        queue.push({ fn, resolve, reject })
        pump()
    })
}

function pump() {
    if (active >= 1 || !queue.length) return
    const job = queue.shift()
    active++
    const wait = Math.max(0, lastStart + 350 - Date.now())
    lastStart = Date.now() + wait
    setTimeout(() => {
        job.fn().then(job.resolve, job.reject).finally(() => {
            active--
            pump()
        })
    }, wait)
}

export function clearLastfmCache(keepNowPlaying = false) {
    if (!keepNowPlaying) return cache.clear()
    for (const key of cache.keys()) if (!key.startsWith(`${NOW_BASE}/api/widgets/lastfm/`)) cache.delete(key)
}

export function validLastfmUsername(username) {
    return /^[A-Za-z0-9_-]{1,30}$/.test(String(username || ''))
}

function decodeEntities(value = '') {
    const codePoint = n => n > 0 && n <= 0x10FFFF && !(n >= 0xD800 && n <= 0xDFFF) ? String.fromCodePoint(n) : ''
    return String(value)
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => codePoint(parseInt(n, 16)))
        .replace(/&#(\d+);/g, (_, n) => codePoint(Number(n)))
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
}

function textOf(html = '') {
    return decodeEntities(String(html)
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim()
}

function attr(tag = '', name) {
    const match = String(tag).match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))
    return decodeEntities(match?.[1] ?? match?.[2] ?? '')
}

function classBlock(html, className) {
    const pattern = new RegExp(`<([a-z0-9]+)\\b[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/\\1>`, 'i')
    return html.match(pattern)?.[2] || ''
}

function anchorIn(html, className) {
    const block = className ? classBlock(html, className) : html
    const match = block.match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i)
    if (!match) return { name: textOf(block), href: '' }
    return { name: attr(match[1], 'title') || textOf(match[2]), href: attr(match[1], 'href') }
}

function imageIn(html) {
    const match = html.match(/<img\b([^>]*)>/i)
    if (!match) return { img: null, alt: '' }
    const srcset = attr(match[1], 'srcset')
    const src = srcset ? srcset.split(',').pop().trim().split(/\s+/)[0] : attr(match[1], 'src')
    const img = src ? src.replace(/\/i\/u\/(?:64s|64x64|174s|300x300)\//, '/i/u/300x300/') : null
    return { img: img && !img.includes('/noimage/') ? img : null, alt: attr(match[1], 'alt') }
}

function parseCount(value = '') {
    const match = String(value).replace(/\u00a0/g, ' ').match(/([\d][\d.,\s]*)\s*(?:scrobbles?|plays?)?/i)
    if (!match) return 0
    return Number(match[1].replace(/[.,\s]/g, '')) || 0
}

function parseTimestamp(row) {
    const direct = row.match(/\bdata-timestamp\s*=\s*["'](\d{9,13})["']/i)?.[1]
    if (direct) return direct.length > 10 ? Math.floor(Number(direct) / 1000) : Number(direct)
    const block = classBlock(row, 'chartlist-timestamp')
    const title = block.match(/\btitle\s*=\s*["']([^"']+)["']/i)?.[1] || ''
    const clean = decodeEntities(title).trim()
    const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }
    let match = clean.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})\s*(am|pm)?)?/i)
    if (!match) match = clean.match(/([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})\s*(am|pm)?)?/i)
        ? (() => {
            const m = clean.match(/([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})\s*(am|pm)?)?/i)
            return [m[0], m[2], m[1], m[3], m[4], m[5], m[6]]
        })()
        : null
    if (!match) {
        const parsed = Date.parse(clean)
        return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : 0
    }
    let hour = Number(match[4] || 0)
    if (/pm/i.test(match[6] || '') && hour < 12) hour += 12
    if (/am/i.test(match[6] || '') && hour === 12) hour = 0
    return Math.floor(Date.UTC(Number(match[3]), months[match[2].slice(0, 3).toLowerCase()] || 0, Number(match[1]), hour, Number(match[5] || 0)) / 1000)
}

function rowsOf(html) {
    return [...String(html).matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi)]
        .filter(match => /\bchartlist-row\b/.test(attr(match[1], 'class')))
        .map(match => ({ attrs: match[1], html: match[2] }))
}

function parseRecentRows(html) {
    return rowsOf(html).map(({ attrs, html: row }) => {
        const name = anchorIn(row, 'chartlist-name')
        const artist = anchorIn(row, 'chartlist-artist')
        const image = imageIn(classBlock(row, 'chartlist-image') || row)
        const nowPlaying = /\bchartlist-row--now-scrobbling\b/.test(attr(attrs, 'class')) || /scrobbling now/i.test(textOf(classBlock(row, 'chartlist-timestamp')))
        return {
            name: name.name,
            artist: artist.name,
            album: image.alt || '',
            img: image.img,
            uts: nowPlaying ? Math.floor(Date.now() / 1000) : parseTimestamp(attrs + row),
            nowPlaying,
            loved: /\bloves this track\b/i.test(row) && !/doesn(?:'|&#39;)t love this track/i.test(row),
            url: name.href ? new URL(name.href, BASE).href : null
        }
    }).filter(track => track.name && track.artist)
}

function parseTopRows(html, kind) {
    return rowsOf(html).map(({ html: row }) => {
        const name = anchorIn(row, 'chartlist-name')
        const artist = anchorIn(row, 'chartlist-artist')
        const image = imageIn(classBlock(row, 'chartlist-image') || row)
        const countText = textOf(classBlock(row, 'chartlist-count-bar-value') || classBlock(row, 'chartlist-bar') || row)
        const countMatch = countText.match(/([\d][\d.,\s]*)\s*(?:scrobbles?|plays?)/i)
        return {
            name: name.name,
            artist: kind === 'artists' ? '' : artist.name,
            album: kind === 'tracks' ? image.alt || '' : '',
            playcount: countMatch ? parseCount(countMatch[0]) : 0,
            img: image.img,
            url: name.href ? new URL(name.href, BASE).href : null
        }
    }).filter(item => item.name && item.playcount > 0)
}

function sectionAfterHeading(html, heading) {
    const pattern = new RegExp(`<h[1-6]\\b[^>]*>\\s*${heading}\\s*<\\/h[1-6]>`, 'i')
    const match = pattern.exec(html)
    if (!match) return ''
    const rest = html.slice(match.index + match[0].length)
    const next = rest.search(/<h[1-6]\b[^>]*>\s*(?:Top Artists|Top Albums|Top Tracks|Recent Tracks|About Me|Listening Reports|Events)\s*<\/h[1-6]>/i)
    return next >= 0 ? rest.slice(0, next) : rest
}

function isLoginWall(html, finalUrl = '') {
    return /\/login(?:\?|$)/i.test(finalUrl) || /<title>[^<]*(?:log in|login)[^<]*<\/title>/i.test(html) && !/chartlist-row/i.test(html)
}

const cookies = new Map()
for (const pair of String(process.env.LASTFM_COOKIES || '').split(';')) {
    const eq = pair.indexOf('=')
    if (eq <= 0) continue
    const name = pair.slice(0, eq).trim()
    const value = pair.slice(eq + 1).trim()
    if (['sessionid', 'csrftoken', 'fsuid', 'lfmanon'].includes(name) && value) cookies.set(name, value)
}
export function hasLastfmSession() {
    return cookies.has('sessionid')
}

function storeCookies(headers) {
    const values = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : []
    for (const value of values) {
        const pair = String(value).split(';')[0]
        const eq = pair.indexOf('=')
        if (eq <= 0) continue
        const name = pair.slice(0, eq).trim()
        const cookieValue = pair.slice(eq + 1).trim()
        if (!cookieValue || /max-age=0(?:;|$)/i.test(value)) cookies.delete(name)
        else cookies.set(name, cookieValue)
    }
}

async function rawRequest(url, options = {}) {
    let target = url
    let method = options.method || 'GET'
    let body = options.body || null
    for (let redirect = 0; redirect <= 5; redirect++) {
        const ctl = new AbortController()
        const timer = setTimeout(() => ctl.abort(), 12000)
        try {
            const headers = {
                'User-Agent': UA,
                Accept: options.accept || 'text/html,application/xhtml+xml,application/json',
                'Accept-Language': 'en-GB,en;q=0.9,it;q=0.8'
            }
            if (options.sendCookies !== false && cookies.size) headers.Cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ')
            if (body) headers['Content-Type'] = options.contentType || 'application/json'
            Object.assign(headers, options.headers || {})
            const res = await fetch(target, { method, body, signal: ctl.signal, redirect: 'manual', headers })
            if (options.sendCookies !== false) storeCookies(res.headers)
            const location = res.headers.get('location')
            if ([301, 302, 303, 307, 308].includes(res.status) && location) {
                const next = new URL(location, target)
                if (next.origin !== (options.allowedOrigin || BASE)) throw new Error('Redirect Last.fm non previsto')
                await res.body?.cancel().catch(() => {})
                if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
                    method = 'GET'
                    body = null
                }
                target = next.href
                continue
            }
            const chunks = []
            let size = 0
            if (res.body) {
                for await (const chunk of res.body) {
                    size += chunk.length
                    if (size > 4000000) throw new Error('Pagina Last.fm troppo grande')
                    chunks.push(chunk)
                }
            }
            return { status: res.status, html: Buffer.concat(chunks).toString('utf8'), url: target, headers: res.headers }
        } finally {
            clearTimeout(timer)
        }
    }
    throw new Error('Troppi redirect Last.fm')
}

function isChallenge(html = '') {
    return html.includes('/_fs-ch-') || /<title>\s*Client Challenge\s*<\/title>/i.test(html)
}

function readJsonValue(text, start) {
    let index = start
    while (/\s/.test(text[index] || '')) index++
    const from = index
    if (text[index] === '"' ) {
        index++
        while (index < text.length) {
            if (text[index] === '\\') index += 2
            else if (text[index++] === '"') break
        }
    } else if (text[index] === '[' || text[index] === '{') {
        let depth = 0
        let inString = false
        while (index < text.length) {
            const char = text[index++]
            if (inString) {
                if (char === '\\') index++
                else if (char === '"') inString = false
            } else if (char === '"') inString = true
            else if (char === '[' || char === '{') depth++
            else if ((char === ']' || char === '}') && --depth === 0) break
        }
    } else {
        while (index < text.length && !/[\s,)]/.test(text[index])) index++
    }
    return { value: JSON.parse(text.slice(from, index)), end: index }
}

function parseChallenge(script) {
    const matches = [...script.matchAll(/(?:^|[;\n])\s*(?:window\.)?init\s*\(/g)]
    if (!matches.length) throw new Error('Challenge Last.fm non riconosciuta')
    let index = matches.at(-1).index + matches.at(-1)[0].length
    const values = []
    for (let i = 0; i < 3; i++) {
        if (i > 0) {
            while (/\s/.test(script[index] || '')) index++
            if (script[index++] !== ',') throw new Error('Challenge Last.fm non valida')
        }
        const parsed = readJsonValue(script, index)
        values.push(parsed.value)
        index = parsed.end
    }
    const [tasks, token, prefix] = values
    if (!Array.isArray(tasks) || !tasks.length || tasks.length > 4 || !token || !prefix) throw new Error('Challenge Last.fm non valida')
    return { tasks, token, prefix }
}

function solveChallenge(task) {
    if (task?.ty !== 'pow') throw new Error('Tipo di challenge Last.fm non supportato')
    const data = task.data || {}
    if (!data.base || data.base.length > 256 || !/^[a-f0-9]{64}$/i.test(data.hash || '') || !data.hmac || data.hmac.length > 256 || !data.expires) throw new Error('Parametri challenge Last.fm non validi')
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    for (const first of alphabet) {
        for (const second of alphabet) {
            const answer = first + second
            if (createHash('sha256').update(data.base + answer).digest('hex') === data.hash.toLowerCase()) {
                return { ty: 'pow', base: data.base, answer, hmac: data.hmac, expires: data.expires }
            }
        }
    }
    throw new Error('Challenge Last.fm non supportata')
}

async function verifyChallenge(page) {
    const candidates = []
    for (const match of page.matchAll(/<script\b([^>]*)>/gi)) candidates.push(attr(match[1], 'src'))
    for (const match of page.matchAll(/\bsrc\s*=\s*["']([^"']+)["']/gi)) candidates.push(match[1])
    const scriptPath = candidates.find(candidate => /^\/_fs-ch-[A-Za-z0-9_-]+\/script\.js(?:\?.*)?$/.test(candidate))
    if (!scriptPath) throw new Error('Script challenge Last.fm non riconosciuto')
    const scriptUrl = new URL(scriptPath, BASE)
    const script = await rawRequest(scriptUrl.href)
    if (script.status !== 200) throw new Error(`Challenge Last.fm HTTP ${script.status}`)
    let { tasks, token, prefix } = parseChallenge(script.html)
    const expectedPrefix = scriptUrl.pathname.replace(/\/script\.js$/, '')
    if (prefix !== expectedPrefix) throw new Error('Endpoint challenge Last.fm non previsto')
    for (let round = 0; round < 3; round++) {
        const answers = []
        for (const task of tasks) {
            if (task?.ty === 'pow') answers.push(solveChallenge(task))
            else if (task?.ty === 'pat') {
                const pat = await rawRequest(`${BASE}${prefix}/pat?token=${enc(token)}`, { method: 'POST', body: JSON.stringify({}) })
                let auth = ''
                try { auth = JSON.parse(pat.html).auth || '' } catch {}
                answers.push({ ty: 'pat', auth })
            } else if (/captcha/i.test(String(task?.ty || ''))) throw new Error('Last.fm chiede un CAPTCHA: login automatico bloccato, riprova più tardi o usa un computer')
            else throw new Error('Last.fm chiede una verifica browser/CAPTCHA: login automatico bloccato, riprova più tardi o usa un computer')
        }
        const response = await rawRequest(`${BASE}${prefix}/fst-post-back`, {
            method: 'POST',
            body: JSON.stringify({ token, data: answers })
        })
        if (response.status !== 200) throw new Error(`Verifica Last.fm HTTP ${response.status}`)
        const result = JSON.parse(response.html)
        if (result.status === 'success') return
        if (!Array.isArray(result.ch) || !result.ch.length || result.ch.length > 4 || !result.tok) throw new Error('Verifica Last.fm rifiutata')
        tasks = result.ch
        token = result.tok
    }
    throw new Error('Verifica Last.fm non completata')
}

function parseLoginForm(html, pageUrl = `${BASE}/login`) {
    const forms = [...String(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)]
    for (const [, formAttrs, block] of forms) {
        const inputs = [...block.matchAll(/<input\b([^>]*)>/gi)].map(([, attrs]) => ({
            name: attr(attrs, 'name'),
            type: (attr(attrs, 'type') || 'text').toLowerCase(),
            value: attr(attrs, 'value'),
            checked: /\bchecked\b/i.test(attrs)
        })).filter(input => input.name)
        const password = inputs.find(input => input.type === 'password')
        if (!password) continue
        const username = inputs.find(input => /user|email|login/i.test(input.name) && !['hidden', 'password', 'checkbox', 'submit'].includes(input.type))
            || inputs.find(input => ['text', 'email'].includes(input.type))
        if (!username) continue
        const action = new URL(attr(formAttrs, 'action') || pageUrl, pageUrl)
        if (action.origin !== BASE) throw new Error('Form login Last.fm non previsto')
        return { action: action.href, inputs, usernameName: username.name, passwordName: password.name }
    }
    return null
}

function loginError(html) {
    const text = textOf(html)
    if (/captcha|recaptcha|hcaptcha|verify you are human|verifica.*umano/i.test(html)) return 'Last.fm chiede un CAPTCHA: login automatico bloccato, riprova più tardi o usa un computer'
    if (/incorrect|invalid|wrong|not match|check your|credenziali|password.*(?:errata|sbagliata)|username.*(?:errato|sbagliato)/i.test(text)) return 'Username o password Last.fm non corretti'
    return 'Login Last.fm non riuscito: sessione non creata'
}

export function exportLastfmSessionCookies() {
    if (!cookies.has('sessionid')) return ''
    const selected = ['sessionid', 'csrftoken', 'fsuid'].filter(name => cookies.has(name)).map(name => `${name}=${cookies.get(name)}`)
    selected.push('lfmanon=0')
    return selected.join('; ')
}

export async function loginLastfm(username, password) {
    const loginName = String(username || '').trim()
    if (!loginName || !password) throw new Error('Username e password Last.fm obbligatori')
    cookies.delete('sessionid')
    cookies.delete('lfmanon')
    clearLastfmCache()
    for (let attempt = 0; attempt < 2; attempt++) {
        let page = await rawRequest(`${BASE}/login`)
        if (isChallenge(page.html)) {
            await verifyChallenge(page.html)
            page = await rawRequest(`${BASE}/login`)
        }
        if (isChallenge(page.html)) throw new Error('Last.fm chiede una verifica browser/CAPTCHA: login automatico bloccato, riprova più tardi o usa un computer')
        if (page.status !== 200) throw new Error(`Pagina login Last.fm HTTP ${page.status}`)
        const form = parseLoginForm(page.html, page.url)
        if (!form) throw new Error(loginError(page.html))
        const data = new URLSearchParams()
        for (const input of form.inputs) {
            if (input.type === 'hidden') data.set(input.name, input.value)
            else if (input.type === 'checkbox' && /remember|stay|persistent/i.test(input.name)) data.set(input.name, input.value || 'on')
            else if (input.checked && ['checkbox', 'radio'].includes(input.type)) data.set(input.name, input.value || 'on')
        }
        if (![...data.keys()].some(name => /csrf/i.test(name)) && cookies.has('csrftoken')) data.set('csrfmiddlewaretoken', cookies.get('csrftoken'))
        data.set(form.usernameName, loginName)
        data.set(form.passwordName, password)
        const result = await rawRequest(form.action, {
            method: 'POST',
            body: data.toString(),
            contentType: 'application/x-www-form-urlencoded',
            headers: { Referer: page.url, Origin: BASE }
        })
        if (isChallenge(result.html)) {
            if (attempt === 0) {
                await verifyChallenge(result.html)
                continue
            }
            throw new Error('Last.fm chiede una verifica browser/CAPTCHA: login automatico bloccato, riprova più tardi o usa un computer')
        }
        if (!cookies.has('sessionid') || parseLoginForm(result.html, result.url)) throw new Error(loginError(result.html))
        cookies.set('lfmanon', '0')
        clearLastfmCache()
        let canonical = validLastfmUsername(loginName) ? loginName : ''
        const profileLink = result.html.match(/href=["'](?:https:\/\/www\.last\.fm)?\/user\/([A-Za-z0-9_-]{1,30})(?:["'/?#])/i)?.[1]
        if (profileLink) canonical = decodeURIComponent(profileLink)
        if (!canonical) {
            const home = await rawRequest(`${BASE}/home`)
            if (!isChallenge(home.html)) canonical = home.html.match(/href=["'](?:https:\/\/www\.last\.fm)?\/user\/([A-Za-z0-9_-]{1,30})(?:["'/?#])/i)?.[1] || ''
        }
        if (!canonical) throw new Error('Login riuscito ma username Last.fm non riconosciuto: riprova usando lo username, non email')
        return { username: canonical, cookies: exportLastfmSessionCookies() }
    }
    throw new Error('Login Last.fm non riuscito')
}

async function fetchPage(path, ttl = 300000) {
    const url = `${BASE}${path}`
    const now = Date.now()
    const hit = cache.get(url)
    if (hit && now - hit.timestamp < ttl) return hit.data
    if (inflight.has(url)) return inflight.get(url)
    const job = limited(async () => {
        let lastError = null
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                let res = await rawRequest(url)
                if (isChallenge(res.html)) {
                    await verifyChallenge(res.html)
                    res = await rawRequest(url)
                    if (isChallenge(res.html)) return { status: 403, html: '', url, error: 'challenge', stale: false }
                }
                const out = { status: res.status, html: res.html, url: res.url || url, stale: false }
                if (res.status === 429 || res.status === 503) {
                    const retry = Math.min(5000, Math.max(500, (Number(res.headers.get('retry-after')) || 1) * 1000))
                    if (attempt === 0) {
                        await sleep(retry)
                        continue
                    }
                }
                if (res.status === 200 || res.status === 404) setCache(url, out)
                return out
            } catch (error) {
                lastError = error
                if (/challenge|verifica last\.fm/i.test(error?.message || '')) {
                    if (hit) return { ...hit.data, stale: true }
                    return { status: 403, html: '', url, error: 'challenge', stale: false }
                }
                if (attempt === 0) await sleep(600)
            }
        }
        if (hit) return { ...hit.data, stale: true }
        return { status: 0, html: '', url, error: lastError?.message || 'rete', stale: false }
    }).finally(() => inflight.delete(url))
    inflight.set(url, job)
    return job
}


function xmlText(value = '') {
    const cdata = String(value).match(/<!\[CDATA\[([\s\S]*?)\]\]>/)?.[1]
    return decodeEntities(cdata ?? String(value).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function xmlValue(xml, tag) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const match = String(xml).match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'))
    return match ? xmlText(match[1]) : ''
}

function parseRssFeed(xml) {
    if (!/<rss\b/i.test(xml) || !/<channel>/i.test(xml)) return null
    const channel = xml.match(/<channel>([\s\S]*?)<\/channel>/i)?.[1] || ''
    const beforeItems = channel.split(/<item>/i)[0]
    const items = [...channel.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(([, item]) => {
        const enclosure = item.match(/<enclosure\b([^>]*)\/?\s*>/i)?.[1] || ''
        const img = attr(enclosure, 'url')
        return {
            title: xmlValue(item, 'title'),
            pubDate: xmlValue(item, 'pubDate'),
            link: xmlValue(item, 'link'),
            artist: xmlValue(item, 'lfm:artist'),
            artistUrl: xmlValue(item, 'lfm:artist_url'),
            artistMbid: xmlValue(item, 'lfm:artist_mbid') || null,
            track: xmlValue(item, 'lfm:track'),
            trackUrl: xmlValue(item, 'lfm:track_url'),
            mbid: xmlValue(item, 'lfm:mbid') || null,
            album: xmlValue(item, 'lfm:album'),
            albumMbid: xmlValue(item, 'lfm:album_mbid') || null,
            dateUts: Number(xmlValue(item, 'lfm:date_uts')) || 0,
            playcount: Number(xmlValue(item, 'lfm:playcount')) || 0,
            rank: Number(xmlValue(item, 'lfm:rank')) || 0,
            img: img ? img.replace(/\/i\/u\/(?:64s|64x64|174s|300x300)\//, '/i/u/300x300/') : null
        }
    })
    return {
        total: Number(xmlValue(beforeItems, 'lfm:total')) || 0,
        user: xmlValue(beforeItems, 'lfm:user'),
        items
    }
}

function rssTrack(item, loved = false) {
    const parsed = Date.parse(item.pubDate)
    return {
        name: item.track,
        artist: item.artist,
        album: item.album || '',
        img: item.img,
        uts: item.dateUts || (Number.isFinite(parsed) ? Math.floor(parsed / 1000) : 0),
        nowPlaying: false,
        loved,
        url: item.trackUrl || item.link || null,
        mbid: item.mbid,
        artistMbid: item.artistMbid,
        albumMbid: item.albumMbid
    }
}

async function fetchFeed(path, ttl = 300000) {
    const url = `${RSS_BASE}${path}`
    const now = Date.now()
    const hit = cache.get(url)
    if (hit && now - hit.timestamp < ttl) return hit.data
    if (inflight.has(url)) return inflight.get(url)
    const job = limited(async () => {
        let lastError = null
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const res = await rawRequest(url, { sendCookies: false, allowedOrigin: RSS_BASE, accept: 'application/rss+xml,application/xml,text/xml' })
                const feed = res.status === 200 ? parseRssFeed(res.html) : null
                const out = { status: feed ? 200 : res.status === 200 ? 502 : res.status, feed, stale: false, source: 'rss' }
                if ((res.status === 429 || res.status === 503) && attempt === 0) {
                    await sleep(Math.min(5000, Math.max(500, (Number(res.headers.get('retry-after')) || 1) * 1000)))
                    continue
                }
                if (out.status === 200 || out.status === 404) setCache(url, out)
                return out
            } catch (error) {
                lastError = error
                if (attempt === 0) await sleep(600)
            }
        }
        if (hit) return { ...hit.data, stale: true }
        return { status: 0, feed: null, stale: false, source: 'rss', error: lastError?.message || 'rete' }
    }).finally(() => inflight.delete(url))
    inflight.set(url, job)
    return job
}

export async function getLastfmNowPlaying(username, ttl = 20000) {
    if (!validLastfmUsername(username)) return { status: 404, track: null, nowPlaying: false }
    const url = `${NOW_BASE}/api/widgets/lastfm/${enc(username)}.json`
    const hit = cache.get(url)
    if (hit && Date.now() - hit.timestamp < ttl) return hit.data
    if (inflight.has(url)) return inflight.get(url)
    const job = limited(async () => {
        let lastError = null
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const res = await rawRequest(url, { sendCookies: false, allowedOrigin: NOW_BASE, accept: 'application/json' })
                if ((res.status === 429 || res.status === 503) && attempt === 0) {
                    await sleep(Math.min(5000, Math.max(500, (Number(res.headers.get('retry-after')) || 1) * 1000)))
                    continue
                }
                let data = null
                try { data = JSON.parse(res.html) } catch {}
                const item = data?.track
                const nowPlaying = item?.isNowPlaying === true
                const stamp = Number(item?.timestamp || 0)
                const track = item?.track && item?.artist ? {
                    name: String(item.track),
                    artist: String(item.artist),
                    album: String(item.album || ''),
                    img: /^https:\/\/lastfm-img\.freetls\.fastly\.net\//.test(item.imageUrl || '') ? item.imageUrl.replace(/\/i\/u\/(?:64s|64x64|174s|300x300)\//, '/i/u/300x300/') : null,
                    uts: nowPlaying ? Math.floor(Date.now() / 1000) : stamp > 9999999999 ? Math.floor(stamp / 1000) : stamp,
                    nowPlaying,
                    loved: false,
                    url: /^https:\/\/(?:www\.)?last\.fm\//.test(item.url || '') ? item.url : null
                } : null
                const out = { status: res.status === 200 && data ? 200 : res.status === 200 ? 502 : res.status, track, nowPlaying: Boolean(track?.nowPlaying), stale: false, source: 'tools4music' }
                if (out.status === 200 || out.status === 404) setCache(url, out)
                return out
            } catch (error) {
                lastError = error
                if (attempt === 0) await sleep(600)
            }
        }
        if (hit) return { ...hit.data, stale: true }
        return { status: 0, track: null, nowPlaying: false, stale: false, source: 'tools4music', error: lastError?.message || 'rete' }
    }).finally(() => inflight.delete(url))
    inflight.set(url, job)
    return job
}

async function getRssRecent(username, limit, ttl) {
    const result = await fetchFeed(`/${enc(username)}`, ttl)
    if (!result.feed) return { status: result.status || 0, tracks: [], stale: result.stale, private: false, total: 0, source: 'rss' }
    const tracks = result.feed.items.map(item => rssTrack(item)).filter(track => track.name && track.artist)
    return { status: 200, tracks: tracks.slice(0, limit), allTracks: tracks, stale: result.stale, private: false, total: result.feed.total, user: result.feed.user || username, source: 'rss' }
}

export async function getLastfmLoved(username, limit = 50, ttl = 600000) {
    if (!validLastfmUsername(username)) return { status: 404, tracks: [], total: 0 }
    const wanted = Math.max(1, Math.min(50, Number(limit) || 50))
    const result = await fetchFeed(`/${enc(username)}/loved`, ttl)
    if (!result.feed) return { status: result.status || 0, tracks: [], total: 0, stale: result.stale, source: 'rss' }
    const tracks = result.feed.items.map(item => rssTrack(item, true)).filter(track => track.name && track.artist)
    return { status: 200, tracks: tracks.slice(0, wanted), total: result.feed.total, stale: result.stale, source: 'rss' }
}

async function getRssTop(username, kind, period, limit, ttl) {
    const route = kind === 'artists' ? 'topartists' : 'toptracks'
    const result = await fetchFeed(`/${enc(username)}/${route}?period=${enc(period)}`, ttl)
    if (!result.feed) return { status: result.status || 0, items: [], stale: result.stale, periodAvailable: false, source: 'rss' }
    const items = result.feed.items.map(item => ({
        name: kind === 'artists' ? item.artist || item.title : item.track,
        artist: kind === 'artists' ? '' : item.artist,
        album: '',
        playcount: item.playcount,
        rank: item.rank,
        img: item.img,
        url: kind === 'artists' ? item.artistUrl || item.link || null : item.trackUrl || item.link || null,
        mbid: kind === 'artists' ? item.artistMbid : item.mbid,
        artistMbid: item.artistMbid
    })).filter(item => item.name && item.playcount > 0)
    return { status: 200, items: items.slice(0, limit), stale: result.stale, periodAvailable: true, total: result.feed.total, source: 'rss' }
}

function userPath(username, suffix = '') {
    return `/user/${enc(username)}${suffix}`
}

async function getScrapedProfile(username, ttl = 300000) {
    if (!validLastfmUsername(username)) return { status: 404, profile: null }
    const page = await fetchPage(userPath(username), ttl)
    if (page.status !== 200 || isLoginWall(page.html, page.url)) return { status: page.status || 0, profile: null, stale: page.stale, error: page.error || null }
    const html = page.html
    const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*href="[^"]*\/user\/([^"/?#]+)/i)?.[1]
    const name = canonical ? decodeURIComponent(canonical) : username
    const metadata = [...html.matchAll(/<li\b[^>]*class="[^"]*header-metadata-item[^"]*"[^>]*>([\s\S]*?)<\/li>/gi)]
    const stats = {}
    for (const [, block] of metadata) {
        const title = textOf(classBlock(block, 'header-metadata-title')).toLowerCase()
        const value = textOf(classBlock(block, 'header-metadata-display') || block)
        if (title) stats[title] = parseCount(value)
    }
    const allText = textOf(html)
    const sinceText = textOf(classBlock(html, 'header-scrobble-since') || classBlock(html, 'header-scrobbling-since'))
    const sinceMatch = `${sinceText} ${allText}`.match(/scrobbling since\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|\d{4})/i)
    let since = null
    if (sinceMatch) {
        const parsed = Date.parse(sinceMatch[1].length === 4 ? `${sinceMatch[1]}-01-01T00:00:00Z` : `${sinceMatch[1]} UTC`)
        if (Number.isFinite(parsed)) since = Math.floor(parsed / 1000)
    }
    const recentSection = sectionAfterHeading(html, 'Recent Tracks')
    if (!canonical && !metadata.length) return { status: 502, profile: null, stale: page.stale, error: 'layout' }
    return {
        status: 200,
        stale: page.stale,
        profile: {
            name,
            playcount: stats.scrobbles || stats.scrobble || 0,
            artistCount: stats.artists || stats.artist || 0,
            lovedCount: stats['loved tracks'] || stats.loved || 0,
            since,
            url: `${BASE}/user/${enc(name)}`,
            recentPrivate: /recent tracks are set to private/i.test(allText),
            recent: parseRecentRows(recentSection || html).slice(0, 10)
        }
    }
}

async function getScrapedRecent(username, limit = 10, ttl = 30000) {
    if (!validLastfmUsername(username)) return { status: 404, tracks: [] }
    const wanted = Math.max(1, Math.min(200, Number(limit) || 10))
    if (wanted <= 10) {
        const partial = await fetchPage(userPath(username, '/partial/recenttracks?ajax=1'), ttl)
        const partialRows = partial.status === 200 && !isLoginWall(partial.html, partial.url) ? parseRecentRows(partial.html) : []
        if (partialRows.length) return { status: 200, tracks: partialRows.slice(0, wanted), stale: partial.stale, private: false }
        if (partial.status === 404) return { status: 404, tracks: [], stale: partial.stale, private: false }
    }
    const pages = Math.ceil(wanted / 50)
    const tracks = []
    let status = 200
    let stale = false
    for (let pageNo = 1; pageNo <= pages; pageNo++) {
        const suffix = `/library${pageNo > 1 ? `?page=${pageNo}` : ''}`
        const page = await fetchPage(userPath(username, suffix), ttl)
        status = page.status
        stale = stale || page.stale
        if (page.status !== 200 || isLoginWall(page.html, page.url)) {
            if (pageNo === 1) {
                const profile = await getScrapedProfile(username, Math.max(ttl, 60000))
                if (profile.profile?.recent?.length) return { status: 200, tracks: profile.profile.recent.slice(0, wanted), stale: profile.stale, private: false }
                return { status: profile.status || page.status || 0, tracks: [], stale, private: Boolean(profile.profile?.recentPrivate) }
            }
            break
        }
        const rows = parseRecentRows(page.html)
        if (!rows.length && pageNo === 1) {
            const profile = await getScrapedProfile(username, Math.max(ttl, 60000))
            if (profile.profile?.recent?.length) return { status: 200, tracks: profile.profile.recent.slice(0, wanted), stale: profile.stale, private: false }
            return { status: 200, tracks: [], stale, private: Boolean(profile.profile?.recentPrivate) || /recent tracks are set to private/i.test(textOf(page.html)) }
        }
        tracks.push(...rows)
        if (rows.length < 50) break
    }
    return { status, tracks: tracks.slice(0, wanted), stale, private: false }
}

async function getScrapedTop(username, kind, period = '7day', limit = 9, ttl = 600000) {
    if (!validLastfmUsername(username) || !['artists', 'albums', 'tracks'].includes(kind)) return { status: 404, items: [] }
    const preset = PERIODS[period] || PERIODS['7day']
    const wanted = Math.max(1, Math.min(1000, Number(limit) || 9))
    const pages = Math.ceil(wanted / 50)
    const items = []
    let status = 200
    let stale = false
    for (let pageNo = 1; pageNo <= pages; pageNo++) {
        const query = new URLSearchParams()
        if (preset !== 'ALL') query.set('date_preset', preset)
        if (pageNo > 1) query.set('page', String(pageNo))
        const suffix = `/library/${kind}${query.size ? `?${query}` : ''}`
        const page = await fetchPage(userPath(username, suffix), ttl)
        status = page.status
        stale = stale || page.stale
        if (page.status !== 200 || isLoginWall(page.html, page.url)) break
        const rows = parseTopRows(page.html, kind)
        items.push(...rows)
        if (rows.length < 50) break
    }
    if (items.length) return { status: 200, items: items.slice(0, wanted), stale, periodAvailable: true }
    const heading = { artists: 'Top Artists', albums: 'Top Albums', tracks: 'Top Tracks' }[kind]
    const param = `${kind}_date_preset`
    const query = preset === 'ALL' ? '' : `?${param}=${preset}`
    const profilePage = await fetchPage(`${userPath(username)}${query}`, ttl)
    if (profilePage.status === 200 && !isLoginWall(profilePage.html, profilePage.url)) {
        const section = sectionAfterHeading(profilePage.html, heading)
        const rows = parseTopRows(section, kind)
        if (rows.length) return { status: 200, items: rows.slice(0, wanted), stale: profilePage.stale, periodAvailable: true }
        if (preset === 'ALL' && section) return { status: 200, items: [], stale: profilePage.stale, periodAvailable: true }
    }
    return { status: status || profilePage.status || 0, items: [], stale, periodAvailable: false }
}

async function getScrapedListensBetween(username, fromTs, toTs, maxPages = 20) {
    const tracks = []
    let complete = false
    let status = 200
    for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
        const query = new URLSearchParams()
        if (hasLastfmSession()) {
            query.set('from', String(Math.floor(fromTs)))
            query.set('to', String(Math.floor(toTs)))
        }
        if (pageNo > 1) query.set('page', String(pageNo))
        const page = await fetchPage(userPath(username, `/library${query.size ? `?${query}` : ''}`), 60000)
        status = page.status
        if (page.status !== 200 || isLoginWall(page.html, page.url)) break
        const rows = parseRecentRows(page.html).filter(track => !track.nowPlaying && track.uts > 0)
        if (!rows.length) {
            complete = pageNo === 1
            break
        }
        if (hasLastfmSession() && rows.some(track => track.uts < fromTs || track.uts > toTs) && pageNo === 1 && rows.every(track => track.uts > toTs)) break
        for (const track of rows) if (track.uts >= fromTs && track.uts <= toTs) tracks.push(track)
        const oldest = Math.min(...rows.map(track => track.uts))
        if (oldest < fromTs || rows.length < 50) {
            complete = true
            break
        }
    }
    return { status, tracks, complete }
}


export async function getLastfmProfile(username, ttl = 300000) {
    if (!validLastfmUsername(username)) return { status: 404, profile: null }
    if (hasLastfmSession()) {
        const scraped = await getScrapedProfile(username, ttl)
        if (scraped.profile) return { ...scraped, source: 'lastfm-session' }
    }
    const [recent, loved] = await Promise.all([
        getRssRecent(username, 10, Math.max(ttl, 30000)),
        getLastfmLoved(username, 1, Math.max(ttl, 60000))
    ])
    if (recent.status === 200) {
        return {
            status: 200,
            stale: recent.stale,
            source: 'rss',
            profile: {
                name: recent.user || username,
                playcount: recent.total || 0,
                artistCount: 0,
                lovedCount: loved.total || 0,
                since: null,
                url: `${BASE}/user/${enc(recent.user || username)}`,
                recentPrivate: false,
                recent: recent.tracks
            }
        }
    }
    if (recent.status === 404 && loved.status === 404) return { status: 404, profile: null, source: 'rss' }
    const scraped = await getScrapedProfile(username, ttl)
    return { ...scraped, source: hasLastfmSession() ? 'lastfm-session' : 'lastfm-public' }
}

export async function getLastfmRecent(username, limit = 10, ttl = 30000) {
    if (!validLastfmUsername(username)) return { status: 404, tracks: [] }
    const wanted = Math.max(1, Math.min(200, Number(limit) || 10))
    if (hasLastfmSession()) {
        const scraped = await getScrapedRecent(username, wanted, ttl)
        if (scraped.tracks?.length) return { ...scraped, source: 'lastfm-session' }
        const rss = await getRssRecent(username, wanted, ttl)
        if (rss.status === 200) return rss
        return { ...scraped, source: 'lastfm-session' }
    }
    const rss = await getRssRecent(username, wanted, ttl)
    if (rss.status === 200 && (rss.tracks.length || rss.total === 0)) return rss
    const scraped = await getScrapedRecent(username, wanted, ttl)
    if (scraped.tracks?.length || scraped.status === 404 || scraped.private) return { ...scraped, source: 'lastfm-public' }
    return rss.status ? rss : { ...scraped, source: 'lastfm-public' }
}

export async function getLastfmTop(username, kind, period = '7day', limit = 9, ttl = 600000) {
    if (!validLastfmUsername(username) || !['artists', 'albums', 'tracks'].includes(kind)) return { status: 404, items: [] }
    const wanted = Math.max(1, Math.min(1000, Number(limit) || 9))
    const safePeriod = PERIODS[period] ? period : '7day'
    if (kind !== 'albums' && !(hasLastfmSession() && wanted > 50)) {
        const rss = await getRssTop(username, kind, safePeriod, wanted, ttl)
        if (rss.status === 200) return rss
        if (rss.status === 404) {
            const scraped = await getScrapedTop(username, kind, safePeriod, wanted, ttl)
            return scraped.items?.length ? { ...scraped, source: 'lastfm-public' } : rss
        }
    }
    const scraped = await getScrapedTop(username, kind, safePeriod, wanted, ttl)
    if (scraped.items?.length || kind === 'albums') return { ...scraped, source: hasLastfmSession() ? 'lastfm-session' : 'lastfm-public' }
    const rss = await getRssTop(username, kind, safePeriod, wanted, ttl)
    return rss.status === 200 ? rss : { ...scraped, source: hasLastfmSession() ? 'lastfm-session' : 'lastfm-public' }
}

export async function getLastfmListensBetween(username, fromTs, toTs, maxPages = 20) {
    if (!validLastfmUsername(username)) return { status: 404, tracks: [], complete: false }
    const rss = await getRssRecent(username, 50, 30000)
    if (rss.status === 200) {
        const all = rss.allTracks || rss.tracks
        const tracks = all.filter(track => track.uts >= fromTs && track.uts <= toTs)
        const oldest = all.length ? Math.min(...all.map(track => track.uts || Infinity)) : 0
        const complete = !all.length || oldest < fromTs || all.length >= rss.total
        if (complete && !hasLastfmSession()) return { status: 200, tracks, complete: true, source: 'rss' }
        const scraped = await getScrapedListensBetween(username, fromTs, toTs, maxPages)
        if (scraped.tracks?.length || scraped.complete) {
            const merged = new Map()
            for (const track of [...tracks, ...scraped.tracks]) merged.set(`${track.uts}|${track.artist}|${track.name}`, track)
            return { status: 200, tracks: [...merged.values()].sort((a, b) => b.uts - a.uts), complete: Boolean(scraped.complete || complete), source: hasLastfmSession() ? 'rss+lastfm-session' : 'rss+lastfm-public' }
        }
        return { status: 200, tracks, complete, source: 'rss' }
    }
    const scraped = await getScrapedListensBetween(username, fromTs, toTs, maxPages)
    return { ...scraped, source: hasLastfmSession() ? 'lastfm-session' : 'lastfm-public' }
}

export async function countLastfmSince(username, fromTs, maxPages = 20) {
    const result = await getLastfmListensBetween(username, fromTs, Math.floor(Date.now() / 1000) + 60, maxPages)
    return { count: result.tracks.length, complete: result.complete, status: result.status }
}

async function externalJson(url, options = {}) {
    for (let attempt = 0; attempt < 2; attempt++) {
        const ctl = new AbortController()
        const timer = setTimeout(() => ctl.abort(), 12000)
        try {
            const res = await fetch(url, { ...options, signal: ctl.signal, headers: { 'User-Agent': UA, Accept: 'application/json', ...(options.headers || {}) } })
            if (res.status === 200) return await res.json().catch(() => null)
            if (res.status < 500) return null
        } catch {
            if (attempt === 1) return null
        } finally {
            clearTimeout(timer)
        }
        await sleep(500)
    }
    return null
}

const validMbid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''))

async function listenBrainzPopularity(mbid) {
    if (!validMbid(mbid)) return null
    const data = await externalJson('https://api.listenbrainz.org/1/popularity/recording', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recording_mbids: [mbid] })
    })
    const item = Array.isArray(data) ? data.find(entry => entry?.recording_mbid === mbid) || data[0] : null
    const playcount = Number(item?.total_listen_count || 0)
    return playcount > 0 ? { total_listen_count: playcount, listeners: Number(item?.total_user_count || 0), source: 'listenbrainz' } : null
}

async function listenBrainzRecordingId(artist, title) {
    const data = await externalJson('https://labs.api.listenbrainz.org/acr-lookup/json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([{ artist_credit_name: artist, recording_name: title }])
    })
    const hit = Array.isArray(data) ? data.find(item => validMbid(item?.recording_mbid)) : null
    return hit?.recording_mbid || null
}

async function musicBrainzRecordingId(artist, title) {
    const query = `recording:"${String(title).replace(/"/g, '')}" AND artist:"${String(artist).replace(/"/g, '')}"`
    const data = await externalJson(`https://musicbrainz.org/ws/2/recording?query=${enc(query)}&limit=5&fmt=json`)
    const norm = value => String(value || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    const hit = (data?.recordings || []).find(item => norm(item.title) === norm(title) && (item['artist-credit'] || []).some(credit => norm(credit.name || credit.artist?.name) === norm(artist)))
    return validMbid(hit?.id) ? hit.id : null
}

async function lastfmTrackPageGlobal(artist, title) {
    const path = `/music/${enc(artist).replace(/%20/g, '+')}/_/${enc(title).replace(/%20/g, '+')}`
    const page = await fetchPage(path, 3600000)
    if (page.status !== 200 || isLoginWall(page.html, page.url)) return null
    const metadata = [...page.html.matchAll(/<li\b[^>]*class="[^"]*header-metadata-item[^"]*"[^>]*>([\s\S]*?)<\/li>/gi)]
    const stats = {}
    for (const [, block] of metadata) {
        const label = textOf(classBlock(block, 'header-metadata-title')).toLowerCase()
        if (label) stats[label] = parseCount(textOf(classBlock(block, 'header-metadata-display') || block))
    }
    const playcount = stats.scrobbles || stats.scrobble || 0
    return playcount ? { total_listen_count: playcount, listeners: stats.listeners || 0, source: 'lastfm' } : null
}

export async function getLastfmTrackGlobal(artist, title, mbid = null) {
    if (!artist || !title) return null
    const key = `track-global|${String(artist).toLowerCase()}|${String(title).toLowerCase()}`
    const hit = cache.get(key)
    if (hit && Date.now() - hit.timestamp < (hit.data ? 3600000 : 300000)) return hit.data
    if (inflight.has(key)) return inflight.get(key)
    const job = (async () => {
        let result = await listenBrainzPopularity(mbid)
        if (!result && !validMbid(mbid)) {
            const found = await listenBrainzRecordingId(artist, title).catch(() => null) || await musicBrainzRecordingId(artist, title).catch(() => null)
            if (found) result = await listenBrainzPopularity(found)
        }
        if (!result) result = await lastfmTrackPageGlobal(artist, title).catch(() => null)
        setCache(key, result)
        return result
    })().finally(() => inflight.delete(key))
    inflight.set(key, job)
    return job
}

export const lastfmParsers = { parseRecentRows, parseTopRows, parseLoginForm, parseRssFeed }
