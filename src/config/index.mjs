import { readFile, writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import { join } from 'path'
import os from 'os'

export const AETHER_DIR  = join(os.homedir(), '.aether')
export const CONFIG_FILE = join(AETHER_DIR, 'config.json')
export const MEMORY_FILE = join(AETHER_DIR, 'memory.json')
export const SESSION_FILE = join(AETHER_DIR, 'session.json')
export const LOG_FILE    = join(AETHER_DIR, 'aether.log')

const DEFAULTS = {
  version:       '1.0.0',
  maxIterations: 25,
  verbose:       false,
  theme:         'default',
  created:       new Date().toISOString(),
}

export async function ensureDir() {
  if (!existsSync(AETHER_DIR)) await mkdir(AETHER_DIR, { recursive: true })
}

export async function loadConfig() {
  await ensureDir()
  if (!existsSync(CONFIG_FILE)) {
    await saveConfig(DEFAULTS)
    return { ...DEFAULTS }
  }
  try {
    return { ...DEFAULTS, ...JSON.parse(await readFile(CONFIG_FILE, 'utf8')) }
  } catch {
    return { ...DEFAULTS }
  }
}

export async function saveConfig(cfg) {
  await ensureDir()
  await writeFile(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8')
}

export async function getConfig(key) {
  const cfg = await loadConfig()
  return cfg[key]
}

export async function setConfig(key, value) {
  const cfg = await loadConfig()
  cfg[key] = value
  await saveConfig(cfg)
}
