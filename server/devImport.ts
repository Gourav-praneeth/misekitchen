import type { Plugin } from 'vite'
import { recipePreview } from './recipePreview.js'

export function devImport(): Plugin {
  return {
    name: 'local-recipe-import',
    configureServer(server) {
      const attempts: number[] = []
      server.middlewares.use('/api/import-recipe', async (req, res) => {
        const fail = (status: number) => res.writeHead(status).end()
        const host = req.headers.host || ''
        if (req.method !== 'POST') return fail(405)
        if (
          !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '') ||
          !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
          req.headers.origin !== 'http://' + host
        ) return fail(403)
        if (req.headers['content-type'] !== 'application/json') return fail(415)
        try {
          let body = ''
          req.setEncoding('utf8')
          for await (const chunk of req) {
            body += chunk
            if (body.length > 8192) return fail(413)
          }
          const { url } = JSON.parse(body)
          if (typeof url !== 'string' || url.length > 2048) return fail(400)
          const now = Date.now()
          while (attempts.length && attempts[0] <= now - 600000) attempts.shift()
          if (attempts.length >= 15) return fail(429)
          attempts.push(now)
          const response = await recipePreview(url)
          res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text())
        } catch {
          fail(400)
        }
      })
    },
  }
}
