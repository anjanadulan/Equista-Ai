"use client"

import { useEffect, useRef, useState } from "react"

type ItemRect = { left: number; top: number; width: number; height: number }
const selectedItem = '[aria-current="page"], [aria-pressed="true"], [aria-selected="true"]'

export function useFluidHover(selector: string, trackSelection: boolean) {
  const root = useRef<HTMLElement | null>(null)
  const [hover, setHover] = useState<ItemRect | null>(null)
  const [selected, setSelected] = useState<ItemRect | null>(null)

  useEffect(() => {
    if (!root.current) return
    const group = root.current
    let pointerItem: HTMLElement | null = null
    let focusItem: HTMLElement | null = null

    function findItem(target: EventTarget | null) {
      const item = target instanceof Element ? target.closest<HTMLElement>(selector) : null
      return item && item.closest("[data-fluid-hover]") === group && !item.closest('[inert], :disabled, [aria-disabled="true"]')
        ? item
        : null
    }

    function measure() {
      const bounds = group.getBoundingClientRect()
      function rect(item: HTMLElement | null) {
        if (!item || !group.contains(item) || item.closest("[inert]")) return null
        const { left, top, width, height } = item.getBoundingClientRect()
        if (!width || !height) return null
        return {
          left: left - bounds.left - group.clientLeft + group.scrollLeft,
          top: top - bounds.top - group.clientTop + group.scrollTop,
          width,
          height,
        }
      }
      const current = trackSelection
        ? Array.from(group.querySelectorAll<HTMLElement>(selector)).find((item) => item.matches(selectedItem))
        : null
      const active = pointerItem ?? focusItem
      setSelected(rect(current ?? null))
      setHover(active !== current ? rect(active) : null)
    }

    function onPointerOver(event: PointerEvent) {
      if (event.pointerType === "touch") return
      const item = findItem(event.target)
      if (!item || item === pointerItem) return
      pointerItem = item
      measure()
    }
    function onPointerLeave() {
      pointerItem = null
      measure()
    }
    function onFocus(event: FocusEvent) {
      const target = event.type === "focusin" ? event.target : event.relatedTarget
      focusItem = target instanceof Element && target.matches(":focus-visible")
        ? findItem(target)
        : null
      measure()
    }

    const resize = new ResizeObserver(measure)
    function observeItems() {
      resize.disconnect()
      resize.observe(group)
      group.querySelectorAll(selector).forEach((item) => resize.observe(item))
      measure()
    }

    const mutations = new MutationObserver((records) => {
      if (records.some((record) => record.type === "childList")) observeItems()
      else measure()
    })
    mutations.observe(group, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-current", "aria-pressed", "aria-selected", "inert"],
    })
    group.addEventListener("pointerover", onPointerOver)
    group.addEventListener("pointerleave", onPointerLeave)
    group.addEventListener("focusin", onFocus)
    group.addEventListener("focusout", onFocus)
    observeItems()
    return () => {
      mutations.disconnect()
      resize.disconnect()
      group.removeEventListener("pointerover", onPointerOver)
      group.removeEventListener("pointerleave", onPointerLeave)
      group.removeEventListener("focusin", onFocus)
      group.removeEventListener("focusout", onFocus)
    }
  }, [selector, trackSelection])

  return { root, hover, selected }
}
