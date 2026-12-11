// QR Model 2, byte mode, error correction M. The six supported versions
// have equally sized blocks within each version and no version information area.
const layouts = [
  { blocks: 1, data: 16, parity: 10 },
  { blocks: 1, data: 28, parity: 16 },
  { blocks: 1, data: 44, parity: 26 },
  { blocks: 2, data: 32, parity: 18 },
  { blocks: 2, data: 43, parity: 24 },
  { blocks: 4, data: 27, parity: 16 },
]

function multiply(left: number, right: number) {
  let product = 0
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >> 7) * 0x11d)
    product ^= ((right >> bit) & 1) * left
  }
  return product
}

function parityBytes(data: number[], degree: number) {
  const divisor = Array<number>(degree).fill(0)
  divisor[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      divisor[j] = multiply(divisor[j], root) ^ (divisor[j + 1] ?? 0)
    }
    root = multiply(root, 2)
  }
  const parity = Array<number>(degree).fill(0)
  for (const byte of data) {
    const factor = byte ^ parity.shift()!
    parity.push(0)
    for (let i = 0; i < degree; i++) parity[i] ^= multiply(divisor[i], factor)
  }
  return parity
}

export function encodeTagQr(text: string): boolean[][] {
  const payload = new TextEncoder().encode(text)
  const layoutIndex = layouts.findIndex(({ blocks, data }) => payload.length + 2 <= blocks * data)
  if (layoutIndex < 0) throw new RangeError("Tag URL exceeds the QR capacity of 106 bytes.")
  const { blocks, data, parity } = layouts[layoutIndex]
  const version = layoutIndex + 1
  // Byte-mode marker and 8-bit length occupy 12 bits. The 4-bit terminator
  // completes the last byte; alternating pad bytes fill the rest.
  const bytes = [0x40 | (payload.length >> 4)]
  let carry = (payload.length & 15) << 4
  for (const byte of payload) {
    bytes.push(carry | (byte >> 4))
    carry = (byte & 15) << 4
  }
  bytes.push(carry)
  for (let pad = 0; bytes.length < blocks * data; pad++) {
    bytes.push(pad % 2 === 0 ? 0xec : 0x11)
  }
  const chunks = Array.from({ length: blocks }, (_, i) => bytes.slice(i * data, (i + 1) * data))
  const corrections = chunks.map((chunk) => parityBytes(chunk, parity))
  const stream: number[] = []
  for (let i = 0; i < data; i++) for (const chunk of chunks) stream.push(chunk[i])
  for (let i = 0; i < parity; i++) for (const correction of corrections) stream.push(correction[i])

  const size = 17 + 4 * version
  const modules = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null))
  for (let i = 0; i < size; i++) {
    modules[6][i] = i % 2 === 0
    modules[i][6] = i % 2 === 0
  }
  for (const [centerX, centerY] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = centerX + dx
        const y = centerY + dy
        if (x < 0 || x >= size || y < 0 || y >= size) continue
        const ring = Math.max(Math.abs(dx), Math.abs(dy))
        modules[y][x] = ring !== 2 && ring !== 4
      }
    }
  }
  if (version > 1) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        modules[size - 7 + dy][size - 7 + dx] = Math.max(Math.abs(dx), Math.abs(dy)) !== 1
      }
    }
  }

  // BCH-encoded, XOR-masked format information for level M and mask 0.
  const formatBit = (index: number) => ((0x5412 >> index) & 1) !== 0
  for (let i = 0; i < 6; i++) modules[i][8] = formatBit(i)
  modules[7][8] = formatBit(6)
  modules[8][8] = formatBit(7)
  modules[8][7] = formatBit(8)
  for (let i = 9; i < 15; i++) modules[8][14 - i] = formatBit(i)
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = formatBit(i)
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = formatBit(i)
  modules[size - 8][8] = true

  let index = 0
  let upward = true
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--
    for (let row = 0; row < size; row++) {
      const y = upward ? size - 1 - row : row
      for (let x = right; x >= right - 1; x--) {
        if (modules[y][x] !== null) continue
        const bit = ((stream[index >> 3] ?? 0) >> (7 - (index & 7))) & 1
        modules[y][x] = Boolean(bit) !== ((x + y) % 2 === 0)
        index++
      }
    }
    upward = !upward
  }
  return modules.map((row) => row.map(Boolean))
}

export function tagQrSvg(text: string) {
  const modules = encodeTagQr(text)
  const size = modules.length + 8
  const path = modules.flatMap((row, y) =>
    row.map((dark, x) => dark ? `M${x + 4} ${y + 4}h1v1h-1z` : "")
  ).join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path fill="#000" d="${path}"/></svg>`
}
