import { main } from "./admin.mjs"

const [, , operation, ...options] = process.argv
try {
  await main(operation, options)
} catch (error) {
  console.error(
    error.code ? "[" + error.code + "] " + error.message : error.message
  )
  process.exitCode = 1
}
