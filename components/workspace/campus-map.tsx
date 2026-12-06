"use client"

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
  return (
    <div className={styles.map} role="group" aria-label="Schematic campus map">
      <Image
        className={styles.image}
        src="/campus-map.svg"
        alt=""
        width={campusMapWidth}
        height={campusMapHeight}
        unoptimized
      />
      {campusMapShapes.map((shape) => {
        const choice = choices.find((entry) => entry.shapeId === shape.id)
        if (!choice) return null
        return (
          <button
            key={shape.id}
            type="button"
            className={styles.shape}
            aria-label={choice.label}
            aria-pressed={value === choice.value}
            title={choice.label}
            disabled={disabled}
            onClick={() => onChange(choice.value)}
            style={{
              left: (100 * shape.x) / campusMapWidth + "%",
              top: (100 * shape.y) / campusMapHeight + "%",
              width: (100 * shape.width) / campusMapWidth + "%",
              height: (100 * shape.height) / campusMapHeight + "%",
            }}
          />
        )
      })}
    </div>
  )
}
