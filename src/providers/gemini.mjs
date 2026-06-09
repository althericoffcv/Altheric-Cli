/**
 * gemini-scrape.mjs
 * Scraper Gemini tanpa API key — berdasarkan traffic NetHawk
 *
 * DEBUG di Termux:
 *   node gemini-scrape.mjs
 *   node gemini-scrape.mjs "tanya apa saja disini"
 *
 * Cara kerja (dari NetHawk log):
 *  1. GET  gemini.google.com  → scrape bl + f.sid dari HTML
 *  2. POST StreamGenerate     → kirim prompt, terima streaming response
 *  3. Parse wrb.fr chunks     → ekstrak teks jawaban
 */

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG
// ─────────────────────────────────────────────────────────────────────────────

const SESSION_TTL   = 6 * 60 * 60 * 1000  // re-init tiap 6 jam
const MIN_DELAY     = 3000                  // ms min antar request
const MAX_RETRY     = 3

// User-Agent persis dari NetHawk log (Linux/Chrome 139)
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36'

// ─────────────────────────────────────────────────────────────────────────────
// STATE
// ─────────────────────────────────────────────────────────────────────────────

let session = null
/*
  session = {
    bl:      string   // "boq_assistant-bard-web-server_20260603.11_p0"
    sid:     string   // f.sid dari HTML
    at:      string   // token CSRF (SNlM0e / WIZ_global_data)
    cookies: string   // raw cookie string dari Set-Cookie
    initAt:  number   // timestamp init
  }
*/

let reqId      = 1000
let lastReqAt  = 0
let reqLock    = false

// ─────────────────────────────────────────────────────────────────────────────
// LOGGER
// ─────────────────────────────────────────────────────────────────────────────

function log(tag, msg) {
  const t = new Date().toISOString().slice(11, 23)
  console.log(`\x1b[36m[${t}]\x1b[0m \x1b[33m[${tag}]\x1b[0m ${msg}`)
}

function logOk(msg)  { console.log(`\x1b[32m✓\x1b[0m ${msg}`) }
function logErr(msg) { console.log(`\x1b[31m✗\x1b[0m ${msg}`) }

// ─────────────────────────────────────────────────────────────────────────────
// STEP 1: INIT SESSION — scrape bl, f.sid, at dari halaman Gemini
// ─────────────────────────────────────────────────────────────────────────────

async function initSession() {
  log('INIT', 'Fetching gemini.google.com ...')

  const res = await fetch('https://gemini.google.com/', {
    headers: {
      'User-Agent':      UA,
      'Accept':          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept-Encoding': 'gzip, deflate, br',
    },
    redirect: 'follow',
  })

  if (!res.ok) throw new Error(`Init failed: HTTP ${res.status}`)

  // Kumpulkan cookies dari Set-Cookie header
  const setCookies = res.headers.getSetCookie?.() ?? []
  const cookieStr  = setCookies.map(c => c.split(';')[0]).join('; ')

  const html = await res.text()

  log('INIT', `HTML size: ${html.length} chars`)
  log('INIT', `Cookies: ${cookieStr.slice(0, 80)}...`)

  // ── Ekstrak bl (boq version) ────────────────────────────────────────────────
  // Dari NetHawk: bl=boq_assistant-bard-web-server_20260603.11_p0
  // Di HTML biasanya: "cfb2h":"boq_assistant-bard-web-server_XXXXXX"
  // atau langsung di script tag sebagai parameter
  let bl = html.match(/"cfb2h":"([^"]+)"/)?.[1]
           || html.match(/boq_assistant-bard-web-server_[\w.]+/)?.[0]
           || html.match(/"SNlM0e":"[^"]*".*?"cfb2h":"([^"]+)"/s)?.[1]

  // ── Ekstrak f.sid ───────────────────────────────────────────────────────────
  // Di HTML: "FdrFJe":"XXXXXXXXXXXXXXXXX"
  let sid = html.match(/"FdrFJe":"(-?\d+)"/)?.[1]
            || html.match(/"f\.sid"\s*:\s*"(-?\d+)"/)?.[1]

  // ── Ekstrak at (CSRF token) ─────────────────────────────────────────────────
  // Di HTML: "SNlM0e":"XXXXXX"
  let at = html.match(/"SNlM0e":"([^"]+)"/)?.[1]

  log('INIT', `bl  = ${bl || 'NOT FOUND'}`)
  log('INIT', `sid = ${sid || 'NOT FOUND'}`)
  log('INIT', `at  = ${at ? at.slice(0, 20) + '...' : 'NOT FOUND'}`)

  // Fallback: coba cara lain kalau token tidak ketemu
  if (!bl || !sid) {
    log('INIT', 'Primary regex failed, trying fallback...')

    // Cari di script data blob
    const scriptBlocks = html.match(/<script[^>]*>[\s\S]*?<\/script>/g) || []
    for (const block of scriptBlocks) {
      if (!bl) bl   = block.match(/boq_assistant-bard-web-server_[\w.]+/)?.[0]
      if (!sid) sid = block.match(/"f\.sid"\s*:\s*"(-?\d+)"/)?.[1]
      if (!at) at   = block.match(/"SNlM0e":"([^"]+)"/)?.[1]
      if (bl && sid) break
    }

    log('INIT', `[fallback] bl=${bl || 'NOT FOUND'} sid=${sid || 'NOT FOUND'}`)
  }

  if (!bl || !sid) {
    // Log sebagian HTML untuk debug manual
    console.log('\n── HTML sample (pertama 3000 chars) ──')
    console.log(html.slice(0, 3000))
    console.log('─────────────────────────────────────\n')
    throw new Error('Gagal ekstrak bl/sid dari HTML. Lihat sample di atas untuk debug.')
  }

  session = {
    bl,
    sid,
    at:      at || '',
    cookies: cookieStr,
    initAt:  Date.now(),
  }

  reqId = Math.floor(Math.random() * 900000) + 100000

  logOk(`Session OK → bl=${bl} | sid=${sid.slice(0, 8)}...`)
}

async function ensureSession() {
  const expired = !session || (Date.now() - session.initAt > SESSION_TTL)
  if (expired) await initSession()
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 2: RATE LIMIT
// ─────────────────────────────────────────────────────────────────────────────

async function waitDelay() {
  while (reqLock) await new Promise(r => setTimeout(r, 100))
  reqLock = true
  const wait = MIN_DELAY - (Date.now() - lastReqAt)
  if (wait > 0) {
    log('RATE', `Tunggu ${wait}ms...`)
    await new Promise(r => setTimeout(r, wait))
  }
}

function releaseDelay() {
  lastReqAt = Date.now()
  reqLock   = false
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 3: PARSE RESPONSE — dari NetHawk response body
// ─────────────────────────────────────────────────────────────────────────────

/**
 * NetHawk response body format (streaming chunks):
 *
 * )]}'\n
 * 177\n
 * [["wrb.fr",null,"[null,[...],{...}]"]]\n
 * 1756\n
 * [["wrb.fr",null,"[null,[...],null,null,[[\"rc_XXX\",[\"partial text\"],...]]..."]]\n
 * ...
 * (final chunk dengan text lengkap)
 */
function parseGeminiResponse(raw) {
  let finalText = null

  for (const line of raw.split('\n')) {
    if (!line.startsWith('[[\"wrb.fr\"')) continue

    try {
      const outer = JSON.parse(line)
      const inner = outer?.[0]?.[2]
      if (!inner) continue

      const data = JSON.parse(inner)

      // Cari array chunks: data[4][0][1] atau lewat rc_ candidates
      // Format dari log: [[["rc_XXX",["text chunk"],null,null,null,null,null,null,[1 atau 2],...]]
      const candidates = data?.[4]
      if (!candidates) continue

      for (const cand of candidates) {
        const id   = cand[0]   // "rc_94f1d788ea234bbf"
        const segs = cand[1]   // array of text segments
        const done = cand[8]   // [1] = streaming, [2] = done

        if (!id?.startsWith('rc_') || !Array.isArray(segs)) continue

        const text = segs.join('')
        if (!text) continue

        // [2] = final chunk (done flag dari NetHawk log)
        if (Array.isArray(done) && done[0] === 2) {
          finalText = text
        } else if (!finalText || text.length > finalText.length) {
          finalText = text  // ambil chunk terpanjang
        }
      }
    } catch (_) {
      // skip parse error, lanjut ke line berikutnya
    }
  }

  return finalText
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 4: CALL StreamGenerate — persis seperti di NetHawk
// ─────────────────────────────────────────────────────────────────────────────

async function callGemini(prompt) {
  await waitDelay()

  try {
    await ensureSession()

    const { bl, sid, at, cookies } = session
    const curReqId = reqId
    reqId += 100000

    // URL dari NetHawk:
    // POST /BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate
    //   ?bl=boq_assistant-bard-web-server_...
    //   &f.sid=XXXX
    //   &hl=en-US
    //   &_reqid=2863604
    //   &rt=c
    const url = new URL('https://gemini.google.com/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate')
    url.searchParams.set('bl',      bl)
    url.searchParams.set('f.sid',   sid)
    url.searchParams.set('hl',      'en-US')
    url.searchParams.set('_reqid',  String(curReqId))
    url.searchParams.set('rt',      'c')

    // Body dari NetHawk (Content-Type: application/x-www-form-urlencoded)
    // f.req = JSON payload berisi prompt
    // at    = CSRF token
    const payload = JSON.stringify([
      null,
      JSON.stringify([[prompt, 0, null, null, null, null, 0]]),
    ])

    const body = new URLSearchParams()
    body.set('f.req', payload)
    if (at) body.set('at', at)

    log('REQ', `POST StreamGenerate | reqId=${curReqId} | prompt="${prompt.slice(0, 60)}..."`)

    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type':    'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent':      UA,
        'Origin':          'https://gemini.google.com',
        'Referer':         'https://gemini.google.com/',
        'X-Same-Domain':   '1',
        'Accept':          '*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        ...(cookies ? { 'Cookie': cookies } : {}),
      },
      body: body.toString(),
    })

    releaseDelay()

    log('RES', `HTTP ${res.status} | ${res.headers.get('content-type')}`)

    if (res.status === 401 || res.status === 403) {
      session = null
      throw new Error(`Auth error ${res.status} — session reset, coba lagi`)
    }

    if (res.status === 429) {
      const wait = 35000 + Math.random() * 15000
      log('RATE', `429! Tunggu ${(wait / 1000).toFixed(0)}s lalu retry...`)
      await new Promise(r => setTimeout(r, wait))
      session = null
      throw new Error('Rate limited (429)')
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const raw    = await res.text()
    const result = parseGeminiResponse(raw)

    if (!result) {
      // Debug: tampilkan 500 char pertama response
      log('PARSE', `Parse gagal. Raw (500 chars):\n${raw.slice(0, 500)}`)
      session = null
      throw new Error('Gagal parse response Gemini')
    }

    logOk(`Reply OK (${result.length} chars): "${result.slice(0, 100)}..."`)
    return result

  } catch (err) {
    releaseDelay()
    throw err
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 5: PUBLIC API — dengan retry
// ─────────────────────────────────────────────────────────────────────────────

export async function askGemini(prompt) {
  let lastErr

  for (let i = 0; i < MAX_RETRY; i++) {
    try {
      return await callGemini(prompt)
    } catch (err) {
      lastErr = err
      if (i < MAX_RETRY - 1) {
        const wait = 4000 * (i + 1)
        log('RETRY', `${i + 1}/${MAX_RETRY - 1}: ${err.message} — retry dalam ${wait / 1000}s`)
        await new Promise(r => setTimeout(r, wait))
      }
    }
  }

  throw lastErr
}

// ─────────────────────────────────────────────────────────────────────────────
// STANDALONE TEST (debug di Termux)
// ─────────────────────────────────────────────────────────────────────────────

async function runTest() {
  console.log('\n\x1b[1m═══ GEMINI SCRAPER DEBUG ═══\x1b[0m')
  console.log('Berdasarkan traffic NetHawk:\n')

  // Ambil prompt dari argumen CLI, atau pakai default
  const cliPrompt = process.argv.slice(2).join(' ')
  const prompts   = cliPrompt
    ? [cliPrompt]
    : [
        'Halo! Kamu siapa dan bisa bantu apa?',
        'Sebutkan 5 fakta unik tentang Indonesia.',
      ]

  for (const p of prompts) {
    console.log(`\n\x1b[33m👤 Prompt:\x1b[0m ${p}`)
    try {
      const reply = await askGemini(p)
      console.log(`\n\x1b[32m🤖 Gemini:\x1b[0m ${reply}`)
    } catch (err) {
      logErr(`GAGAL: ${err.message}`)
      console.log('\n\x1b[33mTips debug:\x1b[0m')
      console.log('  1. Pastikan koneksi internet aktif')
      console.log('  2. Buka gemini.google.com di browser dulu (perlu login Google)')
      console.log('  3. Kalau error "bl/sid not found" → Google update struktur HTML')
      console.log('     → Capture ulang dengan NetHawk dan update regex di initSession()')
      break
    }

    // Jeda antar pertanyaan
    if (prompts.indexOf(p) < prompts.length - 1) {
      log('TEST', 'Jeda 4 detik...')
      await new Promise(r => setTimeout(r, 4000))
    }
  }

  console.log('\n\x1b[1m═══ SELESAI ═══\x1b[0m\n')
}

