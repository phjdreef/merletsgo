import { useEffect, useRef } from "react";
import type { Appointment } from "../../shared/types.js";
import { formatLocations } from "../../shared/appointment.js";
import { translate as t } from "../../shared/i18n.js";
import type { Language, MessageKey } from "../../shared/i18n.js";
import { currentWeek } from "./date.js";
import { speakScheduleMessage } from "./speech.js";

const timeZone = "Europe/Amsterdam";

interface SpeechSchedule {
  appointments: Appointment[] | null;
  week: string | null;
  language: Language;
  reminderMinutes: number;
}

function localDay(timestamp: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp * 1000));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function appointmentKey(appointment: Appointment): string {
  return `${appointment.id ?? ""}:${appointment.start}:${appointment.end}:${appointment.locations?.join(",") ?? ""}`;
}

export function useScheduleSpeech({ appointments, week, language, reminderMinutes }: SpeechSchedule) {
  const announced = useRef(new Set<string>());
  const phraseIndex = useRef(0);

  useEffect(() => {
    if (!appointments || week !== currentWeek()) {
      announced.current.clear();
      return;
    }

    const today = localDay(Date.now() / 1000);
    const schedule = appointments
      .filter((appointment) => !appointment.cancelled && localDay(appointment.start) === today)
      .sort((a, b) => a.start - b.start);
    if (!schedule.length) return;
    let timer: number | undefined;
    const controller = new AbortController();
    const reminderLeadTime = reminderMinutes * 60;

    function sayOnce(key: string, keys: readonly [MessageKey, ...MessageKey[]], params: Record<string, string | number> = {}) {
      if (announced.current.has(key)) return;
      announced.current.add(key);

      const messageKey = keys[phraseIndex.current % keys.length] ?? keys[0];
      phraseIndex.current++;
      speakScheduleMessage(t(language, messageKey, params), language, controller.signal);
    }

    function checkSchedule() {
      const now = Date.now() / 1000;
      const next = schedule.find((appointment) => appointment.start > now);

      if (next) {
        const key = `upcoming:${appointmentKey(next)}`;
        if (!announced.current.has(key) && next.start - now <= reminderLeadTime) {
          const minutes = Math.max(1, Math.ceil((next.start - now) / 60));
          const room = formatLocations(next.locations);
          const keys = room
            ? ["speechUpcomingRoomOne", "speechUpcomingRoomTwo", "speechUpcomingRoomThree"] as const
            : ["speechUpcomingOne", "speechUpcomingTwo", "speechUpcomingThree"] as const;
          sayOnce(key, keys, { minutes, ...(room ? { room } : {}) });
        }

        const nextCheck = announced.current.has(key) ? next.start : next.start - reminderLeadTime;
        timer = window.setTimeout(checkSchedule, Math.max(1, (nextCheck - now) * 1000));
        return;
      }

      const last = schedule[schedule.length - 1];
      if (last && last.end <= now) {
        sayOnce(`home:${today}:${appointmentKey(last)}`, ["speechHomeOne", "speechHomeTwo", "speechHomeThree"]);
        return;
      }
      if (last) timer = window.setTimeout(checkSchedule, Math.max(1, (last.end - now) * 1000));
    }

    checkSchedule();
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [appointments, language, week, reminderMinutes]);
}
