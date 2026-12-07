"use client"

import { displayValue } from "@/lib/i18n/labels"

import { useTranslator } from "@/lib/i18n/client"
import { useState } from "react"

import type {
  CampusZone,
  ZoneLink,
} from "@/components/workspace/campus-map-data"
import { campusMapShapes } from "@/components/workspace/campus-map-shapes"
import { CampusMap } from "@/components/workspace/campus-map"
import styles from "@/components/workspace/campus-map.module.css"
import { ChoiceField } from "@/components/ui/choice-field"
import { Action, Field, Panel } from "@/components/workspace/ui"
import { changeZoneNeighbour, saveZonePlacement } from "./map-actions"

export function ZoneMapEditor({
  zones,
  links,
}: {
  zones: CampusZone[]
  links: ZoneLink[]
}) {
  const { t } = useTranslator()
  const [selected, setSelected] = useState(
    zones.find((zone) => zone.active)?.id ?? zones[0]?.id ?? ""
  )
  const zone = zones.find(({ id }) => id === selected)
  if (!zone) return null

  return (
    <Panel className="eq-form-panel">
      <h2>{t("admin.campusMapAndNeighbouringZones")}</h2>
      <p className="eq-helper">
        {t("admin.theMapIsASchematicVerifyThe")}
      </p>
      <Field id="admin-campus-zone" label={t("admin.zone")}>
        <ChoiceField
          id="admin-campus-zone"
          name="zone"
          value={selected}
          onValueChange={setSelected}
          options={zones.map(({ id, name, active }) => ({
            value: id,
            label: name + (active ? "" : t("admin.retired")),
          }))}
        />
      </Field>
      <ZoneSettings key={zone.id} zone={zone} zones={zones} links={links} />
    </Panel>
  )
}

function ZoneSettings({
  zone,
  zones,
  links,
}: {
  zone: CampusZone
  zones: CampusZone[]
  links: ZoneLink[]
}) {
  const translator = useTranslator()
  const { t } = translator
  const [shape, setShape] = useState<string>(zone.mapShapeId ?? "")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const neighbours = new Set(
    links.flatMap(({ zoneA, zoneB }) => {
      if (zoneA === zone.id) return [zoneB]
      if (zoneB === zone.id) return [zoneA]
      return []
    })
  )
  const candidates = zones.filter(
    (candidate) =>
      candidate.id !== zone.id &&
      (neighbours.has(candidate.id) || (zone.active && candidate.active))
  )
  const usedShapes = new Set(
    zones
      .filter((candidate) => candidate.active && candidate.id !== zone.id)
      .map(({ mapShapeId }) => mapShapeId)
  )
  const availableShapes = campusMapShapes.filter(
    ({ id }) => !usedShapes.has(id) || id === zone.mapShapeId
  )
  const shapeName = campusMapShapes.find(
    ({ id }) => id === zone.mapShapeId
  )?.label

  async function update(
    change: () => Promise<string | null>,
    confirmed: string
  ) {
    setBusy(true)
    setMessage("")
    try {
      const error = await change()
      setMessage(error ?? confirmed)
    } catch {
      setMessage(t("admin.theChangeCouldNotBeConfirmedReload"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="eq-form">
      {zone.active ? (
        <>
          <Field id="admin-zone-shape" label={t("admin.mapShape")}>
            <ChoiceField
              id="admin-zone-shape"
              name="shape"
              value={shape}
              onValueChange={setShape}
              options={[
                { value: "", label: t("admin.noMapShape") },
                ...availableShapes.map(({ id, label }) => ({
                  value: id,
                  label: displayValue(translator, label),
                })),
              ]}
            />
          </Field>
          <CampusMap
            choices={availableShapes.map(({ id, label }) => ({
              shapeId: id,
              label: displayValue(translator, label),
              value: id,
            }))}
            value={shape}
            onChange={setShape}
            disabled={busy}
          />
          <Action
            disabled={busy || shape === (zone.mapShapeId ?? "")}
            onClick={() =>
              update(
                () => saveZonePlacement(zone.id, shape),
                t("admin.mapShapeSaved")
              )
            }
          >
            {t("admin.saveMapShape")}
          </Action>
        </>
      ) : (
        <p className="eq-helper">
          {t("admin.retiredZoneShape", { shape: shapeName ? displayValue(translator, shapeName) : t("admin.unassigned") })}
        </p>
      )}
      <fieldset className="eq-form">
        <legend>{t("admin.neighbouringZones")}</legend>
        {candidates.length ? (
          <div className={styles.neighbours}>
            {candidates.map((candidate) => {
              const adjacent = neighbours.has(candidate.id)
              const label =
                candidate.name + (candidate.active ? "" : " (retired)")
              return zone.active ? (
                <Action
                  key={candidate.id}
                  variant="secondary"
                  disabled={busy}
                  aria-pressed={adjacent}
                  onClick={() =>
                    update(
                      () =>
                        changeZoneNeighbour(zone.id, candidate.id, !adjacent),
                      adjacent ? t("admin.neighbourRemoved") : t("admin.neighbourAdded")
                    )
                  }
                >
                  {label}
                </Action>
              ) : (
                <span key={candidate.id}>{label}</span>
              )
            })}
          </div>
        ) : (
          <p className="eq-helper">{t("admin.noNeighbouringZonesToShow")}</p>
        )}
      </fieldset>
      <p role="status">{message}</p>
    </div>
  )
}
