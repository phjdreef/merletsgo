import { useEffect, useState } from "react";
import { screenMode } from "../../shared/screen.js";
import type { ScreenSchedule } from "../../shared/types.js";

export function useScreenSaver(schedule: ScreenSchedule | undefined, paused: boolean, onStart: () => void): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!schedule?.enabled || paused) {
      setVisible(false);
      return;
    }
    let lastActivity = Date.now();
    let shown = false;
    function activity() {
      lastActivity = Date.now();
      if (shown) {
        shown = false;
        setVisible(false);
      }
    }
    function check() {
      const next = Date.now() - lastActivity >= 60_000 && screenMode(schedule) === "school";
      if (next === shown) return;
      shown = next;
      if (shown) onStart();
      setVisible(shown);
    }
    const events = ["pointerdown", "keydown", "wheel", "touchmove", "scroll"] as const;
    for (const event of events) window.addEventListener(event, activity, { capture: true, passive: true });
    const timer = window.setInterval(check, 1000);
    return () => {
      window.clearInterval(timer);
      for (const event of events) window.removeEventListener(event, activity, true);
    };
  }, [schedule, paused, onStart]);

  return visible;
}
