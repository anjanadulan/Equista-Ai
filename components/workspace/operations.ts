export function personInitials(name: string) {
  const words = name.trim().split(/\s+/u)
  if (words.length === 1) return Array.from(words[0]).slice(0, 2).join("").toUpperCase()
  return (Array.from(words[0])[0] + Array.from(words[words.length - 1])[0]).toUpperCase()
}
