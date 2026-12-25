import { createHash } from "node:crypto"

/** One documented password for every demo account. It only exists on this computer. */
export const DEMO_PASSWORD = "equista-demo-2026"

/** Fictional people. The keys are the names used by shot.mjs --as and browser.session. */
export const demoAccounts = {
  owner: { email: "owner@student.nibm.lk", name: "Nethmi Perera", role: "Reporter" },
  finder: { email: "finder@student.nibm.lk", name: "Kasun Silva", role: "Reporter" },
  impostor: { email: "impostor@student.nibm.lk", name: "Sahan Fernando", role: "Reporter" },
  custodian: { email: "custodian@nibm.lk", name: "Ishara Gunawardena", role: "Custodian" },
  assistant: { email: "assistant@nibm.lk", name: "Ruwan Bandara", role: "Custodian" },
  admin: { email: "admin@nibm.lk", name: "Dilani Jayasuriya", role: "Administrator" },
}

/**
 * The same name always gives the same id, so links keep working after a restart. Reports
 * and claims use their names in seed.mjs, for example demoId("bottle-found").
 */
export function demoId(name) {
  const hex = createHash("sha256").update("equista-demo:" + name).digest("hex")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
