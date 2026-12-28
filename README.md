# viem-lsp

LSP client using Viem's JSON-RPC infrastructure.

## Install

Use Node.js 18 or newer. Install the client and its peer dependency in your project.

```bash
npm install viem-lsp viem
```

## Usage

The example also needs TypeScript and its language server. Install both locally.

```bash
npm install --save-dev typescript@5 typescript-language-server@4
```

Save the following as `example.mjs` in the project root. It opens an in-memory
TypeScript document, looks up `foo` from its use on the second line and requests
completions after `values.` on the third. LSP lines and characters start at zero.

```js
import { pathToFileURL } from 'node:url'
import { createClient } from 'viem'
import { lspActions, stdio } from 'viem-lsp'

const client = createClient({
  transport: stdio({ command: 'typescript-language-server', args: ['--stdio'] }),
}).extend(lspActions)

const root = pathToFileURL(process.cwd() + '/')
const uri = new URL('example.ts', root).href
const lines = ['const foo = 1', 'const values = { foo: foo }', 'values.']
const textDocument = { uri }
const reference = { line: 1, character: lines[1].lastIndexOf('foo') }
const afterDot = { line: 2, character: lines[2].length }

await client.initialize({
  processId: process.pid,
  rootUri: root.href,
  capabilities: {},
})
await client.initialized()

try {
  await client.didOpen({
    textDocument: { uri, languageId: 'typescript', version: 1, text: lines.join('\n') },
  })

  const symbol = { textDocument, position: reference }
  const hover = await client.hover(symbol)
  const definition = await client.definition(symbol)
  const refs = await client.references({
    ...symbol,
    context: { includeDeclaration: true },
  })
  const completions = await client.completion({ textDocument, position: afterDot })
  const items = Array.isArray(completions) ? completions : completions?.items
  console.log({ hover, definition, refs, labels: items?.map(item => item.label) })

  // Inspect the proposed edits without changing any files.
  const edits = await client.rename({ ...symbol, newName: 'bar' })
  const formatEdits = await client.formatting({
    textDocument,
    options: { tabSize: 2, insertSpaces: true },
  })
  console.log({ edits, formatEdits })
} finally {
  await client.shutdown()
  await client.exit()
}
```

Run it from the project root with the local binaries on `PATH` (macOS or Linux).

```bash
PATH="$PWD/node_modules/.bin:$PATH" node example.mjs
```

The definition points to `foo` on line zero and the completion labels include `foo`.

## Transports

```ts
import { stdio, tcp, webSocket } from 'viem-lsp'

// Spawn a language server process
stdio({ command: 'typescript-language-server', args: ['--stdio'] })

// Connect to a running server over TCP
tcp({ host: 'localhost', port: 5007 })

// Connect over WebSocket
webSocket({ url: 'ws://localhost:5007' })
```

## License

MIT
