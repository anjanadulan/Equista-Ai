"use client"

import { useTranslator } from "@/lib/i18n/client"
import { displayValue } from "@/lib/i18n/labels"
import Image from "next/image"
import type { CampusShapeId } from "./campus-map-shapes"
import {
  campusMapHeight,
  campusMapShapes,
  campusMapWidth,
} from "./campus-map-shapes"
import styles from "./campus-map.module.css"

export type MapChoice = { shapeId: CampusShapeId; value: string; label: string }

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
      <Image
        className={styles.image}
        src="/campus-map.svg"
        alt=""
        width={campusMapWidth}
        height={campusMapHeight}
        unoptimized
      />
      <span className={styles.title} aria-hidden>{t("search.campusSchematic")}</span>
      <span className={styles.entrance} aria-hidden>{t("search.mapEntrance")}</span>
      {campusMapShapes.map((shape) => {
        const choice = choices.find((entry) => entry.shapeId === shape.id)
        const label = displayValue(translator, shape.label)
        const bounds = {
          left: (100 * shape.x) / campusMapWidth + "%",
          top: (100 * shape.y) / campusMapHeight + "%",
          width: (100 * shape.width) / campusMapWidth + "%",
          height: (100 * shape.height) / campusMapHeight + "%",
        }
        return (
          <div key={shape.id} className={styles.region} style={bounds}>
            <span aria-hidden>{label}</span>
            {choice && (
              <button
                type="button"
                className={styles.shape}
                aria-label={choice.label}
                aria-pressed={value === choice.value}
                title={choice.label}
                disabled={disabled}
                onClick={() => onChange(choice.value)}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
