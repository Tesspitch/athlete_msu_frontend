function ensureSvgDimensions(svgText, size = 600) {
  let text = String(svgText || '').trim()
  if (!text.startsWith('<svg')) return text
  if (!/\bxmlns=/.test(text)) {
    text = text.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  }
  if (!/\bwidth=/.test(text)) {
    text = text.replace('<svg', `<svg width="${size}" height="${size}"`)
  }
  return text
}

function loadSvgAsImage(svgText) {
  return new Promise((resolve, reject) => {
    const prepared = ensureSvgDimensions(svgText, 640)
    const blob = new Blob([prepared], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = (err) => {
      URL.revokeObjectURL(url)
      reject(err)
    }
    img.src = url
  })
}

export async function savePromptPayQrImage({
  svg,
  recipientName = '',
  amountText = '',
  eventTitle = '',
}) {
  if (!svg) return false
  const img = await loadSvgAsImage(svg)

  const width = 760
  const height = 940
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return false

  // Solid white card background so mobile banking apps scan reliably
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  // Top burgundy accent bar
  ctx.fillStyle = '#230f15'
  ctx.fillRect(0, 0, width, 96)
  ctx.fillStyle = '#f0c2cb'
  ctx.font = '700 18px "Noto Sans Thai", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('PROMPTPAY QR PAYMENT', width / 2, 42)
  ctx.fillStyle = '#ffffff'
  ctx.font = '800 24px "Noto Sans Thai", system-ui, sans-serif'
  const headerTitle = (eventTitle || 'ชมรมกรีฑา มมส.').slice(0, 42)
  ctx.fillText(headerTitle, width / 2, 74)

  // Crisp QR code with generous white quiet-zone
  const qrSize = 540
  const qrX = Math.round((width - qrSize) / 2)
  const qrY = 140
  ctx.strokeStyle = '#ece2e0'
  ctx.lineWidth = 2
  ctx.strokeRect(qrX - 16, qrY - 16, qrSize + 32, qrSize + 32)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize)
  ctx.imageSmoothingEnabled = true

  // Recipient & Amount footer
  ctx.fillStyle = '#271b1d'
  ctx.font = '800 28px "Noto Sans Thai", system-ui, sans-serif'
  if (recipientName) {
    ctx.fillText(recipientName.slice(0, 38), width / 2, 756)
  }
  if (amountText) {
    ctx.fillStyle = '#c22133'
    ctx.font = '800 36px "Noto Sans Thai", system-ui, sans-serif'
    ctx.fillText(`ยอดชำระ ฿${amountText} บาท`, width / 2, 814)
  }
  ctx.fillStyle = '#7e7073'
  ctx.font = '500 18px "Noto Sans Thai", system-ui, sans-serif'
  ctx.fillText('เปิดแอปธนาคาร เลือก “สแกน” แล้วเลือกรูปภาพนี้จากคลังรูปภาพ', width / 2, 882)

  const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!pngBlob) return false

  const safeAmount = String(amountText || 'payment').replace(/[^0-9.]+/g, '') || 'qr'
  const fileName = `promptpay-msu-${safeAmount}.png`

  // On iOS touch devices, Web Share sheet offers native "Save Image" directly into Photos album
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (isIOS && typeof navigator.canShare === 'function') {
    const file = new File([pngBlob], fileName, { type: 'image/png' })
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'QR พร้อมเพย์' })
        return true
      } catch (err) {
        if (err?.name === 'AbortError') return false
      }
    }
  }

  // Standard 1-click download (Desktop + Android Chrome)
  const dlUrl = URL.createObjectURL(pngBlob)
  const a = document.createElement('a')
  a.href = dlUrl
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(dlUrl), 5000)
  return true
}
