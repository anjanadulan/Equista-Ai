"use client"

import { useTranslator } from "@/lib/i18n/client"
import { useEffect, useState } from "react"

type Status = "checking" | "unsupported" | "off" | "on" | "blocked" | "busy" | "error"

function urlBase64ToBytes(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/")
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
}

function pushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  )
}

// Reads the current state only. It never asks for permission on page load.
export function PushNotificationToggle({ available }: { available: boolean }) {
  const { t } = useTranslator()
  const [status, setStatus] = useState<Status>("checking")

  useEffect(() => {
    let active = true
    async function check() {
      if (!available || !pushSupported()) return "unsupported" as const
      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration) return "unsupported" as const
      const subscription = await registration.pushManager.getSubscription()
      if (Notification.permission === "denied") return "blocked" as const
      return subscription && Notification.permission === "granted"
        ? ("on" as const)
        : ("off" as const)
    }
    check()
      .then((next) => active && setStatus(next))
      .catch(() => active && setStatus("error"))
    return () => {
      active = false
    }
  }, [available])

  // Permission is requested here, in response to the click.
  async function enable() {
    setStatus("busy")
    try {
      const permission = await Notification.requestPermission()
      if (permission === "denied") return setStatus("blocked")
      if (permission !== "granted") return setStatus("off")

      const registration = await navigator.serviceWorker.ready
      const keyResponse = await fetch("/api/push/public-key", {
        cache: "no-store",
        credentials: "same-origin",
      })
      if (!keyResponse.ok) throw new Error("Unavailable")
      const { publicKey } = (await keyResponse.json()) as { publicKey: string }

      // Replace any older browser subscription, which may use a different key.
      await (await registration.pushManager.getSubscription())?.unsubscribe()
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToBytes(publicKey),
      })
      const saved = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(subscription.toJSON()),
      })
      if (!saved.ok) {
        await subscription.unsubscribe()
        throw new Error("Not saved")
      }
      setStatus("on")
    } catch {
      setStatus("error")
    }
  }

  async function disable() {
    setStatus("busy")
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        const removed = await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        })
        if (!removed.ok) throw new Error("Not removed")
        await subscription.unsubscribe()
      }
      setStatus("off")
    } catch {
      setStatus("error")
    }
  }

  if (status === "unsupported") {
    return (
      <p className="eq-auth-feedback">
        {t("inbox.appNotificationsAreNotAvailableInThis")}
      </p>
    )
  }

  const on = status === "on"
  return (
    <div className="eq-push-toggle">
      <p id="push-toggle-help">
        {t("inbox.getAShortAlertOnThisDevice")}
      </p>
      <button
        type="button"
        role="switch"
        className="eq-switch"
        aria-checked={on}
        aria-labelledby="app-notifications-heading"
        aria-describedby="push-toggle-help"
        disabled={status === "checking" || status === "busy"}
        onClick={on ? disable : enable}
      >
        <span className="eq-switch-track" aria-hidden />
        {on ? t("inbox.on") : t("inbox.off")}
      </button>
      {status === "blocked" && (
        <p className="eq-auth-feedback" role="status">
          {t("inbox.notificationsAreBlockedForThisSiteAllow")}
        </p>
      )}
      {status === "error" && (
        <p className="eq-auth-feedback" role="alert">
          {t("inbox.unableToChangeAppNotificationsTryAgain")}
        </p>
      )}
    </div>
  )
}
