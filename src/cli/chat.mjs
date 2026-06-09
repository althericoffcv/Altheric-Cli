import readline from 'readline'
import { AetherAgent } from '../agent/index.mjs'
import { ui, spin }    from './ui.mjs'

export async function runChat(options = {}) {
  ui.banner()

  const agent = new AetherAgent({
    workingDir: options.workingDir ?? process.cwd(),
  })

  console.log('\x1b[2mType a message and press Enter.')
  console.log('Commands: /clear  /memory  /scan  /help  /exit\x1b[0m\n')

  const rl = readline.createInterface({
    input:  process.stdin,
    output: process.stdout,
  })

  // Graceful CTRL+C
  rl.on('SIGINT', () => {
    console.log('\n\x1b[36mGoodbye! ✨\x1b[0m\n')
    rl.close()
    process.exit(0)
  })

  const ask = () => {
    rl.question('\x1b[1m\x1b[36mYou › \x1b[0m', async (input) => {
      const msg = input.trim()

      if (!msg) { ask(); return }

      // ── Slash commands ────────────────────────────────────────────────────
      if (msg === '/exit' || msg === '/quit') {
        console.log('\n\x1b[36mGoodbye! ✨\x1b[0m\n')
        rl.close(); process.exit(0)
      }

      if (msg === '/clear') {
        agent.clearChatHistory()
        console.clear(); ui.banner()
        ui.success('Chat history cleared.\n')
        ask(); return
      }

      if (msg === '/help') {
        console.log(`
\x1b[1mChat commands:\x1b[0m
  /clear   Clear conversation history
  /memory  Show persistent memory
  /scan    Scan current project
  /exit    Exit chat

\x1b[1mTip:\x1b[0m Use \x1b[36maether code "task"\x1b[0m for autonomous coding tasks.
`)
        ask(); return
      }

      if (msg === '/memory') {
        const { Memory } = await import('../agent/memory/index.mjs')
        const mem = new Memory()
        const ctx = await mem.getContextSummary()
        console.log(`\n\x1b[1mMemory:\x1b[0m\n${ctx ?? '(empty)'}\n`)
        ask(); return
      }

      if (msg === '/scan') {
        spin.start('Scanning project…')
        const { scanProject } = await import('../scanner/index.mjs')
        try {
          const result = await scanProject('.', process.cwd())
          spin.stop()
          console.log(`\n${result}\n`)
        } catch (err) {
          spin.fail(`Scan failed: ${err.message}`)
        }
        ask(); return
      }

      // ── Normal chat ────────────────────────────────────────────────────────
      spin.start('Thinking…')

      try {
        const reply = await agent.chat(msg)
        spin.stop()
        ui.chatReply(reply)
      } catch (err) {
        spin.stop()
        ui.error(`Error: ${err.message}`)
        printGeminiHint(err)
      }

      ask()
    })
  }

  ask()

  return new Promise(resolve => rl.on('close', resolve))
}

function printGeminiHint(err) {
  const msg = err.message ?? ''
  if (msg.includes('Gagal ekstrak') || msg.includes('bl/sid') || msg.includes('fetch')) {
    console.log(`
\x1b[33mConnection tips:\x1b[0m
  • Make sure you have internet access
  • Open \x1b[36mhttps://gemini.google.com\x1b[0m and sign in with Google
  • Then retry
  • Run \x1b[36maether doctor\x1b[0m for diagnostics
`)
  }
}
