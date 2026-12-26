import { useEffect } from "react";
import { getBuild } from "./api.js";

export function useAppUpdates(inactivitySeconds: number, reload: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let checking = false;
    let lastActivity = Date.now();
    const activity = () => { lastActivity = Date.now(); };
    const events = ["pointerdown", "keydown", "wheel", "touchmove", "scroll"] as const;
    for (const event of events) window.addEventListener(event, activity, { capture: true, passive: true });

    const timer = window.setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        const build = await getBuild();
        if (active && build !== __APP_BUILD__ && Date.now() - lastActivity >= inactivitySeconds * 1000) {
          reload();
        }
      } catch (failure) {
        console.warn("Controleren op een nieuwe appversie mislukt:", failure);
      } finally {
        checking = false;
      }
    }, 30000);

    return () => {
      active = false;
      window.clearInterval(timer);
      for (const event of events) window.removeEventListener(event, activity, true);
    };
  }, [inactivitySeconds, reload, enabled]);
}
