import { useEffect, useState } from "react";
import { defaultScreenSchedule } from "../../shared/screen.js";
import { isScreenSchedule } from "../../shared/types.js";
import type { ScreenDay, ScreenSchedule } from "../../shared/types.js";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import { getScreenStatus } from "../lib/api.js";
import { Button } from "./ui/button.js";
import { openKeyboardOnPointer } from "./OnScreenKeyboard.js";
import type { KeyboardRequest } from "./OnScreenKeyboard.js";

const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

interface Props {
  language: Language;
  schedule: ScreenSchedule | undefined;
  open: boolean;
  onChange: (value: ScreenSchedule) => void;
  onOpenKeyboard: (request: KeyboardRequest) => void;
}

export function ScreenSettings({ language, schedule, open, onChange, onOpenKeyboard }: Props) {
  const [draft, setDraft] = useState(() => schedule ?? defaultScreenSchedule());
  const [invalid, setInvalid] = useState(false);
  const [status, setStatus] = useState<"checking" | "available" | "unavailable" | "error">("checking");
  useEffect(() => {
    setDraft(schedule ?? defaultScreenSchedule());
    setInvalid(false);
  }, [schedule, open]);
  useEffect(() => {
    if (!open || !draft.enabled) return;
    let active = true;
    setStatus("checking");
    const check = () => {
      void getScreenStatus().then((available) => {
        if (active) setStatus(available ? "available" : "unavailable");
      }).catch((error: unknown) => {
        console.error("Schermstatus controleren mislukt:", error);
        if (active) setStatus("error");
      });
    };
    check();
    const timer = window.setInterval(check, 15_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [open, draft.enabled]);

  function updateDay(index: number, change: Partial<ScreenDay>) {
    setInvalid(false);
    setDraft((current) => ({
      ...current,
      days: current.days.map((day, position) => position === index ? { ...day, ...change } : day),
    }));
  }

  function save() {
    if (!isScreenSchedule(draft)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onChange(draft);
  }

  return (
    <fieldset className="grid gap-2 rounded-lg border border-[#ecdfd9] p-3">
      <legend className="font-bold">{t(language, "screenSchedule")}</legend>
      <label className="flex min-h-11 items-center gap-2 font-semibold">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
        {t(language, "screenScheduleEnabled")}
      </label>
      <p className="text-xs leading-5 text-[#64767f]">{t(language, "screenScheduleHelp")}</p>
      {draft.enabled && <>
        <p className="font-semibold">{t(language, "screenScheduleTimes")}</p>
        {draft.days.map((values, index) => {
          const day = days[index];
          if (!day) return null;
          return (
            <div key={day} className="grid grid-cols-[1fr_auto_auto] items-center gap-1">
              <label className="flex min-h-11 items-center gap-1">
                <input type="checkbox" className="h-5 w-5 shrink-0" checked={values.enabled} onChange={(event) => updateDay(index, { enabled: event.target.checked })} />
                {t(language, day)}
              </label>
              <input type="time" aria-label={`${t(language, day)} ${t(language, "screenStart")}`} className="h-11 min-w-0 rounded border border-[#dfd4cc] p-1" value={values.start} disabled={!values.enabled} onChange={(event) => updateDay(index, { start: event.target.value })} onClick={(event) => event.preventDefault()} onPointerDown={(event) => openKeyboardOnPointer(event, { label: `${t(language, day)} ${t(language, "screenStart")}`, value: values.start, mode: "time", onConfirm: (value) => updateDay(index, { start: value }) }, onOpenKeyboard)} />
              <input type="time" aria-label={`${t(language, day)} ${t(language, "screenEnd")}`} className="h-11 min-w-0 rounded border border-[#dfd4cc] p-1" value={values.end} disabled={!values.enabled} onChange={(event) => updateDay(index, { end: event.target.value })} onClick={(event) => event.preventDefault()} onPointerDown={(event) => openKeyboardOnPointer(event, { label: `${t(language, day)} ${t(language, "screenEnd")}`, value: values.end, mode: "time", onConfirm: (value) => updateDay(index, { end: value }) }, onOpenKeyboard)} />
            </div>
          );
        })}
        {status === "unavailable" && <p className="text-xs text-[#963d35]" role="alert">{t(language, "screenUnavailable")}</p>}
        {status === "error" && <p className="text-xs text-[#963d35]" role="alert">{t(language, "screenStatusFailed")}</p>}
      </>}
      {invalid && <p className="text-xs text-[#963d35]" role="alert">{t(language, "invalidScreenSchedule")}</p>}
      <Button type="button" variant="outline" className="min-h-11 w-full" onClick={save}>{t(language, "screenSave")}</Button>
    </fieldset>
  );
}
