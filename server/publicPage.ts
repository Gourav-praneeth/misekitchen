import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import ip from 'ipaddr.js'
import { cleanLink } from '../src/importModel.js'

export function publicAddress(address: string) {
  const parsed = ip.parse(address)
  return (
    parsed.range() === 'unicast' &&
    (parsed.kind() === 'ipv4' || /^[23]/i.test(parsed.toNormalizedString())) &&
    address !== '168.63.129.16'
  )
}
export async function destination(raw: string, resolve = async (host: string) => lookup(host, { all: true })) {
  const safe = cleanLink(raw)
  if (!safe) throw Error('address')
  const url = new URL(safe)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = await resolve(host)
  if (!addresses.length || !addresses.every((a) => publicAddress(a.address))) throw Error('address')
  return { url, ip: addresses.find((a) => a.family === 4) || addresses[0] }
}
function connect({ url, ip }: Awaited<ReturnType<typeof destination>>, signal: AbortSignal) {
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http
    // Keep the original hostname for Host and TLS, but never resolve it a second time.
    client
      .get(
        url,
        {
          agent: false,
          signal,
          family: ip.family,
          lookup: (_host, _options, done) => done(null, ip.address, ip.family),
          headers: {
            Accept: 'text/html, application/xhtml+xml',
            'Accept-Encoding': 'identity',
            'User-Agent': 'MiseRecipeReader/1.0',
          },
        },
        resolve,
      )
      .on('error', reject)
  })
}
export async function readPage(raw: string, request = connect, resolve = destination, timeout = 10000) {
  const signal = AbortSignal.timeout(timeout)
  const expired = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(Error('timeout')), { once: true }),
  )
  for (let i = 0; i <= 4; i++) {
    const target = await Promise.race([resolve(raw), expired])
    const res = await Promise.race([request(target, signal), expired])
    try {
      if ([301, 302, 303, 307, 308].includes(res.statusCode || 0) && res.headers.location) {
        raw = new URL(res.headers.location, target.url).href
        continue
      }
      if (
        res.statusCode !== 200 ||
        !/^\s*(text\/html|application\/xhtml\+xml)\s*(;|$)/i.test(res.headers['content-type'] || '')
      )
        throw Error('format')
      if (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') throw Error('encoding')
      const chunks: Buffer[] = []
      let length = 0
      for await (const chunk of res) {
        length += chunk.length
        if (length > 4194304) throw Error('size')
        chunks.push(chunk)
      }
      return { html: Buffer.concat(chunks).toString('utf8'), url: target.url.href }
    } finally {
      res.destroy()
    }
  }
  throw Error('redirect')
}
