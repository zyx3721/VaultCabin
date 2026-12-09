"use client";

import { useEffect, useRef } from "react";
import { api, ApiError } from "@/lib/api";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "scroll", "touchstart"] as const;

/**
 * 只在真实用户活动时节流续期，避免通知轮询等后台请求让会话永不过期。
 */
export function SessionActivity({ intervalMs }: { intervalMs: number }) {
  const lastPingRef = useRef(0);
  const inFlightRef = useRef(false);

  useEffect(() => {
    const ping = () => {
      if (document.visibilityState !== "visible") return;

      const now = Date.now();
      if (inFlightRef.current || now - lastPingRef.current < intervalMs) return;

      lastPingRef.current = now;
      inFlightRef.current = true;
      void api
        .post("/api/auth/refresh")
        .catch((error) => {
          if (error instanceof ApiError && error.status === 401) return;
          console.warn("[session] 会话续期失败", error);
        })
        .finally(() => {
          inFlightRef.current = false;
        });
    };

    ping();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") ping();
    };

    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, ping, { capture: true, passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, ping, { capture: true });
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [intervalMs]);

  return null;
}
