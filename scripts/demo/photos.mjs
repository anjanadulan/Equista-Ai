// Drawn item pictures for the demo. No real photo, person or belonging is shown.
import sharp from "sharp"

const SIZE = 960

const surfaces = {
  desk: {
    base: ["#d9b48a", "#c0946a"],
    detail: Array.from({ length: 9 }, (_, index) => {
      const y = 40 + index * 112
      return `<path d="M0 ${y} C 240 ${y - 16}, 520 ${y + 20}, 960 ${y - 6}" stroke="#9d7448" stroke-opacity=".28" stroke-width="${2 + (index % 3)}" fill="none"/>`
    }).join(""),
  },
  floor: {
    base: ["#cfd5da", "#aab2ba"],
    detail: [320, 640]
      .map(
        (line) =>
          `<path d="M${line} 0V960M0 ${line}H960" stroke="#8d959e" stroke-opacity=".55" stroke-width="5"/>`
      )
      .join(""),
  },
  grass: {
    base: ["#8fb56a", "#648f47"],
    detail: Array.from({ length: 170 }, (_, index) => {
      const x = Math.abs(Math.sin(index * 12.9898) * 43758.5) % 960
      const y = Math.abs(Math.sin(index * 78.233) * 12543.1) % 960
      return `<path d="M${x} ${y}q${(index % 5) * 3 - 6} -16 ${(index % 7) * 3 - 9} -30" stroke="${index % 2 ? "#4f7a36" : "#a9cd80"}" stroke-width="4" stroke-linecap="round" fill="none" opacity=".55"/>`
    }).join(""),
  },
  bench: {
    base: ["#8f9aa8", "#6c7785"],
    detail: [230, 470, 710]
      .map((y) => `<rect y="${y}" width="960" height="16" fill="#4a5461" opacity=".55"/>`)
      .join(""),
  },
}

const gradient = (id, stops, direction = 'x1="0" x2="1" y1="0" y2="0"') =>
  `<linearGradient id="${id}" ${direction}>${stops
    .map((color, index) => `<stop offset="${index / (stops.length - 1)}" stop-color="${color}"/>`)
    .join("")}</linearGradient>`

/** Every drawing is centred on 0,0 and stays within about 300 units of it. */
const items = {
  bottle: {
    defs:
      gradient("steel", ["#163f86", "#3f82dc", "#2a63b8", "#12336f"]) +
      gradient("cap", ["#20242b", "#5a626e", "#2c313a", "#14171c"]),
    body: `
      <rect x="-54" y="-318" width="108" height="92" rx="20" fill="url(#cap)"/>
      <path d="M-22 -318a22 26 0 0 1 44 0" fill="none" stroke="#2c313a" stroke-width="15"/>
      <path d="M-62 -226H62C66 -196 104 -186 104 -136V262Q104 306 60 306H-60Q-104 306 -104 262V-136C-104 -186 -66 -196 -62 -226Z" fill="url(#steel)"/>
      <rect x="-72" y="-128" width="24" height="380" rx="12" fill="#fff" opacity=".32"/>
      <path d="M-104 232H104" stroke="#c9d6ea" stroke-width="7" opacity=".7"/>
      <g transform="translate(26 40)"><circle r="46" fill="#f5f1e6"/><path d="M-32 20 L-8 -18 L6 2 L16 -10 L34 20Z" fill="#3d6b58"/><circle cx="16" cy="-24" r="7" fill="#f0a63c"/></g>`,
  },
  backpack: {
    defs:
      gradient("cloth", ["#17191f", "#353a45", "#23262e", "#111318"]) +
      gradient("pocket", ["#2a2e37", "#434957", "#262a33"]),
    body: `
      <path d="M-70 -262C-70 -330 70 -330 70 -262" fill="none" stroke="#15171c" stroke-width="24"/>
      <path d="M-196 60C-262 80 -258 220 -190 250M196 60C262 80 258 220 190 250" fill="none" stroke="#1b1e25" stroke-width="30"/>
      <path d="M-196 -120Q-196 -272 0 -272Q196 -272 196 -120V236Q196 298 134 298H-134Q-196 298 -196 236Z" fill="url(#cloth)"/>
      <path d="M-158 -96Q-150 -222 0 -224Q150 -222 158 -96" fill="none" stroke="#8b93a3" stroke-width="7" stroke-dasharray="11 6"/>
      <rect x="-142" y="26" width="284" height="226" rx="38" fill="url(#pocket)"/>
      <path d="M-122 74H122" stroke="#9aa3b4" stroke-width="7" stroke-dasharray="11 6"/>
      <rect x="104" y="70" width="14" height="50" rx="6" fill="#d9573f"/>
      <rect x="-58" y="-104" width="116" height="42" rx="10" fill="#3d7f8f"/>
      <path d="M-40 -83H40" stroke="#d8eef0" stroke-width="7" stroke-linecap="round"/>`,
  },
  umbrella: {
    defs:
      gradient("canopy", ["#8c1420", "#e03a45", "#b81f2d", "#76101a"]) +
      gradient("shaft", ["#7e858f", "#e8ebef", "#7e858f"]),
    body: `
      <rect x="-9" y="-330" width="18" height="70" rx="8" fill="url(#shaft)"/>
      <path d="M-26 -270Q0 -300 26 -270L74 150Q40 190 0 176Q-40 190 -74 150Z" fill="url(#canopy)"/>
      <path d="M-8 -268L-28 172M10 -268L34 172" stroke="#6b0d17" stroke-width="5" opacity=".7"/>
      <path d="M-64 58Q0 92 64 58L68 92Q0 128 -68 92Z" fill="#f3f0ea"/>
      <circle cx="20" cy="93" r="9" fill="#a8adb5"/>
      <rect x="-10" y="170" width="20" height="60" fill="url(#shaft)"/>
      <path d="M0 226V262Q0 316 48 316Q92 316 92 268" fill="none" stroke="#5a3822" stroke-width="32" stroke-linecap="round"/>`,
  },
  calculator: {
    defs:
      gradient("case", ["#2b3038", "#474e5a", "#2b3038"]) +
      gradient("screen", ["#b9cdb4", "#94ad90"], 'x1="0" x2="0" y1="0" y2="1"'),
    body: `
      <rect x="-172" y="-306" width="344" height="612" rx="40" fill="url(#case)"/>
      <rect x="-144" y="-272" width="288" height="118" rx="16" fill="#1a1d23"/>
      <rect x="-130" y="-258" width="260" height="90" rx="8" fill="url(#screen)"/>
      <text x="116" y="-194" font-family="monospace" font-size="52" text-anchor="end" fill="#2a3a2c">3.14159</text>
      ${Array.from({ length: 30 }, (_, index) => {
        const column = index % 5
        const row = Math.floor(index / 5)
        const color = row < 2 ? "#5d6675" : column > 2 && row < 4 ? "#d8743a" : "#e9ecf0"
        return `<rect x="${-140 + column * 58}" y="${-122 + row * 66}" width="48" height="46" rx="10" fill="${color}"/>`
      }).join("")}
      <rect x="60" y="-300" width="66" height="22" rx="4" fill="#6a4a38"/>`,
  },
  earbuds: {
    defs:
      gradient("shell", ["#d6dbe2", "#ffffff", "#eef1f5", "#c3c9d2"]) +
      gradient("inside", ["#aab2bd", "#dfe4ea"], 'x1="0" x2="0" y1="0" y2="1"'),
    body: `
      <path d="M-190 -40Q-190 -190 -70 -190H70Q190 -190 190 -40Z" fill="url(#shell)"/>
      <rect x="-190" y="-46" width="380" height="250" rx="96" fill="url(#shell)"/>
      <ellipse cy="-30" rx="172" ry="44" fill="url(#inside)"/>
      <g fill="#fafbfc" stroke="#b7bec8" stroke-width="5"><path d="M-92 -20V-104Q-92 -142 -54 -142T-16 -104Q-16 -72 -48 -70V-20Z"/><path d="M92 -20V-104Q92 -142 54 -142T16 -104Q16 -72 48 -70V-20Z"/></g>
      <circle cy="96" r="11" fill="#58c08a"/>
      <path d="M150 166Q230 180 236 252" fill="none" stroke="#e58a3c" stroke-width="14" stroke-linecap="round"/>
      <circle cx="236" cy="266" r="26" fill="none" stroke="#e58a3c" stroke-width="12"/>`,
  },
  wallet: {
    defs:
      gradient("leather", ["#5b361f", "#8d5a37", "#74462a", "#4f2e1a"]) +
      gradient("flap", ["#7d4d2d", "#a06a43", "#6b4126"]),
    body: `
      <rect x="-262" y="-172" width="524" height="344" rx="34" fill="url(#leather)"/>
      <path d="M-262 -138Q-262 -172 -228 -172H228Q262 -172 262 -138V-26Q0 58 -262 -26Z" fill="url(#flap)"/>
      <path d="M-240 -136Q-238 -150 -224 -150H224Q238 -150 240 -136M-240 136Q-238 150 -224 150H224Q238 150 240 136" fill="none" stroke="#d9b48a" stroke-width="5" stroke-dasharray="14 9"/>
      <circle cy="6" r="21" fill="#c9a24f"/><circle cx="-5" cy="1" r="8" fill="#f1d894"/>
      <rect x="150" y="76" width="74" height="40" rx="6" fill="#4b2b18" opacity=".8"/>`,
  },
  charger: {
    defs: gradient("brick", ["#23262c", "#4a4f59", "#2a2d34"]),
    body: `
      <path d="M-90 -40C-300 -60 -290 -270 -110 -250S90 -300 200 -230S260 -70 150 -90" fill="none" stroke="#1d2025" stroke-width="20" stroke-linecap="round"/>
      <path d="M130 90C290 80 300 260 170 266S-60 300 -190 236" fill="none" stroke="#1d2025" stroke-width="14" stroke-linecap="round"/>
      <rect x="-160" y="-88" width="310" height="196" rx="34" fill="url(#brick)"/>
      <rect x="-116" y="-44" width="170" height="104" rx="8" fill="#d9dde3"/>
      <path d="M-98 -20H34M-98 4H10M-98 28H22" stroke="#7a828e" stroke-width="8"/>
      <circle cx="104" cy="8" r="10" fill="#63c7ee"/>
      <rect x="-250" y="206" width="78" height="42" rx="10" fill="#33373f" transform="rotate(20 -210 226)"/>
      <rect x="-276" y="216" width="34" height="20" rx="4" fill="#c9ced6" transform="rotate(20 -210 226)"/>`,
  },
  keys: {
    defs:
      gradient("strap", ["#d8641f", "#f79142", "#d8641f"]) +
      gradient("brass", ["#a97f2c", "#f0cf7a", "#b0862f"]) +
      gradient("silver", ["#8e96a1", "#eceff3", "#959da8"]),
    body: `
      <path d="M-30 -60C-200 -140 -180 -320 0 -310S200 -140 30 -60" fill="none" stroke="url(#strap)" stroke-width="40"/>
      <circle cy="-16" r="52" fill="none" stroke="#a9b0ba" stroke-width="13"/>
      <g transform="rotate(24) translate(0 40)"><circle cy="50" r="52" fill="url(#brass)"/><circle cy="34" r="15" fill="#6d5220"/><path d="M-17 96H17V262L0 280L-17 262Z" fill="url(#brass)"/><path d="M17 170H38V190H17M17 214H32V234H17" fill="#b0862f"/></g>
      <g transform="rotate(-26) translate(0 40)"><rect x="-46" width="92" height="92" rx="26" fill="url(#silver)"/><circle cy="32" r="15" fill="#5d646e"/><path d="M-15 90H15V244L0 262L-15 244Z" fill="url(#silver)"/><path d="M-15 150H-34V170H-15M-15 192H-30V210H-15" fill="#959da8"/></g>`,
  },
  glasses: {
    defs: gradient("lens", ["#dcebf5", "#a9c6da"], 'x1="0" x2="1" y1="0" y2="1"'),
    body: `
      <path d="M-262 -40Q-300 -190 -190 -230M262 -40Q300 -190 190 -230" fill="none" stroke="#3a2418" stroke-width="20" stroke-linecap="round"/>
      <g fill="url(#lens)" fill-opacity=".75" stroke="#5b3622" stroke-width="24"><rect x="-272" y="-82" width="232" height="190" rx="78"/><rect x="40" y="-82" width="232" height="190" rx="78"/></g>
      <path d="M-44 -8Q0 -50 44 -8" fill="none" stroke="#5b3622" stroke-width="22"/>
      <path d="M-222 -8L-162 -48M90 -8L150 -48" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".8"/>`,
  },
  notebook: {
    defs: gradient("cover", ["#1f6b4c", "#33946c", "#2a7f5c"]),
    body: `
      <rect x="-196" y="-272" width="412" height="560" rx="16" fill="#f4f0e4"/>
      <rect x="-210" y="-286" width="412" height="560" rx="18" fill="url(#cover)"/>
      <rect x="-104" y="-190" width="230" height="118" rx="10" fill="#f4efe0"/>
      <path d="M-80 -152H100M-80 -116H58" stroke="#8c9a90" stroke-width="8" stroke-linecap="round"/>
      <path d="M170 -286V274" stroke="#12402e" stroke-width="16"/>
      ${Array.from({ length: 14 }, (_, index) => `<path d="M-232 ${-250 + index * 38}q22 -18 44 0" fill="none" stroke="#c4cad2" stroke-width="11" stroke-linecap="round"/>`).join("")}`,
  },
}

/** `view` changes the angle, surface and light, so two photos of one item are not equal. */
function draw(item, { surface, rotate = 0, scale = 1, shade = 0 }) {
  const { base, detail } = surfaces[surface]
  const { defs, body } = items[item]
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
    <defs>
      ${gradient("ground", base, 'x1="0" x2="1" y1="0" y2="1"')}${defs}
      <radialGradient id="light" cx=".3" cy=".2" r="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></radialGradient>
      <filter id="shadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="16"/><feOffset dx="22" dy="30"/><feComponentTransfer><feFuncA type="linear" slope=".45"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <rect width="100%" height="100%" fill="url(#ground)"/>${detail}
    <g filter="url(#shadow)"><g transform="translate(480 480) rotate(${rotate}) scale(${scale})">${body}</g></g>
    <rect width="100%" height="100%" fill="url(#light)"/>
    <rect width="100%" height="100%" fill="#0b1020" opacity="${shade}"/>
  </svg>`)
}

/** The caption is what the simulated model "sees" in the picture. */
const catalogue = {
  "bottle-lost": ["bottle", "blue steel water bottle", { surface: "desk", rotate: -8 }],
  "bottle-found": ["bottle", "blue steel water bottle", { surface: "floor", rotate: 24, scale: 0.94, shade: 0.12 }],
  "bottle-search": ["bottle", "blue steel water bottle", { surface: "bench", rotate: -38, scale: 0.9 }],
  "backpack-lost": ["backpack", "black laptop backpack", { surface: "floor", rotate: 0 }],
  "backpack-found": ["backpack", "black laptop backpack", { surface: "bench", rotate: -14, scale: 0.92, shade: 0.1 }],
  "umbrella-lost": ["umbrella", "red folding umbrella", { surface: "floor", rotate: 38 }],
  "umbrella-found": ["umbrella", "red folding umbrella", { surface: "bench", rotate: -52, scale: 0.95 }],
  "calculator-lost": ["calculator", "black scientific calculator", { surface: "desk", rotate: 10 }],
  "calculator-found": ["calculator", "black scientific calculator", { surface: "bench", rotate: -18, scale: 0.94, shade: 0.08 }],
  "earbuds-lost": ["earbuds", "white wireless earbuds charging case", { surface: "desk", rotate: -6 }],
  "earbuds-found": ["earbuds", "white wireless earbuds charging case", { surface: "grass", rotate: 14, scale: 0.88 }],
  "wallet-found": ["wallet", "brown leather wallet", { surface: "floor", rotate: 12 }],
  "charger-found": ["charger", "black laptop charger cable", { surface: "desk", rotate: 4 }],
  "keys-found": ["keys", "keys orange lanyard", { surface: "bench", rotate: 8 }],
  "glasses-found": ["glasses", "brown glasses", { surface: "desk", rotate: -10 }],
  "notebook-lost": ["notebook", "green notebook", { surface: "desk", rotate: 9, scale: 0.98 }],
}

/** Every demo photo as WebP, keyed by name: `{ image, caption }`. */
export async function renderPhotos() {
  const photos = await Promise.all(
    Object.entries(catalogue).map(async ([name, [item, caption, view]]) => [
      name,
      { caption, image: await sharp(draw(item, view)).webp({ quality: 84 }).toBuffer() },
    ])
  )
  return Object.fromEntries(photos)
}
