import { AlertCircle, CalendarDays, Check, Globe, LockKeyhole, LogOut, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Appointment, Project, ScheduleInput } from "../shared/types.js";
import { errorMessage, translate as t } from "../shared/i18n.js";
import type { Language, LocalizedMessage } from "../shared/i18n.js";
import { ConnectionForm } from "./components/ConnectionForm.js";
import { ScheduleForm } from "./components/ScheduleForm.js";
import { AppointmentList } from "./components/AppointmentList.js";
import { ProjectSettings } from "./components/ProjectSettings.js";
import { Button } from "./components/ui/button.js";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "./components/ui/dropdown-menu.js";
import * as api from "./lib/api.js";

type Status = { state: "loading" } | { state: "disconnected" } | { state: "connected"; portal: string };

const languageStorageKey = "zermelo-rooster-language";
const inactivityTimeout = 25000;

function initialLanguage(): Language {
  try {
    return localStorage.getItem(languageStorageKey) === "en" ? "en" : "nl";
  } catch (error) {
    console.error("Language preference could not be read:", error);
    return "nl";
  }
}

export default function App() {
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [languageSaveFailed, setLanguageSaveFailed] = useState(false);
  const [status, setStatus] = useState<Status>({ state: "loading" });
  const [error, setError] = useState<LocalizedMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const scheduleRequest = useRef<AbortController | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectMessage, setProjectMessage] = useState<LocalizedMessage | null>(null);
  const [project, setProject] = useState("");
  const [selectedProject, setSelectedProject] = useState("");
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  const [scheduleFailed, setScheduleFailed] = useState(false);
  const [scheduleWeek, setScheduleWeek] = useState<string | null>(null);
  const [searchCollapsed, setSearchCollapsed] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = t(language, "appTitle");
  }, [language]);

  function changeLanguage(value: string) {
    const nextLanguage = value === "en" ? "en" : "nl";
    setLanguage(nextLanguage);
    try {
      localStorage.setItem(languageStorageKey, nextLanguage);
      setLanguageSaveFailed(false);
    } catch (failure) {
      console.error("Language preference could not be saved:", failure);
      setLanguageSaveFailed(true);
    }
  }

  useEffect(() => () => { scheduleRequest.current?.abort(); }, []);

  useEffect(() => {
    let active = true;
    api.getStatus().then((result) => {
      if (!active) return;
      if (result.connected && result.portal) setStatus({ state: "connected", portal: result.portal });
      else setStatus({ state: "disconnected" });
    }).catch((failure: unknown) => {
      if (active) {
        setError(errorMessage(failure));
        setStatus({ state: "disconnected" });
      }
    });
    return () => { active = false; };
  }, []);

  const portal = status.state === "connected" ? status.portal : null;
  useEffect(() => {
    if (!portal) return;
    let active = true;
    setProjects([]);
    setProjectMessage({ key: "projectsLoading" });
    api.getProjects().then((items) => {
      if (!active) return;
      setProjects(items);
      setProjectMessage({ key: items.length ? "projectsAvailable" : "projectsEmpty" });
    }).catch((failure: unknown) => {
      if (!active) return;
      const message = errorMessage(failure);
      if ((message.key === "zermeloHttp" || message.key === "zermeloHttpDetails") && message.params?.status === 403) {
        console.warn("Roosterprojecten zijn niet beschikbaar voor deze koppeling.");
        setProjectMessage(null);
      } else {
        setProjectMessage({ key: "projectsError", params: { error: message } });
      }
    });
    return () => { active = false; };
  }, [portal]);

  async function connect(portalName: string, code: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const connectedPortal = await api.connect(portalName, code);
      setStatus({ state: "connected", portal: connectedPortal });
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      await api.disconnect();
      setAppointments(null);
      setScheduleFailed(false);
      setProject("");
      setSelectedProject("");
      setScheduleWeek(null);
      setSearchCollapsed(false);
      setStatus({ state: "disconnected" });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const invalidateSchedule = useCallback(() => {
    if (scheduleRequest.current) {
      scheduleRequest.current.abort();
      scheduleRequest.current = null;
      setLoadingSchedule(false);
    }
    setAppointments(null);
    setScheduleFailed(false);
    setScheduleWeek(null);
    setError(null);
  }, []);

  const nextStudent = useCallback(() => {
    invalidateSchedule();
    setSearchCollapsed(false);
    setResetVersion((version) => version + 1);
  }, [invalidateSchedule]);

  useEffect(() => {
    if (appointments === null && !scheduleFailed) return;
    let timer: number;
    function resetTimer() {
      window.clearTimeout(timer);
      timer = window.setTimeout(nextStudent, inactivityTimeout);
    }
    const events = ["pointerdown", "keydown", "wheel", "touchmove", "scroll"] as const;
    for (const event of events) window.addEventListener(event, resetTimer, { capture: true, passive: true });
    resetTimer();
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, resetTimer, true);
    };
  }, [appointments, scheduleFailed, nextStudent]);

  const loadSchedule = useCallback(async (input: ScheduleInput) => {
    if (input.project && !/^\d+$/.test(input.project)) {
      setError({ key: "invalidProjectId" });
      setScheduleFailed(true);
      return;
    }
    scheduleRequest.current?.abort();
    const request = new AbortController();
    scheduleRequest.current = request;
    setLoadingSchedule(true);
    setError(null);
    setAppointments(null);
    setScheduleFailed(false);
    try {
      const result = await api.getSchedule(input, request.signal);
      if (!request.signal.aborted) {
        setAppointments(result);
        setScheduleWeek(input.week);
        setSearchCollapsed(true);
      }
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(errorMessage(failure));
        setScheduleFailed(true);
      }
    } finally {
      if (scheduleRequest.current === request) {
        scheduleRequest.current = null;
        setLoadingSchedule(false);
      }
    }
  }, []);

  return (
    <div className="flex h-[100dvh] flex-col bg-[#fff9f5] text-[#213b49]">
      <header className="shrink-0 bg-[#ef7064] px-3 py-2 sm:px-5">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#fff3ee] px-3 py-2 shadow-[0_4px_16px_rgba(114,52,43,0.1)] sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#164d6b] text-white sm:h-11 sm:w-11"><CalendarDays size={20} /></span>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold leading-tight text-[#164d6b] sm:text-2xl">{t(language, "appTitle")}</h1>
                <p className="truncate text-[9px] uppercase leading-tight text-[#718087] sm:text-[10px]">{t(language, "appSubtitle")}</p>
              </div>
            </div>
            {(loadingSchedule || appointments !== null || scheduleFailed) && <Button type="button" aria-label={t(language, "nextStudent")} title={t(language, "nextStudent")} className="h-11 rounded-lg px-3 font-bold" onClick={nextStudent}><RotateCcw size={16} /><span className="hidden sm:inline">{t(language, "nextStudent")}</span></Button>}
          </div>
        </div>
      </header>
      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-y-auto px-3 pb-3 pt-3 sm:px-5">
        {languageSaveFailed && <div role="alert" className="mb-3 rounded-xl border border-[#f1c4ba] bg-[#fff0eb] p-3 text-sm text-[#963d35]">{t(language, "languageSaveFailed")}</div>}
        {error && <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-[#f1c4ba] bg-[#fff0eb] p-3 text-sm leading-5 text-[#963d35]"><AlertCircle className="mt-0.5 shrink-0" size={18} /><span>{t(language, error.key, error.params)}</span></div>}
        {status.state === "loading" ? <div className="card p-4 text-[#64767f]" role="status">{t(language, "checkingConnection")}</div> : status.state === "disconnected" ?
          <ConnectionForm language={language} busy={busy} onConnect={connect} /> :
          <>
            <ScheduleForm language={language} busy={busy || loadingSchedule} canAutoFetch={!busy} collapsed={searchCollapsed} resetVersion={resetVersion} project={project} onSubmit={loadSchedule} onInputChange={invalidateSchedule} />
            <AppointmentList language={language} appointments={appointments} loading={loadingSchedule} week={scheduleWeek} />
          </>}
      </main>
      <footer className="mx-auto flex w-full max-w-6xl shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 pb-2 text-xs sm:px-5">
        <p className="flex items-center gap-2 font-medium text-[#748187]"><LockKeyhole size={14} /> {t(language, "privacy")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <span role="status" className="inline-flex items-center gap-1 font-bold text-[#416673]">
            {status.state === "connected" ? <Check size={14} /> : <span className="h-2 w-2 rounded-full bg-[#ec8d6e]" />}
            {status.state === "connected" ? t(language, "connectedTo", { portal: status.portal }) : t(language, status.state === "loading" ? "checking" : "disconnected")}
          </span>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" aria-label={t(language, "language")} title={t(language, "language")} className="h-11 gap-1 px-1 text-xs font-bold text-[#6d5e59] hover:text-[#a54237]">
                <Globe className="size-3.5" aria-hidden="true" />{language.toUpperCase()}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top">
              <DropdownMenuRadioGroup value={language} onValueChange={changeLanguage}>
                <DropdownMenuRadioItem value="nl" className="min-h-11">{t(language, "dutch")}</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="en" className="min-h-11">{t(language, "english")}</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {status.state === "connected" && <ProjectSettings key={resetVersion} language={language} projects={projects} projectMessage={projectMessage ? t(language, projectMessage.key, projectMessage.params) : ""} project={project} selectedProject={selectedProject} onProjectChange={(value, selected) => { invalidateSchedule(); setProject(value); setSelectedProject(selected ? value : ""); }} />}
          {status.state === "connected" && <Button variant="ghost" className="h-11 px-1 text-xs font-bold text-[#6d5e59] hover:text-[#a54237]" onClick={disconnect} disabled={busy || loadingSchedule}><LogOut size={15} /> {t(language, "disconnect")}</Button>}
        </div>
      </footer>
    </div>
  );
}
