import { readFile, realpath, stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { catalogImage } from '../../../src/lib/catalogImage.js'
import { AppError } from '../utils/appError.js'
import { readRemoteImage } from './remoteImage.js'
import { detectFormat, MAX_IMAGE_SIZE } from './uploadService.js'

const productDir = fileURLToPath(new URL('../../../public/images/products/', import.meta.url))
export const MAX_IMAGES = 600 // Includes the shopper's photo.
const MAX_REQUEST_BYTES = 48 * 1024 * 1024

function tooLarge() {
  return new AppError(413, 41300, '全店图文超出单次识别上限，请改用关键词搜索。')
}

async function jpeg(buffer, size) {
  const image = await sharp(buffer, { limitInputPixels: 50_000_000 })
    .autoOrient()
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' })
    .jpeg({ quality: 84 })
    .toBuffer()
  return 'data:image/jpeg;base64,' + image.toString('base64')
}

export async function prepareQueryPhoto(imageDataUrl) {
  const invalid = () => new AppError(400, 40000, '请上传有效的 JPG、PNG 或 WebP 图片。')
  if (typeof imageDataUrl !== 'string') throw invalid()
  const prefix = imageDataUrl.match(/^data:(image[/](?:png|jpe?g|webp));base64,/i)
  if (!prefix) throw invalid()
  const buffer = Buffer.from(imageDataUrl.slice(prefix[0].length), 'base64')
  if (detectFormat(buffer)[0] !== prefix[1].toLowerCase().replace('image/jpg', 'image/jpeg')) throw invalid()
  try {
    return await jpeg(buffer, 960)
  } catch {
    throw invalid()
  }
}

async function localImage(root, relativePath) {
  const base = await realpath(root)
  const file = await realpath(resolve(base, decodeURIComponent(relativePath)))
  if (!file.startsWith(base + sep)) throw new Error('Invalid product image path')
  const info = await stat(file)
  if (!info.isFile() || info.size > MAX_IMAGE_SIZE) throw new Error('Invalid product image size')
  return readFile(file)
}

async function readProductPhoto(url, config, signal) {
  let buffer
  if (url.startsWith('/uploads/')) {
    buffer = await localImage(config.uploadDir, url.slice('/uploads/'.length))
  } else if (url.startsWith('/images/products/')) {
    buffer = await localImage(productDir, url.slice('/images/products/'.length))
  } else {
    const remote = await readRemoteImage(url, { allowPrivateImageUrls: config.allowPrivateImageUrls, signal }, MAX_IMAGE_SIZE)
    buffer = remote.buffer
  }
  if (!detectFormat(buffer).length) throw new Error('Unsupported product image')
  return jpeg(buffer, 512)
}

export async function prepareCatalogPhotos(rows, config, signal) {
  if (rows.length >= MAX_IMAGES) throw tooLarge()
  const products = rows.map(row => {
    const urls = [row.cover_url, ...JSON.parse(row.image_urls_json)]
    return { row, urls: [...new Set(urls.filter(Boolean).map(catalogImage))] }
  })
  const urls = products.flatMap(product => product.urls)
  if (urls.length >= MAX_IMAGES) throw tooLarge()

  // Bound concurrent decodes. Reuse images across products only within this request.
  const photos = new Map()
  const uniqueUrls = [...new Set(urls)]
  let bytes = 0
  for (let index = 0; index < uniqueUrls.length; index += 4) {
    signal.throwIfAborted()
    const batch = uniqueUrls.slice(index, index + 4)
    const results = await Promise.allSettled(batch.map(url => readProductPhoto(url, config, signal)))
    signal.throwIfAborted()
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') {
        bytes += result.value.length
        if (bytes > MAX_REQUEST_BYTES) throw tooLarge()
        photos.set(batch[i], result.value)
      }
    })
  }
  if (!photos.size) throw new AppError(503, 50300, '商品图片暂时无法读取，请稍后重试。')
  return { products, photos, missingImages: urls.filter(url => !photos.has(url)).length }
}

export function checkRequestSize(messages) {
  // Leave room for the chat completion parameters outside the messages array.
  if (Buffer.byteLength(JSON.stringify(messages)) + 1024 > MAX_REQUEST_BYTES) throw tooLarge()
}
