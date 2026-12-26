/**
 * Client-side image optimization using Canvas API.
 * Resizes overly large images and compresses to WebP (or JPEG fallback)
 * while keeping aspect ratio and sharp readability (e.g. QR codes on slips).
 */
export async function optimizeImageFile(file, options = {}) {
  if (!file || !(file instanceof Blob)) return file
  const type = file.type || ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return file

  const {
    maxWidth = 1600,
    maxHeight = 1600,
    quality = 0.82,
    preserveAlpha = type === 'image/png',
    preferType = preserveAlpha ? 'image/webp' : 'image/webp',
    skipIfUnderBytes = 180 * 1024,
  } = options

  try {
    const bitmap = await createImageBitmap(file)
    const { width, height } = bitmap

    const scale = Math.min(1, maxWidth / width, maxHeight / height)
    if (scale === 1 && file.size <= skipIfUnderBytes) {
      bitmap.close?.()
      return file
    }

    const targetW = Math.max(1, Math.round(width * scale))
    const targetH = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close?.()
      return file
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH)
    bitmap.close?.()

    const outType = preferType
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, outType, quality),
    )

    if (!blob) return file
    // Only use the optimized blob if it is actually smaller (or dimensions were reduced).
    if (scale === 1 && blob.size >= file.size) return file

    const ext = outType === 'image/webp' ? 'webp' : outType === 'image/png' ? 'png' : 'jpg'
    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '')
    return new File([blob], `${baseName}.${ext}`, {
      type: blob.type || outType,
      lastModified: Date.now(),
    })
  } catch {
    return file
  }
}
