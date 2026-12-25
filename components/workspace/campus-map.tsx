"use client"

import {
  BooksIcon,
  CarIcon,
  ChalkboardTeacherIcon,
  ForkKnifeIcon,
  MapPinIcon,
  MicrophoneStageIcon,
  ShieldCheckIcon,
  SoccerBallIcon,
  type Icon,
} from "@phosphor-icons/react"

import { useTranslator } from "@/lib/i18n/client"
import { displayValue } from "@/lib/i18n/labels"
import type { CampusShapeId } from "./campus-map-shapes"
import {
  campusMapHeight,
  campusMapShapes,
  campusMapWidth,
} from "./campus-map-shapes"
import styles from "./campus-map.module.css"

export type MapChoice = { shapeId: CampusShapeId; value: string; label: string }

const looks: Record<CampusShapeId, { icon: Icon; tone: "study" | "food" | "open" | "help" }> = {
  library: { icon: BooksIcon, tone: "study" },
  "lecture-a": { icon: ChalkboardTeacherIcon, tone: "study" },
  auditorium: { icon: MicrophoneStageIcon, tone: "study" },
  "lecture-b": { icon: ChalkboardTeacherIcon, tone: "study" },
  "car-park": { icon: CarIcon, tone: "open" },
  security: { icon: ShieldCheckIcon, tone: "help" },
  canteen: { icon: ForkKnifeIcon, tone: "food" },
  sports: { icon: SoccerBallIcon, tone: "open" },
}

/** A schematic campus. Places with a choice are buttons; the others are only drawn. */
export function CampusMap({
  choices,
  value,
  onChange,
  disabled = false,
}: {
  choices: MapChoice[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const translator = useTranslator()
  const { t } = translator
  return (
    <div className={styles.map} role="group" aria-label={t("search.schematicCampusMap")}>
      <svg
        className={styles.ground}
        viewBox={`0 0 ${campusMapWidth} ${campusMapHeight}`}
        preserveAspectRatio="none"
        aria-hidden
      >
        <path className={styles.path} d="M302 440V30M20 231h600" />
        <path className={styles.road} d="M0 388h640v52H0z" />
        <path className={styles.lane} d="M0 414h640" />
      </svg>
      <span className={styles.entrance} aria-hidden>{t("search.mapEntrance")}</span>
      {campusMapShapes.map((shape) => {
        const choice = choices.find((entry) => entry.shapeId === shape.id)
        const { icon, tone } = looks[shape.id]
        const name = displayValue(translator, shape.label)
        // A campus can link any zone to a shape, so the shape's own name and icon may not fit it.
        const fits =
          !choice || [shape.label, name].some((own) => choice.label.toLowerCase().includes(own.toLowerCase()))
        const chosen = Boolean(choice) && value === choice?.value
        const Icon = chosen || !fits ? MapPinIcon : icon
        const content = (
          <>
            <Icon className={styles.icon} weight={chosen ? "fill" : "duotone"} aria-hidden />
            <span aria-hidden>{choice?.label ?? name}</span>
          </>
        )
        const look = {
          className: styles.shape,
          "data-place": shape.id,
          "data-tone": tone,
          style: {
            left: (100 * shape.x) / campusMapWidth + "%",
            top: (100 * shape.y) / campusMapHeight + "%",
            width: (100 * shape.width) / campusMapWidth + "%",
            height: (100 * shape.height) / campusMapHeight + "%",
          },
        }
        return choice ? (
          <button
            key={shape.id}
            type="button"
            {...look}
            aria-label={choice.label}
            aria-pressed={chosen}
            title={choice.label}
            disabled={disabled}
            onClick={() => onChange(choice.value)}
          >
            {content}
          </button>
        ) : (
          <div key={shape.id} {...look} data-inactive>{content}</div>
        )
      })}
    </div>
  )
}
