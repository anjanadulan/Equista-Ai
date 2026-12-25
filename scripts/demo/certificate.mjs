import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto"

// The smallest X.509 certificate the demo gateway needs, valid for one day and only on
// this computer. Node can use certificates but has no function to create one.
function der(tag, ...parts) {
  const body = Buffer.concat(parts)
  const size = body.length
  const length =
    size < 128 ? [size] : size < 256 ? [0x81, size] : [0x82, size >> 8, size & 255]
  return Buffer.concat([Buffer.from([tag, ...length]), body])
}
const sequence = (...parts) => der(0x30, ...parts)
const oid = (hex) => der(0x06, Buffer.from(hex, "hex"))
const time = (date) =>
  der(0x18, Buffer.from(date.toISOString().replace(/[-:T]|\.\d+/g, "")))
const extension = (id, value, critical = false) =>
  sequence(
    oid(id),
    ...(critical ? [der(0x01, Buffer.from([255]))] : []),
    der(0x04, value)
  )

const pem = (label, body) =>
  `-----BEGIN ${label}-----\n${body.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END ${label}-----\n`

/** A self-signed certificate for the given host names. Returns PEM strings. */
export function createCertificate(hosts) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" })
  const ecdsaSha256 = sequence(oid("2a8648ce3d040302"))
  const name = sequence(
    der(0x31, sequence(oid("550403"), der(0x0c, Buffer.from("EquistaAI local demo"))))
  )
  const serial = Buffer.concat([Buffer.from([1]), randomBytes(15)])
  const now = Date.now()
  const spki = publicKey.export({ type: "spki", format: "der" })
  const body = sequence(
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, serial),
    ecdsaSha256,
    name,
    sequence(time(new Date(now - 3_600_000)), time(new Date(now + 86_400_000))),
    name,
    spki,
    der(
      0xa3,
      sequence(
        extension("551d13", sequence(der(0x01, Buffer.from([255]))), true),
        extension("551d11", sequence(...hosts.map((host) => der(0x82, Buffer.from(host))))),
        extension("551d0e", der(0x04, createHash("sha1").update(spki).digest()))
      )
    )
  )
  const signature = sign("sha256", body, privateKey)
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }),
    cert: pem(
      "CERTIFICATE",
      sequence(body, ecdsaSha256, der(0x03, Buffer.from([0]), signature))
    ),
  }
}
