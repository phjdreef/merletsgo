import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../../shared/i18n.js";
import type { Language, LocalizedMessage } from "../../shared/i18n.js";
import type { Settings } from "../../shared/types.js";
import * as api from "./api.js";

export function useSettings(initialLanguage: Language) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<LocalizedMessage | null>(null);
  const [saveError, setSaveError] = useState<LocalizedMessage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = useRef<Settings | null>(null);
  const pending = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(false);

  const save = useCallback((next: Settings) => {
    pending.current = pending.current.then(async () => {
      try {
        await api.saveSettings(next);
        if (mounted.current) setSaveError(null);
      } catch (failure) {
        console.error("Instellingen opslaan mislukt:", failure);
        if (mounted.current) setSaveError(errorMessage(failure));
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
      if (!stored) save(next);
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
    save(next);
  }, [save]);

  return {
    settings, loadError, saveError, updateSettings,
    retry: () => setAttempt((value) => value + 1),
    retrySave: () => { if (current.current) save(current.current); },
  };
}
