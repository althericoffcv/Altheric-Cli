// ─── ANSI helpers ────────────────────────────────────────────────────────────
const R = '\x1b[0m'
const B = '\x1b[1m'
const D = '\x1b[2m'
const I = '\x1b[3m'

export const clr = {
  black   : s => `\x1b[30m${s}${R}`,
  red     : s => `\x1b[31m${s}${R}`,
  green   : s => `\x1b[32m${s}${R}`,
  yellow  : s => `\x1b[33m${s}${R}`,
  blue    : s => `\x1b[34m${s}${R}`,
  magenta : s => `\x1b[35m${s}${R}`,
  cyan    : s => `\x1b[36m${s}${R}`,
  white   : s => `\x1b[37m${s}${R}`,
  gray    : s => `\x1b[90m${s}${R}`,
  bold    : s => `${B}${s}${R}`,
  dim     : s => `${D}${s}${R}`,
  italic  : s => `${I}${s}${R}`,
}

// ─── Spinner ─────────────────────────────────────────────────────────────────
class Spinner {
  constructor() {
    this.frames   = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏']
    this.idx      = 0
    this.text     = ''
    this.timer    = null
    this.spinning = false
  }

  start(text = '') {
    this.text     = text
    this.spinning = true
    if (this.timer) clearInterval(this.timer)
    this.timer = setInterval(() => {
      const frame = `\x1b[36m${this.frames[this.idx]}\x1b[0m`
      process.stdout.write(`\r${frame} \x1b[2m${this.text}\x1b[0m   `)
      this.idx = (this.idx + 1) % this.frames.length
    }, 80)
    return this
  }

  update(text) {
    this.text = text
    return this
  }

  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null }
    process.stdout.write('\r\x1b[K')
    this.spinning = false
    return this
  }

  succeed(text) { this.stop(); process.stdout.write(`\x1b[32m✓\x1b[0m ${text || this.text}\n`); return this }
  fail(text)    { this.stop(); process.stdout.write(`\x1b[31m✗\x1b[0m ${text || this.text}\n`); return this }
}

export const spin = new Spinner()

// ─── UI object ───────────────────────────────────────────────────────────────
export const ui = {

  banner() {
    const v = '1.0.0'
    console.log(`
\x1b[36m╔══════════════════════════════════════════════════════╗\x1b[0m
\x1b[36m║\x1b[0m  \x1b[1m\x1b[36m⚡  A E T H E R   C L I\x1b[0m  \x1b[2mv${v}\x1b[0m                    \x1b[36m║\x1b[0m
\x1b[36m║\x1b[0m  \x1b[2mAutonomous Coding Agent · Gemini · No API Key\x1b[0m     \x1b[36m║\x1b[0m
\x1b[36m╚══════════════════════════════════════════════════════╝\x1b[0m
`)
  },

  help() {
    console.log(`\x1b[1mCommands:\x1b[0m
  \x1b[36maether\x1b[0m                    Show help
  \x1b[36maether chat\x1b[0m               Interactive chat with AETHER
  \x1b[36maether code\x1b[0m \x1b[2m[task]\x1b[0m        Autonomous coding agent
  \x1b[36maether run\x1b[0m  \x1b[2m[command]\x1b[0m     Run command + AI error recovery
  \x1b[36maether doctor\x1b[0m             System & project diagnostics
  \x1b[36maether memory\x1b[0m             View/manage persistent memory
  \x1b[36maether update\x1b[0m             Show update instructions

\x1b[1mExamples:\x1b[0m
  \x1b[2m$\x1b[0m aether code "add error handling to all API routes"
  \x1b[2m$\x1b[0m aether code "create a REST API with Express"
  \x1b[2m$\x1b[0m aether code "fix all TypeScript errors in src/"
  \x1b[2m$\x1b[0m aether code "write unit tests for utils.js"
  \x1b[2m$\x1b[0m aether run npm test
  \x1b[2m$\x1b[0m aether chat

\x1b[1mFlags:\x1b[0m
  \x1b[36m--max N\x1b[0m      Set max iterations for code command (default: 25)
  \x1b[36m--verbose\x1b[0m    Show debug output
  \x1b[36m--version\x1b[0m    Show version
`)
  },

  // ── Status / Logging ──────────────────────────────────────────────────────
  status(text) {
    if (spin.spinning) { spin.update(text) }
    else { spin.start(text) }
  },

  thinking(text) { spin.start(text || 'Thinking...') },
  stopSpin()     { spin.stop() },

  log(text)      { console.log(text) },
  success(text)  { spin.stop(); console.log(`\x1b[32m✓\x1b[0m ${text}`) },
  error(text)    { spin.stop(); console.log(`\x1b[31m✗\x1b[0m \x1b[31m${text}\x1b[0m`) },
  warn(text)     { spin.stop(); console.log(`\x1b[33m⚠\x1b[0m \x1b[33m${text}\x1b[0m`) },
  info(text)     { spin.stop(); console.log(`\x1b[36mℹ\x1b[0m ${text}`) },

  section(title) {
    console.log(`\n\x1b[1m\x1b[36m${title}\x1b[0m`)
    console.log('\x1b[90m' + '─'.repeat(Math.min(title.length + 2, 60)) + '\x1b[0m')
  },

  // ── Agent loop UI ─────────────────────────────────────────────────────────
  iterHeader(i, max) {
    spin.stop()
    console.log(`\n\x1b[90m──── Step ${i}/${max} ${'─'.repeat(Math.max(0, 40 - String(i).length - String(max).length))} \x1b[0m`)
  },

  thought(text) {
    if (!text?.trim()) return
    spin.stop()
    const wrapped = wrapText(text.trim(), 70)
    console.log(`\n\x1b[35m💭\x1b[0m \x1b[3m\x1b[90m${wrapped}\x1b[0m`)
  },

  action(toolName, params) {
    spin.stop()
    const paramStr = params && Object.keys(params).length
      ? ' ' + JSON.stringify(params).slice(0, 120)
      : ''
    const truncated = paramStr.length >= 120 ? '...' : ''
    console.log(`\n\x1b[33m🔧\x1b[0m \x1b[1m\x1b[33m${toolName}\x1b[0m\x1b[90m${paramStr}${truncated}\x1b[0m`)
  },

  observation(text) {
    if (!text?.trim()) return
    spin.stop()
    const lines  = text.split('\n')
    const shown  = lines.slice(0, 18)
    const hidden = lines.length - shown.length
    console.log('\x1b[90m│\x1b[0m')
    shown.forEach(l => console.log(`\x1b[90m│\x1b[0m \x1b[2m${l}\x1b[0m`))
    if (hidden > 0) console.log(`\x1b[90m│  … ${hidden} more lines\x1b[0m`)
    console.log('\x1b[90m│\x1b[0m')
  },

  finalAnswer(text) {
    spin.stop()
    console.log(`
\x1b[32m╔═══════════════════════════════════════════════╗\x1b[0m
\x1b[32m║  ✅  TASK COMPLETE                            ║\x1b[0m
\x1b[32m╚═══════════════════════════════════════════════╝\x1b[0m
`)
    console.log(text)
    console.log()
  },

  // ── Chat UI ───────────────────────────────────────────────────────────────
  chatPrompt() {
    process.stdout.write(`\n\x1b[1m\x1b[36mYou › \x1b[0m`)
  },

  chatReply(text) {
    spin.stop()
    console.log(`\n\x1b[1m\x1b[32mAETHER\x1b[0m\x1b[90m ›\x1b[0m\n${text}\n`)
  },

  chatHint(text) {
    console.log(`\x1b[2m${text}\x1b[0m`)
  },
}

function wrapText(text, width) {
  if (text.length <= width) return text
  const words = text.split(' ')
  const lines = []
  let line = ''
  for (const w of words) {
    if ((line + w).length > width) { lines.push(line.trim()); line = '' }
    line += w + ' '
  }
  if (line.trim()) lines.push(line.trim())
  return lines.join('\n   ')
}

export default ui
