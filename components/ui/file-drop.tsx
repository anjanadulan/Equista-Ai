"use client"

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react"
import { UploadSimpleIcon } from "@phosphor-icons/react"
import { useTranslator } from "@/lib/i18n/client"
import styles from "./workspace-controls.module.css"

type Props = Omit<ComponentProps<"input">, "type" | "onChange" | "ref"> & {
  onInputRef?: (node: HTMLInputElement | null) => void
  onFileChange?: (file: File | undefined) => void
}

export function FileDrop({ onInputRef, onFileChange, disabled, ...props }: Props) {
  const { t } = useTranslator()
  const input = useRef<HTMLInputElement>(null)
  const attachInput = useCallback((node: HTMLInputElement | null) => {
    input.current = node
    onInputRef?.(node)
  }, [onInputRef])
  const [dragging, setDragging] = useState(false)
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<string>()

  useEffect(() => {
    const form = input.current?.form
    const reset = () => {
      setFile(undefined)
      setPreview(undefined)
    }
    form?.addEventListener("reset", reset)
    return () => form?.removeEventListener("reset", reset)
  }, [input])

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  function choose(file?: File) {
    if (onFileChange) onFileChange(file)
    else {
      setFile(file)
      setPreview(file?.type.startsWith("image/") ? URL.createObjectURL(file) : undefined)
    }
  }

  return (
    <>
      <div
        className={styles.drop}
        data-dragging={dragging || undefined}
        data-disabled={disabled || undefined}
        data-invalid={props["aria-invalid"] || undefined}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return
          event.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          const first = event.dataTransfer.files[0]
          if (!first || disabled || !input.current) return
          const selected = new DataTransfer()
          selected.items.add(first)
          input.current.files = selected.files
          choose(first)
        }}
      >
        <input
          {...props}
          ref={attachInput}
          type="file"
          disabled={disabled}
          onChange={(event) => choose(event.currentTarget.files?.[0])}
        />
        <span className={styles.dropIcon}><UploadSimpleIcon size={21} aria-hidden /></span>
        <span>{t("forms.dropPhoto")}</span>
      </div>
      {file && (
        <div className="eq-photo-preview">
          {preview && file.type.startsWith("image/") && (
            // The selected image is a local object URL.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" width={96} height={74} />
          )}
          <span>{file.name}</span>
          <button
            className="eq-action eq-action-plain"
            type="button"
            disabled={disabled}
            onClick={() => {
              if (input.current) input.current.value = ""
              choose()
              input.current?.focus()
            }}
          >
            {t("reports.removePhoto")}
          </button>
        </div>
      )}
    </>
  )
}
