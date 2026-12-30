import { Check, Globe, LockKeyhole, LogOut } from "lucide-react";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import type { Project, ScreenSchedule, Settings } from "../../shared/types.js";
import { ProjectSettings } from "./ProjectSettings.js";
import type { KeyboardRequest } from "./OnScreenKeyboard.js";
import { Button } from "./ui/button.js";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "./ui/dropdown-menu.js";

export type AppStatus = { state: "loading" } | { state: "disconnected" } | { state: "connected"; portal: string };

interface Props {
  language: Language;
  status: AppStatus;
  settings: Settings | null;
  projects: Project[];
  projectMessage: string;
  busy: boolean;
  resetVersion: number;
  onLanguageChange: (value: string) => void;
  onProjectChange: (value: string, selected: boolean) => void;
  onInactivityChange: (value: number) => void;
  onReminderChange: (value: number) => void;
  onScreenScheduleChange: (value: ScreenSchedule) => void;
  onOpenKeyboard: (request: KeyboardRequest) => void;
  onDisconnect: () => void;
  settingsOpen: boolean;
  onSettingsToggle: () => void;
  onExitKiosk: () => void;
}

export function AppFooter({ language, status, settings, projects, projectMessage, busy, resetVersion, onLanguageChange, onProjectChange, onInactivityChange, onReminderChange, onScreenScheduleChange, onOpenKeyboard, onDisconnect, settingsOpen, onSettingsToggle, onExitKiosk }: Props) {
  return (
    <footer className="mx-auto flex w-full max-w-6xl shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 pb-2 text-xs sm:px-5">
      <p className="flex items-center gap-2 font-medium text-[#748187]"><LockKeyhole size={14} /> {t(language, "privacy")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <span role="status" className="inline-flex items-center gap-1 font-bold text-[#416673]">
          {status.state === "connected" ? <Check size={14} /> : <span className="h-2 w-2 rounded-full bg-[#ec8d6e]" />}
          {status.state === "connected" ? t(language, "connectedTo", { portal: status.portal }) : t(language, status.state === "loading" ? "checking" : "disconnected")}
        </span>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" aria-label={t(language, "language")} title={t(language, "language")} disabled={!settings} className="h-11 gap-1 px-1 text-xs font-bold text-[#6d5e59] hover:text-[#a54237]">
              <Globe className="size-3.5" aria-hidden="true" />{language.toUpperCase()}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top">
            <DropdownMenuRadioGroup value={language} onValueChange={onLanguageChange}>
              <DropdownMenuRadioItem value="nl" className="min-h-11">{t(language, "dutch")}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="en" className="min-h-11">{t(language, "english")}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <ProjectSettings key={settings ? `loaded-${resetVersion}` : "loading"} language={language} projects={projects} projectMessage={projectMessage} settings={settings} connected={status.state === "connected"} onProjectChange={onProjectChange} onInactivityChange={onInactivityChange} onReminderChange={onReminderChange} onScreenScheduleChange={onScreenScheduleChange} onOpenKeyboard={onOpenKeyboard} open={settingsOpen} onToggle={onSettingsToggle} onExitKiosk={onExitKiosk} />
        {status.state === "connected" && <Button variant="ghost" className="h-11 px-1 text-xs font-bold text-[#6d5e59] hover:text-[#a54237]" onClick={onDisconnect} disabled={busy}><LogOut size={15} /> {t(language, "disconnect")}</Button>}
      </div>
    </footer>
  );
}
