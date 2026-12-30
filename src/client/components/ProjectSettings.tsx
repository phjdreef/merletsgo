import { ChevronDown, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import type { Project, ScreenSchedule, Settings } from "../../shared/types.js";
import { ScreenSettings } from "./ScreenSettings.js";
import { openKeyboardOnPointer } from "./OnScreenKeyboard.js";
import type { KeyboardRequest } from "./OnScreenKeyboard.js";
import { Input } from "./ui/input.js";
import { Button } from "./ui/button.js";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "./ui/dropdown-menu.js";
import { previewVoice } from "../lib/speech.js";

interface Props {
  language: Language;
  projects: Project[];
  projectMessage: string;
  settings: Settings | null;
  connected: boolean;
  onProjectChange: (value: string, selected: boolean) => void;
  onInactivityChange: (value: number) => void;
  onReminderChange: (value: number) => void;
  onScreenScheduleChange: (value: ScreenSchedule) => void;
  onOpenKeyboard: (request: KeyboardRequest) => void;
  open: boolean;
  onToggle: () => void;
  onExitKiosk: () => void;
}

export function ProjectSettings({ language, projects, projectMessage, settings, connected, onProjectChange, onInactivityChange, onReminderChange, onScreenScheduleChange, onOpenKeyboard, open, onToggle, onExitKiosk }: Props) {
  const [seconds, setSeconds] = useState(String(settings?.inactivitySeconds ?? 10));
  const [invalidSeconds, setInvalidSeconds] = useState(false);
  const [minutes, setMinutes] = useState(String(settings?.reminderMinutes ?? 5));
  const [invalidMinutes, setInvalidMinutes] = useState(false);
  const [previewState, setPreviewState] = useState<"idle" | "loading" | "error">("idle");
  useEffect(() => { if (settings) setSeconds(String(settings.inactivitySeconds)); }, [settings?.inactivitySeconds]);
  useEffect(() => { if (settings) setMinutes(String(settings.reminderMinutes)); }, [settings?.reminderMinutes]);
  function saveSeconds(input = seconds) {
    const value = Number(input);
    if (!input.trim() || !Number.isInteger(value) || value < 5 || value > 300) {
      setInvalidSeconds(true);
      return;
    }
    setInvalidSeconds(false);
    if (value !== settings?.inactivitySeconds) onInactivityChange(value);
  }
  function saveMinutes(input = minutes) {
    const value = Number(input);
    if (!input.trim() || !Number.isInteger(value) || value < 1 || value > 60) {
      setInvalidMinutes(true);
      return;
    }
    setInvalidMinutes(false);
    if (value !== settings?.reminderMinutes) onReminderChange(value);
  }
  const projectLabel = (item: Project) => `${item.school || t(language, "school")} · ${item.year || t(language, "unknownYear")} · ${item.id}`;
  const selected = projects.find((item) => String(item.id) === settings?.selectedProject);
  async function playPreview() {
    setPreviewState("loading");
    try {
      await previewVoice(t(language, "speechPreviewText"), language);
      setPreviewState("idle");
    } catch (error) {
      console.error("Stemvoorbeeld mislukt:", error);
      setPreviewState("error");
    }
  }
  return (
    <details className="relative" open={open}>
      <summary onClick={(event) => { event.preventDefault(); onToggle(); }} className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-bold text-[#6d5e59] hover:text-[#a54237]"><Settings2 size={14} /> {t(language, "settings")}</summary>
      <section className="fixed bottom-16 right-3 z-30 max-h-[70dvh] w-[min(90vw,360px)] overflow-y-auto rounded-xl border border-[#f0dfd7] bg-white p-4 text-sm text-[#213b49] shadow-lg sm:absolute sm:bottom-full sm:right-0 sm:mb-1" aria-labelledby="project-settings-title">
        <h2 id="project-settings-title" className="section-title">{t(language, "appTitle")}</h2>
        <div className="mt-3 grid gap-3">
          <label className="field-label">{t(language, "inactivitySeconds")}
            <Input type="number" min={5} max={300} step={1} className="h-11 rounded-lg bg-white py-2 text-sm" value={seconds} disabled={!settings} aria-invalid={invalidSeconds} onChange={(event) => { setSeconds(event.target.value); setInvalidSeconds(false); }} onBlur={() => saveSeconds()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onPointerDown={(event) => openKeyboardOnPointer(event, { label: t(language, "inactivitySeconds"), value: seconds, mode: "number", maxLength: 3, onConfirm: (value) => { setSeconds(value); saveSeconds(value); } }, onOpenKeyboard)} />
          </label>
          {invalidSeconds && <p className="text-sm text-[#963d35]" role="alert">{t(language, "invalidInactivity")}</p>}
          <label className="field-label">{t(language, "reminderMinutes")}
            <Input type="number" min={1} max={60} step={1} className="h-11 rounded-lg bg-white py-2 text-sm" value={minutes} disabled={!settings} aria-invalid={invalidMinutes} onChange={(event) => { setMinutes(event.target.value); setInvalidMinutes(false); }} onBlur={() => saveMinutes()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onPointerDown={(event) => openKeyboardOnPointer(event, { label: t(language, "reminderMinutes"), value: minutes, mode: "number", maxLength: 2, onConfirm: (value) => { setMinutes(value); saveMinutes(value); } }, onOpenKeyboard)} />
          </label>
          {invalidMinutes && <p className="text-sm text-[#963d35]" role="alert">{t(language, "invalidReminderMinutes")}</p>}
          {settings && <ScreenSettings language={language} schedule={settings.screenSchedule} open={open} onChange={onScreenScheduleChange} onOpenKeyboard={onOpenKeyboard} />}
          <div>
            <Button type="button" variant="outline" className="min-h-11 w-full" disabled={previewState === "loading"} onClick={() => void playPreview()}>{t(language, previewState === "loading" ? "speechPreviewLoading" : "speechPreview")}</Button>
            {previewState === "error" && <p className="mt-1 text-sm text-[#963d35]" role="alert">{t(language, "speechPreviewError")}</p>}
          </div>
          <Button type="button" variant="outline" className="min-h-11 w-full" onClick={onExitKiosk}>{t(language, "exitKiosk")}</Button>
          {connected && settings && <>
          <div className="field-label">{t(language, "project")}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" aria-label={t(language, "project")} className="h-11 w-full justify-between rounded-lg bg-white px-3 text-left font-medium">
                  <span className="truncate">{selected ? projectLabel(selected) : t(language, "noProject")}</span><ChevronDown aria-hidden="true" className="opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-w-[min(90vw,360px)]">
                <DropdownMenuRadioGroup value={settings.selectedProject} onValueChange={(value) => onProjectChange(value, true)}>
                  <DropdownMenuRadioItem value="" className="min-h-11">{t(language, "noProject")}</DropdownMenuRadioItem>
                  {projects.map((item) => <DropdownMenuRadioItem key={item.id} value={String(item.id)} className="min-h-11">{projectLabel(item)}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <label className="field-label">{t(language, "projectId")}<Input className="h-11 rounded-lg bg-white py-2 text-sm" value={settings.project} onChange={(event) => onProjectChange(event.target.value, false)} inputMode="numeric" pattern="[0-9]*" maxLength={64} placeholder={t(language, "projectPlaceholder")} onPointerDown={(event) => openKeyboardOnPointer(event, { label: t(language, "projectId"), value: settings.project, mode: "number", maxLength: 64, onConfirm: (value) => onProjectChange(value, false) }, onOpenKeyboard)} /></label>
          </>}
        </div>
        {projectMessage && <p className="mt-3 text-sm leading-5 text-[#758087]" role="status">{projectMessage}</p>}
        <p className="mt-3 text-xs text-[#758087]">{t(language, "version")}: {__APP_VERSION__}{__APP_BUILD__ !== __APP_VERSION__ && ` (${__APP_BUILD__.slice(0, 7)})`}</p>
      </section>
    </details>
  );
}
