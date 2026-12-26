export function mediaUrl(url) {
  if (!url) return undefined
  return url.startsWith('/') && !url.startsWith('//')
    ? import.meta.env.BASE_URL + url.slice(1)
    : url
}
