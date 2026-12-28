import { PassThrough } from 'node:stream'
import { createClient } from 'viem'
import { expect, it } from 'vitest'
import { stdio } from '../src/transports/stdio.js'
import { JsonRpcEndpoint } from '../src/utils/framing.js'

it('rejects and removes every pending request on disconnect', async () => {
  const endpoint = new JsonRpcEndpoint(new PassThrough(), new PassThrough())
  const requests = [endpoint.request('initialize'), endpoint.request('shutdown')]
  const error = new Error('server stopped')
  endpoint.rejectPending(error)
  for (const request of requests) await expect(request).rejects.toBe(error)
  expect(endpoint['pendingRequests'].size).toBe(0)
})

it('rejects when the server exits without answering and connects again', async () => {
  const server = `
    process.stdin.once('data', chunk => {
      const request = JSON.parse(chunk.toString().split('\\r\\n\\r\\n')[1])
      if (!request.params.retry) process.exit(7)
      const reply = JSON.stringify({ jsonrpc: '2.0', id: request.id, result: 'ready' })
      process.stdout.write('Content-Length: ' + reply.length + '\\r\\n\\r\\n' + reply)
      process.stdin.destroy()
    })
  `
  const client = createClient({
    transport: stdio({ command: process.execPath, args: ['-e', server] }),
  })
  const initialize = (retry: boolean) =>
    client.request({ method: 'initialize', params: { retry } } as any)

  await expect(initialize(false)).rejects.toThrow(`LSP server ${process.execPath} stopped`)
  await expect(initialize(true)).resolves.toBe('ready')
}, 3000)

it('reports the command when the executable is missing', async () => {
  const command = '/missing/viem-lsp-test-server'
  const client = createClient({ transport: stdio({ command }) })
  await expect(client.request({ method: 'initialize' } as any)).rejects.toThrow(command)
}, 3000)
