import { EventEmitter } from 'events'
import fs from 'fs'
import path from 'path'
import { useMultiFileAuthState, DisconnectReason } from '@itsliaaa/baileys'

export function makeConnectionManager(options = {}) {
  const folder = options.auth?.options?.folder || 'sessioni'
  let attempts = 0
  const reconnect = {
    reset() { attempts = 0 },
    recordSuccess() { attempts = 0 },
    recordFailure() { attempts++ },
    wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)) },
    evaluate(error) {
      const code = error?.output?.statusCode || error?.output?.payload?.statusCode
      if (code === DisconnectReason.loggedOut) return { shouldReconnect: false, reason: 'loggedOut', delayMs: 0 }
      if (code === DisconnectReason.connectionReplaced) return { shouldReconnect: false, reason: 'connectionReplaced', delayMs: 0 }
      if (code === DisconnectReason.badSession) return { shouldReconnect: false, reason: 'badSession', delayMs: 0 }
      if (code === DisconnectReason.restartRequired) return { shouldReconnect: true, reason: 'restartRequired', delayMs: 1000 }
      attempts++
      const base = options.reconnect?.initialDelayMs || 8000
      const max = options.reconnect?.maxDelayMs || 30000
      return { shouldReconnect: true, reason: code ? `close-${code}` : 'close', delayMs: Math.min(base * 2 ** (attempts - 1), max) }
    }
  }
  return {
    subsystems: {
      authManager: {
        async load() { return useMultiFileAuthState(folder) },
        async clear() {
          const resolved = path.resolve(folder)
          if (resolved === path.parse(resolved).root || resolved === process.cwd()) return
          fs.rmSync(resolved, { recursive: true, force: true })
        }
      },
      reconnect,
      healthMonitor: { start() {}, stop() {} },
      eventBus: new EventEmitter()
    }
  }
}
