import readline from 'readline'
import { AetherAgent } from '../agent/index.mjs'
import { ui, spin }    from './ui.mjs'

export async function runCode(task, options = {}) {
  ui.banner()

  // ── Get objective ──────────────────────────────────────────────────────────
  let objective = task?.trim()

  if (!objective) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    objective = await new Promise(resolve => {
      rl.question(
        '\x1b[1m\x1b[33m⚡ What should AETHER do?\x1b[0m\n\x1b[2m(e.g. "add error handling to all routes", "create a React todo app")\x1b[0m\n\n\x1b[1m> \x1b[0m',
        ans => { rl.close(); resolve(ans.trim()) }
      )
    })
  }

  if (!objective) {
    ui.error('No task provided. Example: aether code "add TypeScript to this project"')
    process.exit(1)
  }

  const workingDir    = options.workingDir    ?? process.cwd()
  const maxIterations = options.maxIterations ?? 25
  const verbose       = options.verbose       ?? false

  // ── Print header ───────────────────────────────────────────────────────────
  console.log(`\x1b[1m\x1b[33m⚡ Objective\x1b[0m`)
  console.log(`  ${objective}\n`)
  console.log(`\x1b[2m  📁 ${workingDir}`)
  console.log(`  🔄 Max ${maxIterations} iterations\x1b[0m\n`)
  console.log('\x1b[90m' + '─'.repeat(56) + '\x1b[0m')

  const startTime = Date.now()

  // ── Build agent with UI callbacks ──────────────────────────────────────────
  const agent = new AetherAgent({
    workingDir,
    maxIterations,
    verbose,

    onStatus(text) {
      ui.status(text)
    },

    onIteration(i, max) {
      spin.stop()
      const bar = buildProgressBar(i, max, 20)
      console.log(`\n\x1b[90m─── Step ${String(i).padStart(2)} / ${max}  ${bar} ───\x1b[0m`)
    },

    onThought(thought) {
      ui.thought(thought)
    },

    onAction(toolName, params) {
      ui.action(toolName, params)
      spin.start(`Executing ${toolName}…`)
    },

    onObservation(obs) {
      spin.stop()
      ui.observation(obs)
    },

    onFinalAnswer(answer) {
      spin.stop()
      ui.finalAnswer(answer)
    },

    onError(msg) {
      spin.stop()
      ui.warn(msg)
    },
  })

  // ── Run ────────────────────────────────────────────────────────────────────
  try {
    const result = await agent.run(objective)
    spin.stop()

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)
    const status  = result.success ? '\x1b[32m✓ Done\x1b[0m' : '\x1b[33m⚠ Partial\x1b[0m'

    console.log(`\x1b[2m${status} · ${result.iterations} steps · ${elapsed}s\x1b[0m\n`)

    if (!result.success) {
      ui.warn('Max iterations reached. The task may be partially complete.')
      console.log('\x1b[2mTip: run aether code again to continue from where it left off.\x1b[0m\n')
    }

    return result

  } catch (err) {
    spin.stop()
    console.error()
    ui.error(`Agent failed: ${err.message}`)
    printGeminiHint(err)
    if (verbose) console.error(err)
    process.exit(1)
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function buildProgressBar(current, total, width) {
  const pct   = Math.min(current / total, 1)
  const filled = Math.round(pct * width)
  const empty  = width - filled
  return '\x1b[32m' + '█'.repeat(filled) + '\x1b[90m' + '░'.repeat(empty) + '\x1b[0m'
}

function printGeminiHint(err) {
  const msg = (err.message ?? '').toLowerCase()
  if (msg.includes('gagal') || msg.includes('bl/sid') || msg.includes('fetch') || msg.includes('enotfound')) {
    console.log(`
\x1b[33mConnection issue:\x1b[0m
  1. Open \x1b[36mhttps://gemini.google.com\x1b[0m in your browser and sign in
  2. Ensure internet access is available
  3. Run \x1b[36maether doctor\x1b[0m for full diagnostics
`)
  }
}
