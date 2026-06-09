import { runChat }    from './chat.mjs'
import { runCode }    from './code.mjs'
import { runCommand } from './run.mjs'
import { runDoctor }  from './doctor.mjs'
import { ui }         from './ui.mjs'
import { loadConfig } from '../config/index.mjs'

const VERSION = '1.0.0'

// ─── Entry point ──────────────────────────────────────────────────────────────
export async function main() {
  const argv = process.argv.slice(2)

  // ── Global flags ────────────────────────────────────────────────────────────
  if (hasFlag(argv, '--version', '-v')) {
    console.log(`AETHER CLI v${VERSION}`)
    return
  }

  const verbose    = hasFlag(argv, '--verbose', '--debug')
  if (verbose) process.env.AETHER_DEBUG = '1'

  // Strip known flags so sub-command parsers see clean args
  const args = argv.filter(a => !a.startsWith('--') && a !== '-v')

  const command = args[0]

  // ── No command → help ────────────────────────────────────────────────────────
  if (!command || command === 'help' || hasFlag(argv, '--help', '-h')) {
    ui.banner()
    ui.help()
    return
  }

  const config     = await loadConfig()
  const workingDir = process.cwd()

  // ── Route commands ────────────────────────────────────────────────────────────
  switch (command) {

    // ── aether chat ────────────────────────────────────────────────────────────
    case 'chat':
      await runChat({ workingDir, config, verbose })
      break

    // ── aether code [task] ─────────────────────────────────────────────────────
    case 'code': {
      // Collect everything after "code" as the task string
      // Supports both:   aether code "do stuff"
      //             and: aether code do stuff without quotes
      const rawTask       = args.slice(1).join(' ').trim()
      const task          = stripQuotes(rawTask)
      const maxIterations = flagValue(argv, '--max') ?? config.maxIterations ?? 25
      await runCode(task, { workingDir, maxIterations, verbose, config })
      break
    }

    // ── aether run <cmd> ───────────────────────────────────────────────────────
    case 'run': {
      const cmdArgs = args.slice(1).join(' ').trim()
      await runCommand(cmdArgs, { workingDir, verbose, config })
      break
    }

    // ── aether doctor ──────────────────────────────────────────────────────────
    case 'doctor':
    case 'check':
      await runDoctor({ workingDir, config })
      break

    // ── aether memory ──────────────────────────────────────────────────────────
    case 'memory':
      await runMemory(args.slice(1))
      break

    // ── aether update ──────────────────────────────────────────────────────────
    case 'update':
      await runUpdate()
      break

    // ── Unknown ────────────────────────────────────────────────────────────────
    default:
      ui.error(`Unknown command: "${command}"`)
      console.log()
      ui.help()
      process.exit(1)
  }
}

// ─── Memory command ────────────────────────────────────────────────────────────
async function runMemory(args) {
  const { Memory } = await import('../agent/memory/index.mjs')
  const mem = new Memory()
  const sub = args[0]

  switch (sub) {
    case 'clear': {
      await mem.clear()
      console.log('\x1b[32m✓\x1b[0m Memory cleared.\n')
      break
    }
    case 'delete': {
      const key = args[1]
      if (!key) { console.log('\x1b[31mUsage: aether memory delete <key>\x1b[0m\n'); break }
      const result = await mem.delete(key)
      console.log(`\x1b[32m✓\x1b[0m ${result}\n`)
      break
    }
    case 'set': {
      const key   = args[1]
      const value = args.slice(2).join(' ')
      if (!key || !value) { console.log('\x1b[31mUsage: aether memory set <key> <value>\x1b[0m\n'); break }
      const result = await mem.write(key, value)
      console.log(`\x1b[32m✓\x1b[0m ${result}\n`)
      break
    }
    default: {
      // Show all memory
      const ctx = await mem.getContextSummary()
      const session = await mem.getLastSession()
      console.log('\n\x1b[1mPersistent Memory:\x1b[0m\n')
      console.log(ctx ?? '\x1b[2m(no entries stored)\x1b[0m')
      if (session) {
        console.log('\n\x1b[1mLast Session:\x1b[0m')
        console.log(`  Objective  : ${String(session.objective ?? '').slice(0, 80)}`)
        console.log(`  Steps      : ${session.steps}`)
        console.log(`  Completed  : ${session.completedAt}`)
      }
      console.log('\n\x1b[2mCommands: aether memory set <key> <value>  |  aether memory delete <key>  |  aether memory clear\x1b[0m\n')
    }
  }
}

// ─── Update command ────────────────────────────────────────────────────────────
async function runUpdate() {
  ui.banner()
  console.log('\x1b[1mAETHER CLI Update\x1b[0m\n')
  console.log(`Current version: \x1b[36mv${VERSION}\x1b[0m\n`)

  // Check if we're in a git repo
  try {
    const { exec }      = await import('child_process')
    const { promisify } = await import('util')
    const execAsync     = promisify(exec)

    // Try to get last commit info
    const { stdout: gitLog } = await execAsync('git log --oneline -3 2>/dev/null || echo ""', {
      cwd: new URL('../../', import.meta.url).pathname
    }).catch(() => ({ stdout: '' }))

    if (gitLog.trim()) {
      console.log('\x1b[2mRecent commits:\x1b[0m')
      gitLog.trim().split('\n').forEach(l => console.log(`  ${l}`))
      console.log()
    }
  } catch {}

  console.log('\x1b[1mTo update:\x1b[0m')
  console.log('  \x1b[36mgit pull\x1b[0m             # pull latest changes')
  console.log('  \x1b[36mnpm install\x1b[0m          # install/update dependencies')
  console.log('  \x1b[36mnpm link\x1b[0m             # re-link globally (if needed)')
  console.log()
}

// ─── Argument helpers ──────────────────────────────────────────────────────────
function hasFlag(argv, ...flags) {
  return flags.some(f => argv.includes(f))
}

function flagValue(argv, flag) {
  const idx = argv.indexOf(flag)
  if (idx !== -1 && argv[idx + 1]) {
    const n = parseInt(argv[idx + 1])
    return isNaN(n) ? null : n
  }
  return null
}

function stripQuotes(str) {
  return str.replace(/^["'`]|["'`]$/g, '')
}
