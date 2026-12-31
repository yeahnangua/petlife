import { lookup } from 'node:dns'
import { get as httpGet } from 'node:http'
import { get as httpsGet } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { AppError } from '../utils/appError.js'

const denied = new BlockList()
for (const [base, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3]
]) denied.addSubnet(base, prefix)
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')
denied.addSubnet('2001::', 23, 'ipv6')
denied.addSubnet('2001:db8::', 32, 'ipv6')
denied.addSubnet('2002::', 16, 'ipv6')
denied.addSubnet('3fff::', 20, 'ipv6')

function isPublic(address) {
  if (isIP(address) === 4) return !denied.check(address)
  return isIP(address) === 6 && globalV6.check(address, 'ipv6') && !denied.check(address, 'ipv6')
}

const blocked = () => new AppError(400, 40000, 'image url host is not allowed')
const failed = () => new AppError(400, 40000, 'image url download failed')

// Validate the answers handed to the socket itself. The HTTP client still
// uses the original hostname for Host, SNI and certificate verification.
export function publicLookup(host, options, callback) {
  lookup(host, { all: true }, (error, rows) => {
    if (error || !rows.length) return callback(new AppError(400, 40000, 'image url host could not be resolved'))
    if (!rows.every(row => isPublic(row.address))) return callback(blocked())
    if (options.all) return callback(null, rows)
    callback(null, rows[0].address, rows[0].family)
  })
}

function readResponse(url, options) {
  return new Promise((resolve, reject) => {
    const get = url.protocol === 'https:' ? httpsGet : httpGet
    get(url, options, resolve).on('error', reject)
  })
}

function parseUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) throw new AppError(400, 40000, 'image url is required')
  let url
  try {
    url = new URL(value.trim(), base)
  } catch {
    throw new AppError(400, 40000, 'valid image url is required')
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new AppError(400, 40000, 'only http image urls are allowed')
  if (url.username || url.password) throw blocked()
  return url
}

export async function readRemoteImage(source, { allowPrivateImageUrls, signal: parentSignal }, maxBytes, request = readResponse) {
  let url = parseUrl(source)
  const timeout = AbortSignal.timeout(10_000)
  const signal = parentSignal ? AbortSignal.any([parentSignal, timeout]) : timeout
  const options = { agent: false, signal, lookup: allowPrivateImageUrls ? lookup : publicLookup }
  for (let hop = 0; hop <= 3; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
    if (!allowPrivateImageUrls && (host === 'localhost' || host.endsWith('.localhost') ||
      (isIP(host) && !isPublic(host)))) throw blocked()

    let response
    try {
      response = await request(url, options)
      const { statusCode: status, headers } = response
      if ([301, 302, 303, 307, 308].includes(status)) {
        if (!headers.location) throw failed()
        url = parseUrl(headers.location, url)
        continue
      }
      if (status !== 200) throw failed()
      const mimeType = headers['content-type']?.split(';')[0].trim().toLowerCase()
      if (!mimeType?.startsWith('image/')) throw new AppError(400, 40000, 'image url must point to an image')
      const tooLarge = () => new AppError(400, 40000, 'image file is too large')
      if (Number(headers['content-length']) > maxBytes) throw tooLarge()
      const chunks = []
      let size = 0
      for await (const chunk of response) {
        size += chunk.length
        if (size > maxBytes) throw tooLarge()
        chunks.push(chunk)
      }
      return { buffer: Buffer.concat(chunks, size), mimeType, url }
    } catch (error) {
      if (error instanceof AppError) throw error
      throw failed()
    } finally {
      response?.destroy()
    }
  }
  throw new AppError(400, 40000, 'image url has too many redirects')
}
