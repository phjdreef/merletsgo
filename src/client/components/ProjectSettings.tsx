import { ChevronDown, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import type { Project, Settings } from "../../shared/types.js";
import { Input } from "./ui/input.js";
import { Button } from "./ui/button.js";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "./ui/dropdown-menu.js";

interface Props {
  language: Language;
  projects: Project[];
  projectMessage: string;
  settings: Settings | null;
  connected: boolean;
  onProjectChange: (value: string, selected: boolean) => void;
  onInactivityChange: (value: number) => void;
}

export function ProjectSettings({ language, projects, projectMessage, settings, connected, onProjectChange, onInactivityChange }: Props) {
  const [seconds, setSeconds] = useState(String(settings?.inactivitySeconds ?? 10));
  const [invalidSeconds, setInvalidSeconds] = useState(false);
  useEffect(() => { if (settings) setSeconds(String(settings.inactivitySeconds)); }, [settings?.inactivitySeconds]);
  function saveSeconds() {
    const value = Number(seconds);
    if (!seconds.trim() || !Number.isInteger(value) || value < 5 || value > 300) {
      setInvalidSeconds(true);
      return;
    }
    setInvalidSeconds(false);
    if (value !== settings?.inactivitySeconds) onInactivityChange(value);
  }
  const projectLabel = (item: Project) => `${item.school || t(language, "school")} · ${item.year || t(language, "unknownYear")} · ${item.id}`;
  const selected = projects.find((item) => String(item.id) === settings?.selectedProject);
  return (
    <details className="relative">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-bold text-[#6d5e59] hover:text-[#a54237]"><Settings2 size={14} /> {t(language, "settings")}</summary>
      <section className="fixed bottom-16 right-3 z-30 max-h-[70dvh] w-[min(90vw,360px)] overflow-y-auto rounded-xl border border-[#f0dfd7] bg-white p-4 text-sm text-[#213b49] shadow-lg sm:absolute sm:bottom-full sm:right-0 sm:mb-1" aria-labelledby="project-settings-title">
        <h2 id="project-settings-title" className="section-title">{t(language, "appTitle")}</h2>
        <div className="mt-3 grid gap-3">
          <label className="field-label">{t(language, "inactivitySeconds")}
            <Input type="number" min={5} max={300} step={1} className="h-11 rounded-lg bg-white py-2 text-sm" value={seconds} disabled={!settings} aria-invalid={invalidSeconds} onChange={(event) => { setSeconds(event.target.value); setInvalidSeconds(false); }} onBlur={saveSeconds} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
          </label>
          {invalidSeconds && <p className="text-sm text-[#963d35]" role="alert">{t(language, "invalidInactivity")}</p>}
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
          <label className="field-label">{t(language, "projectId")}<Input className="h-11 rounded-lg bg-white py-2 text-sm" value={settings.project} onChange={(event) => onProjectChange(event.target.value, false)} inputMode="numeric" pattern="[0-9]*" maxLength={64} placeholder={t(language, "projectPlaceholder")} /></label>
          </>}
        </div>
        {projectMessage && <p className="mt-3 text-sm leading-5 text-[#758087]" role="status">{projectMessage}</p>}
        <p className="mt-3 text-xs text-[#758087]">{t(language, "version")}: {__APP_VERSION__}{__APP_BUILD__ !== __APP_VERSION__ && ` (${__APP_BUILD__.slice(0, 7)})`}</p>
      </section>
    </details>
  );
}
