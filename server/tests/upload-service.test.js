import { Readable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { publicLookup, readRemoteImage } from '../src/services/remoteImage.js'

const source = 'https://images.example.test/photo.jpg'
function response(statusCode, headers, chunks = []) {
  return Object.assign(Readable.from(chunks), { statusCode, headers })
}

describe('remote image stream', () => {
  it('checks each redirect before making the next request', async () => {
    const redirect = response(302, { location: 'http://127.0.0.1/image.png' })
    const request = vi.fn().mockResolvedValue(redirect)
    await expect(readRemoteImage(source, {}, 100, request)).rejects.toThrow('host is not allowed')
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][1].lookup).toBe(publicLookup)
    expect(redirect.destroyed).toBe(true)
  })

  it('limits redirects and preserves the original deadline', async () => {
    const request = vi.fn(async () => response(301, { location: '/new.png' }))
    await expect(readRemoteImage(source, {}, 100, request)).rejects.toThrow('too many redirects')
    expect(request).toHaveBeenCalledTimes(4)
    expect(request.mock.calls[1][0].pathname).toBe('/new.png')
    expect(request.mock.calls[3][1].signal).toBe(request.mock.calls[0][1].signal)
  })

  it('stops oversized streams even when length is unknown', async () => {
    const image = response(200, { 'content-type': 'image/jpeg' }, [Buffer.alloc(4), Buffer.alloc(6)])
    await expect(readRemoteImage(source, {}, 9, async () => image)).rejects.toThrow('too large')
    expect(image.destroyed).toBe(true)
  })

  it('rejects a local DNS result at connection time', async () => {
    const error = await new Promise(resolve => publicLookup('127.0.0.1', { all: true }, resolve))
    expect(error.message).toContain('host is not allowed')
  })

  it.each(['[::1]', '[::ffff:127.0.0.1]', 'localhost', '192.168.1.2'])('does not connect to %s', async host => {
    const request = vi.fn()
    await expect(readRemoteImage(`http://${host}/test`, {}, 100, request)).rejects.toThrow('host is not allowed')
    expect(request).not.toHaveBeenCalled()
  })
})
