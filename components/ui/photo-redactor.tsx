"use client"

import {
  ArrowCounterClockwiseIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react"
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"

import { useTranslator } from "@/lib/i18n/client"
import {
  boxAround,
  boxBetween,
  moveBox,
  resizeBox,
  type Corner,
  type CoverBox,
  type CoverChange,
  type CoverHistory,
  type Point,
} from "./photo-redactor-model"
import styles from "./photo-redactor.module.css"

const corners: Corner[] = ["nw", "ne", "sw", "se"]
const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}
const STEP = 0.02
/** Shorter drags are taps. A tap adds a cover around the finger. */
const TAP = 0.02

type Drag = { start: Point; box: CoverBox | null; corner: Corner | null }

/** Lets people put solid covers on a photo with a mouse, a finger or the keyboard. */
export function PhotoRedactor({ src, alt, covers, onChange, disabled = false }: {
  src: string
  alt: string
  covers: CoverHistory
  onChange: (change: CoverChange) => void
  disabled?: boolean
}) {
  const { t } = useTranslator()
  const help = useId()
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  /** The cover being drawn, moved or resized, before it is kept. */
  const [draft, setDraft] = useState<CoverBox | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const { boxes, past } = covers
  const nextId =
    1 + Math.max(0, ...boxes.map(({ id }) => id), ...past.flat().map(({ id }) => id))
  const shown = draft
    ? boxes.some(({ id }) => id === draft.id)
      ? boxes.map((box) => (box.id === draft.id ? draft : box))
      : [...boxes, draft]
    : boxes

  function pointAt(event: PointerEvent): Point {
    const area = stage.current!.getBoundingClientRect()
    return {
      x: (event.clientX - area.left) / area.width,
      y: (event.clientY - area.top) / area.height,
    }
  }

  function begin(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0 || drag.current) return
    const target = event.target as HTMLElement
    const id = Number(target.closest<HTMLElement>("[data-cover]")?.dataset.cover)
    const box = boxes.find((item) => item.id === id) ?? null
    const corner = (target.closest<HTMLElement>("[data-corner]")?.dataset.corner ?? null) as Corner | null
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { start: pointAt(event), box, corner }
    setSelected(box?.id ?? null)
  }

  function follow(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const { start, box, corner } = drag.current
    const point = pointAt(event)
    const dx = point.x - start.x
    const dy = point.y - start.y
    if (!draft && Math.hypot(dx, dy) < TAP) return
    setDraft(
      !box
        ? boxBetween(nextId, start, point)
        : corner
          ? resizeBox(box, corner, dx, dy)
          : moveBox(box, dx, dy)
    )
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const { start, box } = drag.current
    drag.current = null
    setDraft(null)
    if (event.type === "pointercancel") return
    const kept = draft ?? (box ? null : boxAround(nextId, start))
    if (!kept) return
    onChange({ type: "put", box: kept })
    setSelected(kept.id)
  }

  function add() {
    // Step aside from earlier covers, so a new one never hides behind them.
    const offset = (boxes.length % 5) * 0.08
    onChange({ type: "put", box: boxAround(nextId, { x: 0.34 + offset, y: 0.34 + offset }) })
    setSelected(nextId)
    requestAnimationFrame(() =>
      stage.current?.querySelector<HTMLElement>(`[data-cover="${nextId}"]`)?.focus()
    )
  }

  function remove(id: number) {
    onChange({ type: "remove", id })
    setSelected(null)
    stage.current?.focus()
  }

  function pressKey(event: KeyboardEvent, box: CoverBox) {
    if (disabled) return
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault()
      remove(box.id)
      return
    }
    const direction = arrows[event.key]
    if (!direction) return
    event.preventDefault()
    const [dx, dy] = direction.map((value) => value * STEP)
    onChange({
      type: "put",
      box: event.shiftKey ? resizeBox(box, "se", dx, dy) : moveBox(box, dx, dy),
    })
  }

  return (
    <div className={styles.redactor}>
      <div className={styles.toolbar} role="group" aria-label={t("cover.tools")}>
        <button type="button" className={styles.tool} data-primary autoFocus disabled={disabled} onClick={add}>
          <PlusIcon size={18} weight="bold" aria-hidden /> {t("cover.add")}
        </button>
        <button
          type="button"
          className={styles.tool}
          disabled={disabled || !past.length}
          onClick={() => {
            onChange({ type: "undo" })
            setSelected(null)
          }}
        >
          <ArrowCounterClockwiseIcon size={18} aria-hidden /> {t("cover.undo")}
        </button>
        <button
          type="button"
          className={styles.tool}
          disabled={disabled || !boxes.length}
          onClick={() => {
            onChange({ type: "clear" })
            setSelected(null)
          }}
        >
          <TrashIcon size={18} aria-hidden /> {t("cover.clear")}
        </button>
      </div>
      <div
        ref={stage}
        className={styles.stage}
        tabIndex={-1}
        role="group"
        aria-label={t("cover.area")}
        aria-describedby={help}
        data-disabled={disabled || undefined}
        onPointerDown={begin}
        onPointerMove={follow}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        {/* The chosen photo is a local object URL, so there is nothing to optimise. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} draggable={false} />
        {shown.map((box, index) => (
          <button
            key={box.id}
            type="button"
            className={styles.cover}
            data-cover={box.id}
            data-selected={selected === box.id || undefined}
            aria-label={t("cover.box", { number: index + 1 })}
            aria-describedby={help}
            disabled={disabled}
            style={{
              left: box.x * 100 + "%",
              top: box.y * 100 + "%",
              width: box.w * 100 + "%",
              height: box.h * 100 + "%",
            }}
            onFocus={() => setSelected(box.id)}
            onKeyDown={(event) => pressKey(event, box)}
          >
            {selected === box.id &&
              corners.map((corner) => (
                <span key={corner} className={styles.corner} data-corner={corner} />
              ))}
          </button>
        ))}
      </div>
      <p id={help} className={styles.help}>
        <span>{t("cover.helpTouch")}</span> <span className={styles.keys}>{t("cover.helpKeys")}</span>
      </p>
      <p className="eq-sr-only" role="status">
        {boxes.length ? t("cover.count", { count: boxes.length }) : t("cover.countNone")}
      </p>
    </div>
  )
}
