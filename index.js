/**
 * Host half of the boot-animation bundle.
 *
 * Serves the bundled media file and the current Host launch id over two exact
 * webServer routes. The Client half uses the launch id to decide whether this
 * page load is the first one after the Host started.
 */
import { createReadStream, promises as fs } from 'node:fs'
import { fileURLToPath } from 'node:url'

const MEDIA_FILE = fileURLToPath(new URL('./media/main.mp4', import.meta.url))
const LAUNCH_PATH = '/boot-animation/launch.json'
const MEDIA_PATH = '/boot-animation/media/main.mp4'
const LAUNCH_ID = `${process.pid}-${Math.round(Date.now() - process.uptime() * 1000)}`
const RANGE_HEADER = /^bytes=(\d*)-(\d*)$/
const NO_SNIFF = { 'x-content-type-options': 'nosniff' }

export const inject = ['webServer']

function methodAllowed(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD') return true
  res.writeHead(405, { ...NO_SNIFF, allow: 'GET, HEAD', 'cache-control': 'no-store' })
  res.end()
  return false
}

function serveLaunch(req, res) {
  if (!methodAllowed(req, res)) return
  const body = JSON.stringify({ launchId: LAUNCH_ID })
  res.writeHead(200, {
    ...NO_SNIFF,
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  res.end(body)
}

/** Returns null (serve whole file), 'invalid' (416), or a byte range. */
function parseRange(header, size) {
  if (typeof header !== 'string' || size === 0) return null
  if (header.includes(',')) return null
  const match = RANGE_HEADER.exec(header.trim())
  if (!match) return 'invalid'
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return 'invalid'
  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return 'invalid'
    return { start: Math.max(size - suffix, 0), end: size - 1 }
  }
  const start = Number(rawStart)
  const requestedEnd = rawEnd === '' ? size - 1 : Number(rawEnd)
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd)) return 'invalid'
  if (start >= size || start > requestedEnd) return 'invalid'
  return { start, end: Math.min(requestedEnd, size - 1) }
}

async function serveMedia(req, res) {
  if (!methodAllowed(req, res)) return
  let stat
  try {
    stat = await fs.stat(MEDIA_FILE)
  } catch {
    res.writeHead(404, { ...NO_SNIFF, 'cache-control': 'no-store' })
    res.end()
    return
  }
  const size = stat.size
  const range = parseRange(req.headers.range, size)
  if (range === 'invalid') {
    res.writeHead(416, {
      ...NO_SNIFF,
      'content-range': `bytes */${size}`,
      'cache-control': 'no-store',
    })
    res.end()
    return
  }
  const headers = {
    ...NO_SNIFF,
    'content-type': 'video/mp4',
    'accept-ranges': 'bytes',
    'cache-control': 'no-cache',
  }
  if (range === null) {
    headers['content-length'] = size
    res.writeHead(200, headers)
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    sendFile(req, res)
    return
  }
  headers['content-length'] = range.end - range.start + 1
  headers['content-range'] = `bytes ${range.start}-${range.end}/${size}`
  res.writeHead(206, headers)
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  sendFile(req, res, range)
}

function sendFile(req, res, range) {
  const stream = createReadStream(MEDIA_FILE, range ? { start: range.start, end: range.end } : undefined)
  stream.on('error', () => {
    res.destroy()
  })
  res.on('close', () => {
    stream.destroy()
  })
  stream.pipe(res)
}

export function apply(ctx) {
  ctx.effect(
    () => ctx.webServer.register({ kind: 'exact', path: LAUNCH_PATH, handler: serveLaunch }),
    'boot-animation: launch id route',
  )
  ctx.effect(
    () => ctx.webServer.register({ kind: 'exact', path: MEDIA_PATH, handler: serveMedia }),
    'boot-animation: media route',
  )
}
