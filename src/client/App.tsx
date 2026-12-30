import { AlertCircle, CalendarDays, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Appointment, Project, ScheduleInput } from "../shared/types.js";
import { errorMessage, translate as t } from "../shared/i18n.js";
import type { Language, LocalizedMessage } from "../shared/i18n.js";
import { ConnectionForm } from "./components/ConnectionForm.js";
import { ScheduleForm } from "./components/ScheduleForm.js";
import { AppointmentList } from "./components/AppointmentList.js";
import { AppFooter } from "./components/AppFooter.js";
import { PinDialog } from "./components/PinDialog.js";
import { ScreenSaver } from "./components/ScreenSaver.js";
import { OnScreenKeyboard } from "./components/OnScreenKeyboard.js";
import type { KeyboardRequest } from "./components/OnScreenKeyboard.js";
import type { AppStatus } from "./components/AppFooter.js";
import { Button } from "./components/ui/button.js";
import { useSettings } from "./lib/useSettings.js";
import { useAppUpdates } from "./lib/useAppUpdates.js";
import { useScreenSaver } from "./lib/useScreenSaver.js";
import * as api from "./lib/api.js";
import { prepareVoices } from "./lib/speech.js";

const languageStorageKey = "merletsgo-language";
const reloadApp = () => window.location.reload();

function initialLanguage(): Language {
  try {
    return localStorage.getItem(languageStorageKey) === "en" ? "en" : "nl";
  } catch (error) {
    console.error("Language preference could not be read:", error);
    return "nl";
  }
}

export default function App() {
  const [initial] = useState<Language>(initialLanguage);
  const { settings, loadError, saveError, saveErrorNeedsAdmin, updateSettings, endAdmin, retry, retrySave } = useSettings(initial);
  const language = settings?.language ?? initial;
  const project = settings?.project ?? "";
  const selectedProject = settings?.selectedProject ?? "";
  const inactivityTimeout = (settings?.inactivitySeconds ?? 10) * 1000;
  const [languageSaveFailed, setLanguageSaveFailed] = useState(false);
  const [status, setStatus] = useState<AppStatus>({ state: "loading" });
  const [error, setError] = useState<LocalizedMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const scheduleRequest = useRef<AbortController | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectMessage, setProjectMessage] = useState<LocalizedMessage | null>(null);
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  const [scheduleFailed, setScheduleFailed] = useState(false);
  const [scheduleWeek, setScheduleWeek] = useState<string | null>(null);
  const [searchCollapsed, setSearchCollapsed] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);
  const [adminAction, setAdminAction] = useState<"settings" | "connect" | "disconnect" | "kiosk" | null>(null);
  const [pinPrompt, setPinPrompt] = useState<{ action: "settings" | "connect" | "disconnect" | "kiosk"; configured: boolean; retrySave: boolean } | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);
  const [keyboard, setKeyboard] = useState<KeyboardRequest | null>(null);
  useAppUpdates(settings?.inactivitySeconds ?? 10, reloadApp, !adminAction && !pinPrompt && !checkingPin);

  const closeAdmin = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest("footer details")) active.blur();
    setAdminAction(null);
    setPinPrompt(null);
    setKeyboard(null);
    endAdmin();
  }, [endAdmin]);

  async function requestAdmin(action: "settings" | "connect" | "disconnect" | "kiosk", retryFailedSave = false) {
    if (checkingPin) return;
    closeAdmin();
    setCheckingPin(true);
    setError(null);
    try {
      setPinPrompt({ action, configured: await api.adminStatus(), retrySave: retryFailedSave });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setCheckingPin(false);
    }
  }

  useEffect(() => {
    if (!adminAction && !pinPrompt) return;
    let timer: number;
    function resetTimer() {
      window.clearTimeout(timer);
      timer = window.setTimeout(closeAdmin, 60_000);
    }
    const events = ["pointerdown", "keydown", "touchmove"] as const;
    for (const event of events) window.addEventListener(event, resetTimer, { capture: true, passive: true });
    resetTimer();
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, resetTimer, true);
    };
  }, [adminAction, pinPrompt, closeAdmin]);

  function adminAuthenticated(token: string) {
    if (!pinPrompt) return;
    const action = pinPrompt.action;
    api.setAdminToken(token);
    setPinPrompt(null);
    setAdminAction(action);
    if (pinPrompt.retrySave) retrySave();
    if (action === "disconnect") void disconnect().finally(closeAdmin);
    if (action === "kiosk") {
      void api.exitKiosk().catch((failure: unknown) => setError(errorMessage(failure))).finally(closeAdmin);
    }
  }

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = t(language, "appTitle");
  }, [language]);

  useEffect(() => {
    if (!settings) return;
    let active = true;
    api.getVoiceCapacity().then((capacity) => {
      if (active) void prepareVoices(language, capacity);
    }).catch((failure: unknown) => {
      console.error("Beschikbaar geheugen voor spraak bepalen mislukt:", failure);
      if (active) void prepareVoices(language, 1);
    });
    return () => { active = false; };
  }, [language, !!settings]);

  function changeLanguage(value: string) {
    const nextLanguage = value === "en" ? "en" : "nl";
    updateSettings({ language: nextLanguage });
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
      closeAdmin();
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
      updateSettings({ project: "", selectedProject: "" });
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
  const screenSaver = useScreenSaver(
    settings?.screenSchedule,
    status.state !== "connected" || !!loadError || !!error || busy || loadingSchedule || checkingPin || !!adminAction || !!pinPrompt,
    nextStudent,
  );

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
  }, [appointments, scheduleFailed, nextStudent, inactivityTimeout]);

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
    <div className="flex h-dvh flex-col bg-[#fff9f5] text-[#213b49]">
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
        {loadError && <div role="alert" className="mb-3 rounded-xl border border-[#f1c4ba] bg-[#fff0eb] p-3 text-sm text-[#963d35]">{t(language, "settingsLoadFailed", { error: loadError })} <Button variant="outline" onClick={retry}>{t(language, "retry")}</Button></div>}
        {saveError && <div role="alert" className="mb-3 rounded-xl border border-[#f1c4ba] bg-[#fff0eb] p-3 text-sm text-[#963d35]">{t(language, "settingsSaveFailed", { error: saveError })} <Button variant="outline" onClick={() => saveErrorNeedsAdmin && !api.getAdminToken() ? void requestAdmin("settings", true) : retrySave()}>{t(language, "retry")}</Button></div>}
        {error && <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-[#f1c4ba] bg-[#fff0eb] p-3 text-sm leading-5 text-[#963d35]"><AlertCircle className="mt-0.5 shrink-0" size={18} /><span>{t(language, error.key, error.params)}</span></div>}
        {!settings || status.state === "loading" ? <div className="card p-4 text-[#64767f]" role="status">{t(language, "checkingConnection")}</div> : status.state === "disconnected" ?
          adminAction === "connect" ? <ConnectionForm language={language} busy={busy} onConnect={connect} onOpenKeyboard={setKeyboard} /> :
          <div className="card mx-auto max-w-2xl p-4 sm:p-5"><Button type="button" disabled={checkingPin} onClick={() => void requestAdmin("connect")}>{t(language, "openConnect")}</Button></div> :
          <>
            <ScheduleForm language={language} busy={busy || loadingSchedule} canAutoFetch={!busy} collapsed={searchCollapsed} resetVersion={resetVersion} project={project} onSubmit={loadSchedule} onInputChange={invalidateSchedule} />
            {(loadingSchedule || appointments !== null) && <AppointmentList language={language} appointments={appointments} loading={loadingSchedule} week={scheduleWeek} reminderMinutes={settings.reminderMinutes} />}
          </>}
      </main>
      <AppFooter language={language} status={status} settings={settings} projects={projects} projectMessage={projectMessage ? t(language, projectMessage.key, projectMessage.params) : ""} busy={busy || loadingSchedule || checkingPin} resetVersion={resetVersion} onLanguageChange={changeLanguage} onProjectChange={(value, selected) => { invalidateSchedule(); updateSettings({ project: value, selectedProject: selected ? value : "" }); }} onInactivityChange={(value) => updateSettings({ inactivitySeconds: value })} onReminderChange={(value) => updateSettings({ reminderMinutes: value })} onScreenScheduleChange={(value) => updateSettings({ screenSchedule: value })} onOpenKeyboard={setKeyboard} onDisconnect={() => void requestAdmin("disconnect")} settingsOpen={adminAction === "settings"} onSettingsToggle={() => adminAction === "settings" ? closeAdmin() : void requestAdmin("settings")} onExitKiosk={() => void requestAdmin("kiosk")} />
      {pinPrompt && <PinDialog key={`${pinPrompt.action}-${String(pinPrompt.configured)}`} language={language} configured={pinPrompt.configured} onCancel={closeAdmin} onSuccess={adminAuthenticated} />}
      {keyboard && <OnScreenKeyboard language={language} request={keyboard} onClose={() => setKeyboard(null)} />}
      {screenSaver && <ScreenSaver language={language} />}
    </div>
  );
}
