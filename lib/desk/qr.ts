// QR Model 2, version 6-L, byte mode. This fixed size covers up to 134 URL bytes.
const size = 41
const dataWords = 136
const blockWords = 68
const parityWords = 18

function multiply(a: number, b: number) {
  let product = 0
  while (b > 0) {
    if (b & 1) product ^= a
    a <<= 1
    if (a & 0x100) a ^= 0x11d
    b >>= 1
  }
  return product
}

function reedSolomon(data: number[]) {
  let generator = [1]
  let root = 1
  for (let degree = 0; degree < parityWords; degree++) {
    const next = Array<number>(generator.length + 1).fill(0)
    for (const [index, coefficient] of generator.entries()) {
      next[index] ^= coefficient
      next[index + 1] ^= multiply(coefficient, root)
    }
    generator = next
    root = multiply(root, 2)
  }
  const work = [...data, ...Array<number>(parityWords).fill(0)]
  for (let offset = 0; offset < data.length; offset++) {
    const lead = work[offset]
    for (let term = 1; term < generator.length; term++)
      work[offset + term] ^= multiply(generator[term], lead)
  }
  return work.slice(data.length)
}

function codewords(bytes: Uint8Array) {
  const bits: number[] = []
  function append(value: number, length: number) {
    for (let bit = length - 1; bit >= 0; bit--) bits.push((value >> bit) & 1)
  }
  append(4, 4)
  append(bytes.length, 8)
  for (const byte of bytes) append(byte, 8)
  append(0, 4)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8)
    data.push(bits.slice(i, i + 8).reduce((word, bit) => (word << 1) | bit, 0))
  for (let pad = 0; data.length < dataWords; pad++)
    data.push(pad % 2 === 0 ? 0xec : 0x11)
  const first = data.slice(0, blockWords)
  const second = data.slice(blockWords)
  const interleave = (a: number[], b: number[]) => a.flatMap((word, index) => [word, b[index]])
  return [...interleave(first, second), ...interleave(reedSolomon(first), reedSolomon(second))]
}

export function handoverQrPath(url: string) {
  const bytes = new TextEncoder().encode(url)
  if (!bytes.length || bytes.length > 134) return null
  const words = codewords(bytes)
  const grid = Array.from({ length: size }, () => Array<number>(size).fill(-1))
  function set(x: number, y: number, dark: boolean) {
    if (x >= 0 && x < size && y >= 0 && y < size) grid[y][x] = Number(dark)
  }

  // Fixed modules reserve cells before the data stream is placed.
  for (let i = 8; i < size - 8; i++) {
    set(i, 6, i % 2 === 0)
    set(6, i, i % 2 === 0)
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy))
        set(cx + dx, cy + dy, ring !== 2 && ring !== 4)
      }
    }
  }
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++)
      set(34 + dx, 34 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)

  const formatBit = (bit: number) => Boolean((0x77c4 >> bit) & 1) // Level L, mask 0.
  for (let i = 0; i < 6; i++) set(8, i, formatBit(i))
  set(8, 7, formatBit(6))
  set(8, 8, formatBit(7))
  set(7, 8, formatBit(8))
  for (let i = 9; i < 15; i++) set(14 - i, 8, formatBit(i))
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, formatBit(i))
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, formatBit(i))
  set(8, size - 8, true)

  let index = 0
  let upwards = true
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--
    for (let step = 0; step < size; step++) {
      const y = upwards ? size - 1 - step : step
      for (let x = right; x >= right - 1; x--) {
        if (grid[y][x] !== -1) continue
        const bit = ((words[index >> 3] ?? 0) >> (7 - (index & 7))) & 1
        grid[y][x] = bit ^ Number((x + y) % 2 === 0)
        index++
      }
    }
    upwards = !upwards
  }

  const modules: string[] = []
  for (const [y, row] of grid.entries())
    for (const [x, cell] of row.entries())
      if (cell === 1) modules.push(`M${x + 4},${y + 4}h1v1h-1z`)
  return modules.join("")
}
