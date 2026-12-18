import { preview } from 'vite'
export async function localServer() {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  const endpoint = server.httpServer.address()
  if (!endpoint || typeof endpoint === 'string') throw new Error('Missing preview host')
  return { url: 'http://127.0.0.1:' + endpoint.port + '/', close: () => server.close() }
}
