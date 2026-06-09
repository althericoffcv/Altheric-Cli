import registry from '../tools/index.mjs'

// ─── Agent loop prompt ────────────────────────────────────────────────────────
export function buildAgentPrompt({
  objective,
  projectContext,
  history,
  iteration,
  maxIterations,
  memoryContext,
  reflectionSummary,
}) {
  const toolsSchema = registry.schema()

  // Keep history to a manageable size (last 12 steps)
  const recentHistory = (history ?? []).slice(-12)

  const sections = []

  sections.push(`\
You are AETHER, an expert autonomous software engineering agent.
Your job: complete the given objective by calling tools one step at a time.
You are methodical, precise, and always verify your work.`)

  // ── Tools ──────────────────────────────────────────────────────────────────
  sections.push(`\
━━━ AVAILABLE TOOLS ━━━
${toolsSchema}`)

  // ── Response format ────────────────────────────────────────────────────────
  sections.push(`\
━━━ RESPONSE FORMAT (follow EXACTLY) ━━━

To use a tool:
<THOUGHT>
One or two sentences explaining your reasoning.
</THOUGHT>
<ACTION>tool_name</ACTION>
<PARAMS>
{
  "param1": "value1",
  "param2": "value2"
}
</PARAMS>

When the ENTIRE task is fully complete:
<THOUGHT>
The objective has been achieved because [reason].
</THOUGHT>
<FINAL_ANSWER>
A clear summary of everything that was done.
</FINAL_ANSWER>

CRITICAL RULES:
1. ONE tool call per response — never multiple.
2. PARAMS must be valid JSON with double-quoted keys and strings.
3. Always read_file BEFORE edit_file on any file.
4. After execute_command, check if COMMAND FAILED and fix before continuing.
5. If a file path may not exist, check with list_directory first.
6. When the objective is 100% done, respond with FINAL_ANSWER.
7. Do NOT output anything outside the XML tags.`)

  // ── Context blocks (only if non-empty) ────────────────────────────────────
  if (projectContext?.trim()) {
    sections.push(`━━━ PROJECT CONTEXT ━━━\n${projectContext}`)
  }

  if (memoryContext?.trim()) {
    sections.push(`━━━ MEMORY ━━━\n${memoryContext}`)
  }

  if (recentHistory.length > 0) {
    sections.push(`━━━ EXECUTION HISTORY (${recentHistory.length} recent steps) ━━━\n${formatHistory(recentHistory)}`)
  }

  if (reflectionSummary?.trim()) {
    sections.push(`━━━ SELF-REFLECTION ━━━\n${reflectionSummary}`)
  }

  // ── Objective ──────────────────────────────────────────────────────────────
  sections.push(`\
━━━ OBJECTIVE ━━━
${objective}

━━━ ITERATION ━━━
${iteration} of ${maxIterations ?? 25}
${iteration >= (maxIterations ?? 25) - 3 ? '\n⚠ NEARING LIMIT — if the task is substantially done, issue FINAL_ANSWER now.' : ''}

What is your next action?`)

  return sections.join('\n\n')
}

// ─── Chat prompt ──────────────────────────────────────────────────────────────
export function buildChatPrompt({ message, history, memoryContext }) {
  const historyText = (history ?? [])
    .slice(-16)
    .map(h => `${h.role === 'user' ? 'User' : 'AETHER'}: ${h.content}`)
    .join('\n')

  return `\
You are AETHER, an expert AI coding assistant.
You are concise, helpful, and accurate about software development.
You explain clearly, give working code examples, and acknowledge uncertainty.
If asked to perform file/system operations, suggest the user use "aether code <task>" instead.
${memoryContext ? `\nYour persistent memory:\n${memoryContext}\n` : ''}
${historyText ? `Conversation so far:\n${historyText}\n` : ''}
User: ${message}

AETHER:`
}

// ─── Error recovery prompt ────────────────────────────────────────────────────
export function buildRecoveryPrompt({ command, errorOutput, projectContext }) {
  return `\
You are AETHER, an expert software engineer. A command failed and you need to fix it.

Failed command: ${command}

Error output:
${errorOutput}

${projectContext ? `Project context:\n${projectContext}\n` : ''}
━━━ RESPONSE FORMAT ━━━

To use a tool (same as agent mode):
<THOUGHT>reasoning</THOUGHT>
<ACTION>tool_name</ACTION>
<PARAMS>{"key": "value"}</PARAMS>

When fixed:
<THOUGHT>Fixed.</THOUGHT>
<FINAL_ANSWER>What was wrong and what you did to fix it.</FINAL_ANSWER>

Analyze the error, find the root cause, fix it, then re-run the command to confirm it works.
What is your first action?`
}

// ─── Format history ───────────────────────────────────────────────────────────
function formatHistory(history) {
  return history.map((entry, i) => {
    const lines = [`[Step ${i + 1}]`]
    if (entry.thought) lines.push(`THOUGHT: ${entry.thought}`)
    lines.push(`ACTION: ${entry.action}`)
    lines.push(`PARAMS: ${JSON.stringify(entry.params ?? {})}`)
    const obs = String(entry.observation ?? '').trim()
    // Truncate long observations
    const obsShown = obs.length > 800
      ? obs.slice(0, 800) + `\n... [${obs.length - 800} chars truncated]`
      : obs
    lines.push(`OBSERVATION:\n${obsShown}`)
    if (entry.reflection) lines.push(`REFLECTION: ${entry.reflection}`)
    return lines.join('\n')
  }).join('\n\n' + '─'.repeat(40) + '\n\n')
}
