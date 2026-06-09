import { exec }      from 'child_process'
import { promisify } from 'util'
import { existsSync } from 'fs'
import { join }       from 'path'
import os             from 'os'

import { ui }         from './ui.mjs'
import { AETHER_DIR, MEMORY_FILE, SESSION_FILE } from '../config/index.mjs'

const execAsync = promisify(exec)

export async function runDoctor() {
  ui.banner()
  console.log('\x1b[1mRunning diagnostics…\x1b[0m\n')

  const ok   = (label, detail = '') => row('\x1b[32m✓\x1b[0m', '\x1b[32mOK\x1b[0m',   label, detail)
  const fail = (label, detail = '') => row('\x1b[31m✗\x1b[0m', '\x1b[31mFAIL\x1b[0m', label, detail)
  const warn = (label, detail = '') => row('\x1b[33m⚠\x1b[0m', '\x1b[33mWARN\x1b[0m', label, detail)
  const row  = (icon, badge, label, detail) => {
    const pad = label.padEnd(28)
    console.log(`  ${icon} ${pad} ${badge}${detail ? `  \x1b[2m${detail}\x1b[0m` : ''}`)
  }

  // ── System ──────────────────────────────────────────────────────────────────
  ui.section('System')
  console.log(`  Platform   : ${os.platform()} ${os.arch()}`)
  console.log(`  OS release : ${os.type()} ${os.release()}`)
  console.log(`  Hostname   : ${os.hostname()}`)
  console.log(`  RAM        : ${gb(os.freemem())} free / ${gb(os.totalmem())} total`)
  console.log(`  Home       : ${os.homedir()}`)
  console.log(`  CWD        : ${process.cwd()}`)
  console.log()

  // ── Runtime ─────────────────────────────────────────────────────────────────
  ui.section('Runtime')

  // Node.js
  const nodeVer   = process.version
  const nodeMajor = parseInt(nodeVer.slice(1))
  nodeMajor >= 22
    ? ok('Node.js ≥ 22', nodeVer)
    : fail('Node.js ≥ 22', `${nodeVer} — upgrade to v22+`)

  // npm, pnpm, git
  for (const [bin, label] of [['npm','npm'],['pnpm','pnpm'],['yarn','yarn'],['git','git'],['curl','curl']]) {
    try {
      const { stdout } = await execAsync(`${bin} --version 2>&1`)
      ok(label, stdout.trim().split('\n')[0])
    } catch {
      bin === 'git' ? fail(label, 'required for git tools')
                    : warn(label, 'not installed (optional)')
    }
  }

  console.log()

  // ── AETHER config ────────────────────────────────────────────────────────────
  ui.section('AETHER Config')
  existsSync(AETHER_DIR)   ? ok('Config dir',     AETHER_DIR)   : warn('Config dir', 'will be created on first run')
  existsSync(MEMORY_FILE)  ? ok('Memory file',    MEMORY_FILE)  : warn('Memory file', 'empty — created on first write')
  existsSync(SESSION_FILE) ? ok('Session file',   SESSION_FILE) : warn('Session file', 'no previous session')

  // Show memory contents if any
  if (existsSync(MEMORY_FILE)) {
    try {
      const { readFile } = await import('fs/promises')
      const raw  = await readFile(MEMORY_FILE, 'utf8')
      const data = JSON.parse(raw)
      const keys = Object.keys(data).filter(k => !k.startsWith('_')).length
      console.log(`  \x1b[2m${keys} memory entries stored\x1b[0m`)
    } catch {}
  }

  console.log()

  // ── Network ──────────────────────────────────────────────────────────────────
  ui.section('Network')
  console.log('  Checking gemini.google.com…')

  const netOk = await checkNetwork()
  if (netOk.ok) {
    ok('gemini.google.com', `HTTP ${netOk.code}`)
  } else {
    fail('gemini.google.com', netOk.detail)
    console.log()
    console.log('  \x1b[33mTroubleshooting:\x1b[0m')
    console.log('    • Check internet connection')
    console.log('    • Open https://gemini.google.com in a browser and sign in')
    console.log('    • Some regions require a VPN to access Gemini')
  }

  console.log()

  // ── Project ──────────────────────────────────────────────────────────────────
  ui.section('Current Project')

  const cwd = process.cwd()
  existsSync(join(cwd, 'package.json'))  ? ok('package.json') : warn('package.json', 'not found')
  existsSync(join(cwd, 'tsconfig.json')) ? ok('tsconfig.json') : warn('tsconfig.json', 'not found')
  existsSync(join(cwd, '.git'))          ? ok('git repository') : warn('git repository', 'not initialized')

  if (existsSync(join(cwd, 'package.json'))) {
    try {
      const { readFile } = await import('fs/promises')
      const pkg = JSON.parse(await readFile(join(cwd, 'package.json'), 'utf8'))
      console.log(`\n  \x1b[2mProject: ${pkg.name ?? 'unnamed'} v${pkg.version ?? '?'}`)
      if (pkg.description) console.log(`  ${pkg.description}\x1b[0m`)
    } catch {}
  }

  console.log()

  // ── Last session ─────────────────────────────────────────────────────────────
  if (existsSync(SESSION_FILE)) {
    ui.section('Last Session')
    try {
      const { readFile } = await import('fs/promises')
      const s = JSON.parse(await readFile(SESSION_FILE, 'utf8'))
      console.log(`  Objective  : ${String(s.objective ?? '').slice(0, 80)}`)
      console.log(`  Steps      : ${s.steps ?? 0}`)
      console.log(`  Completed  : ${s.completedAt ?? 'unknown'}`)
      console.log()
    } catch {}
  }

  console.log('\x1b[2mRun \x1b[0m\x1b[36maether code "your task"\x1b[0m\x1b[2m to start an autonomous coding session.\x1b[0m\n')
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function gb(bytes) {
  return (bytes / 1024 / 1024 / 1024).toFixed(1) + 'GB'
}

async function checkNetwork() {
  // Try curl first
  try {
    const { stdout } = await execAsync(
      'curl -s -o /dev/null -w "%{http_code}" --max-time 6 https://gemini.google.com',
      { timeout: 8000 }
    )
    const code = stdout.trim()
    const ok   = code.startsWith('2') || code.startsWith('3')
    return { ok, code, detail: `HTTP ${code}` }
  } catch {}

  // Fallback: native fetch
  try {
    const res = await fetch('https://gemini.google.com', {
      signal: AbortSignal.timeout(6000),
    })
    return { ok: res.status < 400, code: String(res.status), detail: `HTTP ${res.status}` }
  } catch (err) {
    return { ok: false, code: 'ERR', detail: err.message.slice(0, 60) }
  }
}
