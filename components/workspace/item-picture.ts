import {
  BackpackIcon,
  BaseballCapIcon,
  BaseballHelmetIcon,
  BatteryChargingIcon,
  BeltIcon,
  BookIcon,
  BowlFoodIcon,
  BriefcaseIcon,
  CalculatorIcon,
  CameraIcon,
  CoatHangerIcon,
  CoffeeIcon,
  CreditCardIcon,
  CricketIcon,
  DeviceMobileIcon,
  DevicesIcon,
  DeviceTabletIcon,
  EraserIcon,
  EyeglassesIcon,
  FaceMaskIcon,
  FileTextIcon,
  FolderIcon,
  GuitarIcon,
  HandbagIcon,
  HandbagSimpleIcon,
  HandIcon,
  HardDriveIcon,
  HeadphonesIcon,
  HighlighterIcon,
  HoodieIcon,
  IdentificationBadgeIcon,
  IdentificationCardIcon,
  ImageSquareIcon,
  KeyboardIcon,
  KeyIcon,
  LaptopIcon,
  MoneyIcon,
  MouseIcon,
  NotebookIcon,
  PackageIcon,
  PantsIcon,
  PaperclipIcon,
  PencilIcon,
  PencilRulerIcon,
  PenIcon,
  PillIcon,
  PlugChargingIcon,
  PlugIcon,
  PuzzlePieceIcon,
  RacquetIcon,
  RulerIcon,
  ScissorsIcon,
  ShoppingBagIcon,
  SketchLogoIcon,
  SneakerIcon,
  SoccerBallIcon,
  SockIcon,
  SpeakerHifiIcon,
  SprayBottleIcon,
  SunglassesIcon,
  TicketIcon,
  ToteIcon,
  TowelIcon,
  TShirtIcon,
  UmbrellaIcon,
  UsbIcon,
  WalletIcon,
  WatchIcon,
  type Icon,
} from "@phosphor-icons/react"

import { readUnits } from "../../lib/language/concepts.ts"

export type ItemPicture = {
  tone: "lavender" | "orange" | "pink" | "mint"
  /** Phosphor has no water bottle or earbuds, so ItemArt draws them. */
  icon: Icon | "bottle" | "earbuds"
}

/** Keys are the item terms of lib/language/vocabulary.ts. */
export const itemPictures: Readonly<Record<string, ItemPicture>> = {
  bottle: { icon: "bottle", tone: "lavender" },
  umbrella: { icon: UmbrellaIcon, tone: "orange" },
  backpack: { icon: BackpackIcon, tone: "pink" },
  headphones: { icon: HeadphonesIcon, tone: "pink" },
  pouch: { icon: HandbagSimpleIcon, tone: "mint" },
  "pencil case": { icon: PencilRulerIcon, tone: "mint" },
  earphones: { icon: "earbuds", tone: "lavender" },
  mug: { icon: CoffeeIcon, tone: "orange" },
  cup: { icon: CoffeeIcon, tone: "orange" },
  "lunch box": { icon: BowlFoodIcon, tone: "orange" },
  bag: { icon: ToteIcon, tone: "pink" },
  handbag: { icon: HandbagIcon, tone: "pink" },
  "laptop bag": { icon: BriefcaseIcon, tone: "lavender" },
  "shopping bag": { icon: ShoppingBagIcon, tone: "mint" },
  wallet: { icon: WalletIcon, tone: "orange" },
  phone: { icon: DeviceMobileIcon, tone: "lavender" },
  "phone case": { icon: DeviceMobileIcon, tone: "pink" },
  laptop: { icon: LaptopIcon, tone: "lavender" },
  tablet: { icon: DeviceTabletIcon, tone: "lavender" },
  charger: { icon: PlugChargingIcon, tone: "lavender" },
  cable: { icon: UsbIcon, tone: "lavender" },
  adapter: { icon: PlugIcon, tone: "lavender" },
  "power bank": { icon: BatteryChargingIcon, tone: "mint" },
  "usb drive": { icon: UsbIcon, tone: "mint" },
  "hard drive": { icon: HardDriveIcon, tone: "lavender" },
  mouse: { icon: MouseIcon, tone: "lavender" },
  keyboard: { icon: KeyboardIcon, tone: "lavender" },
  speaker: { icon: SpeakerHifiIcon, tone: "pink" },
  camera: { icon: CameraIcon, tone: "lavender" },
  calculator: { icon: CalculatorIcon, tone: "mint" },
  watch: { icon: WatchIcon, tone: "orange" },
  glasses: { icon: EyeglassesIcon, tone: "mint" },
  sunglasses: { icon: SunglassesIcon, tone: "orange" },
  "glasses case": { icon: EyeglassesIcon, tone: "mint" },
  key: { icon: KeyIcon, tone: "orange" },
  keychain: { icon: KeyIcon, tone: "orange" },
  "id card": { icon: IdentificationCardIcon, tone: "mint" },
  "bank card": { icon: CreditCardIcon, tone: "lavender" },
  licence: { icon: IdentificationCardIcon, tone: "mint" },
  passport: { icon: IdentificationBadgeIcon, tone: "mint" },
  ticket: { icon: TicketIcon, tone: "pink" },
  lanyard: { icon: IdentificationBadgeIcon, tone: "mint" },
  notebook: { icon: NotebookIcon, tone: "mint" },
  book: { icon: BookIcon, tone: "mint" },
  file: { icon: FolderIcon, tone: "orange" },
  document: { icon: FileTextIcon, tone: "lavender" },
  pen: { icon: PenIcon, tone: "mint" },
  pencil: { icon: PencilIcon, tone: "mint" },
  marker: { icon: HighlighterIcon, tone: "pink" },
  ruler: { icon: RulerIcon, tone: "mint" },
  eraser: { icon: EraserIcon, tone: "pink" },
  scissors: { icon: ScissorsIcon, tone: "mint" },
  stapler: { icon: PaperclipIcon, tone: "mint" },
  ring: { icon: SketchLogoIcon, tone: "pink" },
  necklace: { icon: SketchLogoIcon, tone: "pink" },
  bracelet: { icon: SketchLogoIcon, tone: "pink" },
  earring: { icon: SketchLogoIcon, tone: "pink" },
  cap: { icon: BaseballCapIcon, tone: "lavender" },
  helmet: { icon: BaseballHelmetIcon, tone: "orange" },
  jacket: { icon: HoodieIcon, tone: "lavender" },
  hoodie: { icon: HoodieIcon, tone: "lavender" },
  "lab coat": { icon: CoatHangerIcon, tone: "mint" },
  shirt: { icon: TShirtIcon, tone: "mint" },
  trousers: { icon: PantsIcon, tone: "lavender" },
  shoes: { icon: SneakerIcon, tone: "pink" },
  slippers: { icon: SneakerIcon, tone: "pink" },
  socks: { icon: SockIcon, tone: "pink" },
  gloves: { icon: HandIcon, tone: "orange" },
  scarf: { icon: CoatHangerIcon, tone: "pink" },
  tie: { icon: CoatHangerIcon, tone: "lavender" },
  belt: { icon: BeltIcon, tone: "orange" },
  towel: { icon: TowelIcon, tone: "mint" },
  mask: { icon: FaceMaskIcon, tone: "mint" },
  ball: { icon: SoccerBallIcon, tone: "mint" },
  bat: { icon: CricketIcon, tone: "orange" },
  racket: { icon: RacquetIcon, tone: "orange" },
  perfume: { icon: SprayBottleIcon, tone: "pink" },
  medicine: { icon: PillIcon, tone: "pink" },
  cash: { icon: MoneyIcon, tone: "mint" },
  toy: { icon: PuzzlePieceIcon, tone: "pink" },
  guitar: { icon: GuitarIcon, tone: "orange" },
}

/** For titles that name no known item, in categories wider than one item. */
const categoryPictures: Readonly<Record<string, ItemPicture>> = {
  electronics: { icon: DevicesIcon, tone: "lavender" },
  stationery: { icon: PencilRulerIcon, tone: "mint" },
  clothing: { icon: CoatHangerIcon, tone: "pink" },
}

const unknown: ItemPicture = { icon: PackageIcon, tone: "lavender" }

/** A listing that is only a photo. */
export const photoOnlyPicture: ItemPicture = { icon: ImageSquareIcon, tone: "mint" }

/** What comes after these describes the item or the place, not the item itself. */
const AFTER_ITEM = new Set(["with", "on", "in", "near", "for", "from", "at", "and", "inside", "containing"])

/** The item a title is about: "black laptop charger" is a charger, "backpack with laptop sleeve" a backpack. */
function mainItem(title: string) {
  let item: string | null = null
  for (const { words, concept } of readUnits(title)) {
    if (concept?.kind === "item") item = concept.term
    else if (item && !concept && AFTER_ITEM.has(words[0])) break
  }
  return item
}

/** Chosen by what the item is, in any of the languages the vocabulary knows. */
export function itemPicture(title: string, categoryName = ""): ItemPicture {
  const item = mainItem(title) ?? mainItem(categoryName)
  if (item && Object.hasOwn(itemPictures, item)) return itemPictures[item]
  const category = categoryName.trim().toLowerCase()
  return Object.hasOwn(categoryPictures, category) ? categoryPictures[category] : unknown
}
