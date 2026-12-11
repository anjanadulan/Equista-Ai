export const TAG_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
const tagCodePattern = /^[0-9A-HJKMNP-TV-Z]{20}$/i
const emailPattern = /[^\s@<>]+@[^\s@<>]+\.[\p{L}]{2,}/giu
const phonePattern = /(?<![\p{L}\p{N}])(?:\+|\()?\p{Nd}(?:[ \t().-]*\p{Nd}){6,}(?![\p{L}\p{N}])/gu

export function normalizeTagCode(value: string) {
  return value.length === 20 && tagCodePattern.test(value) ? value.toUpperCase() : null
}

export function tagReturnTo(path: string) {
  const code = path.startsWith("/t/") && normalizeTagCode(path.slice(3))
  return code ? "/t/" + code : null
}

export function stripFinderContact(value: string) {
  const redact = (match: string) => match.length < 9 ? "[…]" : "[removed]"
  return value.replace(emailPattern, redact).replace(phonePattern, redact)
}
