import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { AppError } from '../utils/appError.js'
import { readRemoteImage } from './remoteImage.js'

export const MAX_IMAGE_SIZE = 5 * 1024 * 1024

export function detectFormat(bytes) {
  const match = (signature, offset = 0) => bytes.subarray(offset, offset + signature.length).equals(Buffer.from(signature))
  if (match([137, 80, 78, 71, 13, 10, 26, 10]) && match('IHDR', 12)) return ['image/png', 'png']
  if (match([255, 216, 255])) return ['image/jpeg', 'jpg']
  if (match('GIF87a') || match('GIF89a')) return ['image/gif', 'gif']
  if (match('RIFF') && match('WEBP', 8)) return ['image/webp', 'webp']
  if (match('ftypavif', 4) || match('ftypavis', 4)) return ['image/avif', 'avif']
  return []
}

async function saveImage(buffer, originalName, type, config) {
  if (buffer.length > MAX_IMAGE_SIZE) throw new AppError(400, 40000, 'image file is too large')
  const [mimeType, extension] = detectFormat(buffer)
  if (!mimeType || mimeType !== type) throw new AppError(400, 40000, 'unsupported image content')

  const date = new Date()
  const folder = date.toISOString().slice(0, 7).replace('-', '/')
  const filename = `${date.getTime()}-${randomUUID()}.${extension}`
  const directory = join(config.uploadDir, folder)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, filename), buffer, { flag: 'wx' })
  return {
    url: `/uploads/${folder}/${filename}`,
    filename,
    original_name: originalName || `remote-image.${extension}`,
    mime_type: mimeType,
    size: buffer.length
  }
}

export function getUploadedImage(file, config) {
  if (!file) throw new AppError(400, 40000, 'file is required')
  return saveImage(file.buffer, file.originalname, file.mimetype, config)
}

export async function downloadUploadedImageFromUrl(sourceUrl, config) {
  const { buffer, mimeType, url } = await readRemoteImage(sourceUrl, config, MAX_IMAGE_SIZE)
  return saveImage(buffer, basename(url.pathname), mimeType, config)
}
