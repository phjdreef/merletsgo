import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../../shared/i18n.js";
import type { Language, LocalizedMessage } from "../../shared/i18n.js";
import type { Settings } from "../../shared/types.js";
import * as api from "./api.js";

export function useSettings(initialLanguage: Language) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<LocalizedMessage | null>(null);
  const [saveError, setSaveError] = useState<LocalizedMessage | null>(null);
  const [saveErrorNeedsAdmin, setSaveErrorNeedsAdmin] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const current = useRef<Settings | null>(null);
  const pending = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(false);
  const failedSave = useRef<"settings" | "language" | null>(null);

  const save = useCallback((next: Settings, languageOnly = false) => {
    const token = api.getAdminToken();
    pending.current = pending.current.then(async () => {
      try {
        if (languageOnly) await api.saveLanguage(next.language);
        else await api.saveSettings(next, token);
        if (!languageOnly || failedSave.current !== "settings") {
          failedSave.current = null;
          if (mounted.current) setSaveError(null);
        }
      } catch (failure) {
        console.error("Instellingen opslaan mislukt:", failure);
        if (!languageOnly || failedSave.current !== "settings") {
          failedSave.current = languageOnly ? "language" : "settings";
          if (mounted.current) {
            setSaveError(errorMessage(failure));
            setSaveErrorNeedsAdmin(!languageOnly);
          }
        }
      }
    });
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    setLoadError(null);
    api.getSettings().then((stored) => {
      if (!active) return;
      const next = stored ?? { language: initialLanguage, inactivitySeconds: 10, reminderMinutes: 5, project: "", selectedProject: "" };
      current.current = next;
      setSettings(next);
    }).catch((failure: unknown) => {
      console.error("Instellingen laden mislukt:", failure);
      if (active) setLoadError(errorMessage(failure));
    });
    return () => { active = false; mounted.current = false; };
  }, [attempt, initialLanguage, save]);

  const updateSettings = useCallback((change: Partial<Settings>) => {
    if (!current.current) return;
    const next = { ...current.current, ...change };
    current.current = next;
    setSettings(next);
    save(next, Object.keys(change).length === 1 && change.language !== undefined);
  }, [save]);

  const endAdmin = useCallback(() => {
    const token = api.getAdminToken();
    api.setAdminToken(null);
    if (token) {
      pending.current = pending.current.then(() => api.endAdmin(token)).catch((failure: unknown) => {
        console.error("Beheersessie afsluiten mislukt:", failure);
      });
    }
  }, []);

  return {
    settings, loadError, saveError, saveErrorNeedsAdmin, updateSettings, endAdmin,
    retry: () => setAttempt((value) => value + 1),
    retrySave: () => { if (current.current) save(current.current, failedSave.current === "language"); },
  };
}
