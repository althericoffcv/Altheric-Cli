import { readFile, writeFile } from 'fs/promises'
import { existsSync }         from 'fs'
import { AETHER_DIR, MEMORY_FILE, SESSION_FILE, ensureDir } from '../../config/index.mjs'
import { join }               from 'path'

export class Memory {
  constructor() {
    this._data = null  // loaded lazily
  }

  // ── Internal load/save ────────────────────────────────────────────────────
  async _load() {
    if (this._data) return
    await ensureDir()
    try {
      this._data = existsSync(MEMORY_FILE)
        ? JSON.parse(await readFile(MEMORY_FILE, 'utf8'))
        : {}
    } catch {
      this._data = {}
    }
  }

  async _save() {
    await ensureDir()
    await writeFile(MEMORY_FILE, JSON.stringify(this._data, null, 2), 'utf8')
  }

  // ── Public API ────────────────────────────────────────────────────────────

  /** Read a key or all keys */
  async read(key = 'all') {
    await this._load()
    const userKeys = Object.keys(this._data).filter(k => !k.startsWith('_') && !k.startsWith('session_'))

    if (key === 'all') {
      if (userKeys.length === 0) return 'Memory is empty.'
      return userKeys
        .map(k => `[${k}] ${this._data[k]}`)
        .join('\n')
    }

    return this._data[key] !== undefined
      ? `[${key}] ${this._data[key]}`
      : `No memory found for key: "${key}"`
  }

  /** Write a key-value pair */
  async write(key, value) {
    await this._load()
    this._data[key] = String(value)
    this._data[`_ts_${key}`] = new Date().toISOString()
    await this._save()
    return `✓ Memory saved: [${key}] = ${String(value).slice(0, 120)}`
  }

  /** Delete a key */
  async delete(key) {
    await this._load()
    if (this._data[key] === undefined) return `Key not found: "${key}"`
    delete this._data[key]
    delete this._data[`_ts_${key}`]
    await this._save()
    return `✓ Memory deleted: "${key}"`
  }

  /** Clear all memory */
  async clear() {
    this._data = {}
    await this._save()
    return '✓ Memory cleared.'
  }

  /** Get a short context summary for the system prompt */
  async getContextSummary() {
    await this._load()
    const userKeys = Object.keys(this._data).filter(k => !k.startsWith('_') && !k.startsWith('session_'))
    if (userKeys.length === 0) return null
    return userKeys
      .slice(0, 12)
      .map(k => `[${k}]: ${String(this._data[k]).slice(0, 150)}`)
      .join('\n')
  }

  // ── Session management ─────────────────────────────────────────────────────

  /** Save the completed session to disk for retrospection */
  async saveSession(objective, history) {
    await ensureDir()
    const sessionData = {
      objective,
      steps:       history.length,
      history:     history.slice(-10).map(h => ({
        action: h.action,
        params: h.params,
        result: String(h.observation ?? '').slice(0, 200),
      })),
      completedAt: new Date().toISOString(),
    }
    await writeFile(SESSION_FILE, JSON.stringify(sessionData, null, 2), 'utf8')

    // Also snapshot to long-term memory
    await this._load()
    const snap = `Completed: "${objective}" in ${history.length} steps on ${sessionData.completedAt}`
    this._data[`session_${Date.now()}`] = snap
    // Keep only last 10 session snapshots
    const snapKeys = Object.keys(this._data)
      .filter(k => k.startsWith('session_'))
      .sort()
    if (snapKeys.length > 10) {
      snapKeys.slice(0, snapKeys.length - 10).forEach(k => delete this._data[k])
    }
    await this._save()
  }

  /** Load the most recent session (for display in doctor/history) */
  async getLastSession() {
    await ensureDir()
    if (!existsSync(SESSION_FILE)) return null
    try {
      return JSON.parse(await readFile(SESSION_FILE, 'utf8'))
    } catch { return null }
  }
}

export default Memory
