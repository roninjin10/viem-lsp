import { custom } from 'viem'
import { spawn } from 'node:child_process'
import { JsonRpcEndpoint } from '../utils/framing.js'

export type StdioTransportConfig = {
  command: string
  args?: string[]
  cwd?: string
  env?: NodeJS.ProcessEnv
}

// LSP notification methods (no response expected)
const NOTIFICATION_METHODS = new Set([
  'initialized',
  'exit',
  'textDocument/didOpen',
  'textDocument/didChange',
  'textDocument/didClose',
  'textDocument/didSave',
  'textDocument/willSave',
  'workspace/didChangeConfiguration',
  'workspace/didChangeWatchedFiles',
  'workspace/didCreateFiles',
  'workspace/didRenameFiles',
  'workspace/didDeleteFiles',
  '$/setTrace',
  '$/logTrace',
  '$/cancelRequest',
  'notebookDocument/didOpen',
  'notebookDocument/didChange',
  'notebookDocument/didSave',
  'notebookDocument/didClose',
])

export function stdio(config: StdioTransportConfig) {
  let endpoint: JsonRpcEndpoint | null = null

  const ensureConnection = () => {
    if (endpoint) return endpoint

    const child = spawn(config.command, config.args ?? [], {
      cwd: config.cwd,
      env: config.env ?? globalThis.process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const connection = new JsonRpcEndpoint(child.stdin, child.stdout)
    endpoint = connection

    // A late exit from an old child must not disconnect its replacement.
    const disconnect = (reason: string) => {
      if (endpoint !== connection) return
      endpoint = null
      connection.rejectPending(new Error(`LSP server ${config.command} stopped (${reason})`))
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        child.kill()
      }
    }

    const onError = (error: Error) => disconnect(error.message)
    child.on('error', onError)
    child.once('exit', (code, signal) => disconnect(signal ?? `exit code ${code}`))
    child.stdin.on('error', onError)
    child.stdin.once('close', () => disconnect('stdin closed'))
    child.stdout.on('error', onError)
    child.stdout.once('end', () => disconnect('stdout ended'))
    child.stdout.once('close', () => disconnect('stdout closed'))
    return connection
  }

  return custom(
    {
      async request({ method, params }) {
        const ep = ensureConnection()
        // Check if this is a notification (no response expected)
        if (NOTIFICATION_METHODS.has(method)) {
          ep.notify(method, params as unknown)
          return undefined
        }
        return ep.request(method, params as unknown)
      },
    },
    {
      key: 'stdio',
      name: 'LSP Stdio Transport',
      // A new child needs a fresh initialize before any other request.
      retryCount: 0,
    }
  )
}
