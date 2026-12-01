"use client";

import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";
import { savePushSubscriptionAction } from "@/lib/notifications/push-actions";

type PushState = "checking" | "unsupported" | "denied" | "on" | "off";

const DISMISS_KEY = "ctf.pushPrompt.dismissed.v1";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/**
 * Petit bandeau d'invitation affiché sur les tableaux de bord tant que
 * l'appareil courant n'est pas abonné aux notifications push. La croix le
 * masque définitivement — le réglage reste possible depuis la cloche.
 * Ne rend rien côté serveur : aucun risque de décalage d'hydratation.
 */
export function PushOptInPrompt({ audience = "student" }: { audience?: "student" | "staff" }) {
  const [push, setPush] = useState<PushState>("checking");
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    let cancelled = false;
    const detect = async () => {
      try {
        if (!cancelled) setHidden(localStorage.getItem(DISMISS_KEY) === "1");
      } catch {
        if (!cancelled) setHidden(true);
      }
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || !vapidKey) {
        if (!cancelled) setPush("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setPush("denied");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (!cancelled) setPush(sub ? "on" : "off");
      } catch {
        if (!cancelled) setPush("unsupported");
      }
    };
    void detect();
    return () => {
      cancelled = true;
    };
  }, [vapidKey]);

  if (push !== "off" || hidden) return null;

  const enable = async () => {
    if (!vapidKey) return;
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPush(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
      });
      const keys = sub.toJSON().keys;
      const res = await savePushSubscriptionAction({
        endpoint: sub.endpoint,
        keys: { p256dh: keys?.p256dh ?? "", auth: keys?.auth ?? "" },
        userAgent: navigator.userAgent.slice(0, 300),
      });
      if (!res.ok) {
        await sub.unsubscribe();
        setError("Activation impossible pour le moment — réessayez depuis la cloche de notifications.");
        return;
      }
      setPush("on");
    } catch {
      setError("Activation impossible pour le moment — réessayez plus tard.");
    } finally {
      setBusy(false);
    }
  };

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* stockage indisponible : masqué pour la session seulement */
    }
    setHidden(true);
  };

  const text =
    audience === "staff"
      ? "Activez les notifications pour être prévenu des demandes à traiter sur cet appareil — même l'application fermée."
      : "Activez les notifications pour suivre nouvelles leçons, messages et réponses sur votre dossier — même l'application fermée.";

  return (
    <div className="flex items-start gap-3 rounded-2xl border border-or/30 bg-or/10 p-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-or/40 text-or-light">
        <BellRing aria-hidden className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-blanc">Restez informé</p>
        <p className="mt-0.5 text-xs leading-relaxed text-blanc/60">{error ?? text}</p>
        <button
          type="button"
          onClick={enable}
          disabled={busy}
          className="mt-2.5 rounded-lg bg-or px-3 py-1.5 text-xs font-semibold text-noir transition-colors hover:bg-or-light disabled:opacity-50"
        >
          {busy ? "Activation…" : "Activer"}
        </button>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Ne plus afficher ce message"
        className="grid size-8 shrink-0 place-items-center rounded-lg text-blanc/50 transition-colors hover:bg-noir/40 hover:text-blanc"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
