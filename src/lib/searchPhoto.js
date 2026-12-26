// Re-encode the pixels before any storage or optional vision request.
// Never use the original as a fallback when canvas export fails.
export async function prepareSearchPhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('请选择 JPG、PNG 或 WebP 图片')
  }
  if (file.size > 12 * 1024 * 1024) throw new Error('图片过大，请选择小于 12 MB 的照片')
  const url = URL.createObjectURL(file)
  const photo = new Image()
  try {
    photo.src = url
    await photo.decode()
    const { naturalWidth: width, naturalHeight: height } = photo
    if (!width || !height || width * height > 50000000) throw new Error('invalid dimensions')
    const canvas = document.createElement('canvas')
    function encode(limit, quality) {
      const scale = Math.min(limit / Math.max(width, height), 1)
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const context = canvas.getContext('2d')
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(photo, 0, 0, canvas.width, canvas.height)
      const image = canvas.toDataURL('image/jpeg', quality)
      if (!image.startsWith('data:image/jpeg;base64,')) throw new Error('encode failed')
      return image
    }
    return { preview: encode(960, .85), thumbnail: encode(240, .72) }
  } catch {
    throw new Error('无法读取照片，请换一张清晰的 JPG、PNG 或 WebP 图片')
  } finally {
    URL.revokeObjectURL(url)
  }
}
