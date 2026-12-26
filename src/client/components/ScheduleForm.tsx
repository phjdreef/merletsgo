import { ChevronLeft, ChevronRight, Delete, Search } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { ScheduleInput } from "../../shared/types.js";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import { adjacentWeek, currentWeek } from "../lib/date.js";
import { WeekPicker } from "./WeekPicker.js";
import { Button } from "./ui/button.js";
import { Input } from "./ui/input.js";

interface Props {
  language: Language;
  busy: boolean;
  canAutoFetch: boolean;
  collapsed: boolean;
  resetVersion: number;
  project: string;
  onSubmit: (input: ScheduleInput) => void;
  onInputChange: () => void;
}

export function ScheduleForm({ language, busy, canAutoFetch, collapsed, resetVersion, project, onSubmit, onInputChange }: Props) {
  const [student, setStudent] = useState("");
  const [week, setWeek] = useState(currentWeek);
  const [lookupVersion, setLookupVersion] = useState(0);
  const [scanError, setScanError] = useState(false);
  const timer = useRef<number | null>(null);
  const studentInput = useRef<HTMLInputElement>(null);
  const wasBusy = useRef(false);
  const scan = useRef({ value: "", timer: null as number | null, ignoreEnterUntil: 0 });
  const previousResetVersion = useRef(resetVersion);
  const submittedWeek = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (previousResetVersion.current === resetVersion) return;
    previousResetVersion.current = resetVersion;
    setStudent("");
    setWeek(currentWeek());
    setScanError(false);
    submittedWeek.current = null;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (scan.current.timer !== null) window.clearTimeout(scan.current.timer);
    scan.current = { value: "", timer: null, ignoreEnterUntil: 0 };
  }, [resetVersion]);

  useLayoutEffect(() => {
    if (!collapsed) studentInput.current?.focus();
  }, [collapsed, resetVersion]);

  useEffect(() => {
    if (collapsed) return;
    const input = studentInput.current;
    let pendingFocus: number | null = null;
    function restoreFocus() {
      if (!document.hasFocus()) return;
      const active = document.activeElement;
      if (active === document.body || active === document.documentElement || active === null) {
        studentInput.current?.focus({ preventScroll: true });
      }
    }
    function handleBlur(event: FocusEvent) {
      if (event.relatedTarget) return;
      if (pendingFocus !== null) window.clearTimeout(pendingFocus);
      pendingFocus = window.setTimeout(restoreFocus, 0);
    }
    function handleVisibility() {
      if (document.visibilityState === "visible") restoreFocus();
    }
    input?.addEventListener("blur", handleBlur);
    window.addEventListener("focus", restoreFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      input?.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", restoreFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (pendingFocus !== null) window.clearTimeout(pendingFocus);
    };
  }, [collapsed, resetVersion]);

  const acceptStudent = useCallback((value: string) => {
    setScanError(false);
    onInputChange();
    setStudent(value);
    setLookupVersion((version) => version + 1);
  }, [onInputChange]);

  useEffect(() => {
    if (submittedWeek.current === week) {
      submittedWeek.current = null;
      return;
    }
    if (!canAutoFetch || !/^\d{10}$/.test(student) || !week || (project && !/^\d+$/.test(project))) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      onSubmit({ student, week, project });
    }, 300);
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
    };
  }, [canAutoFetch, student, week, project, onSubmit, lookupVersion]);

  useEffect(() => {
    if (wasBusy.current && !busy && !collapsed && document.activeElement === studentInput.current) {
      studentInput.current?.select();
    }
    wasBusy.current = busy;
  }, [busy, collapsed]);

  useEffect(() => {
    function finishScan() {
      if (scan.current.timer !== null) window.clearTimeout(scan.current.timer);
      scan.current.timer = null;
      const value = scan.current.value;
      scan.current.value = "";
      if (/^\d{10}$/.test(value)) acceptStudent(value);
      else if (value) setScanError(true);
    }

    function handleScan(event: KeyboardEvent) {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      const now = Date.now();
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('[role="dialog"]')) return;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [contenteditable='true']"))) {
        if (scan.current.timer !== null) window.clearTimeout(scan.current.timer);
        scan.current.timer = null;
        scan.current.value = "";
        return;
      }
      if ((event.key === "Enter" || event.key === "Tab") && scan.current.value) {
        event.preventDefault();
        event.stopPropagation();
        finishScan();
        return;
      }
      if (event.key === "Enter" && now <= scan.current.ignoreEnterUntil) {
        event.preventDefault();
        event.stopPropagation();
        scan.current.ignoreEnterUntil = 0;
        return;
      }
      if (!/^\d$/.test(event.key)) {
        if (scan.current.value) {
          if (scan.current.timer !== null) window.clearTimeout(scan.current.timer);
          scan.current.timer = null;
          scan.current.value = "";
          setScanError(true);
        }
        return;
      }
      event.preventDefault();
      scan.current.value += event.key;
      if (scan.current.timer !== null) window.clearTimeout(scan.current.timer);
      scan.current.timer = window.setTimeout(() => {
        finishScan();
        scan.current.ignoreEnterUntil = Date.now() + 1000;
      }, 250);
    }
    document.addEventListener("keydown", handleScan, true);
    return () => {
      document.removeEventListener("keydown", handleScan, true);
      if (scan.current.timer !== null) window.clearTimeout(scan.current.timer);
    };
  }, [acceptStudent]);

  function appendDigit(digit: string) {
    if (/^\d{10}$/.test(student)) return;
    acceptStudent((/^\d{0,9}$/.test(student) ? student : "") + digit);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    onSubmit({ student, week, project });
  }

  function navigateWeek(nextWeek: string) {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    submittedWeek.current = nextWeek;
    onInputChange();
    setWeek(nextWeek);
    onSubmit({ student, week: nextWeek, project });
  }

  const previousWeek = adjacentWeek(week, -1);
  const nextWeek = adjacentWeek(week, 1);

  return (
    <section className={`card shrink-0 ${collapsed ? "p-3" : "p-4 sm:p-5"}`} aria-labelledby="schedule-form-title">
      <div className={collapsed ? "flex flex-wrap items-center gap-x-3 gap-y-1" : "mb-3"}>
        <h2 id="schedule-form-title" className="section-title">{t(language, "scheduleTitle")}</h2>
        {collapsed && <>
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#526a76]">{student} · {week}</span>
          <div className="flex items-center gap-1">
            <Button type="button" variant="outline" className="h-11 rounded-lg px-2 text-[#11607f]" disabled={busy || previousWeek === null} onClick={() => previousWeek && navigateWeek(previousWeek)}><ChevronLeft size={16} />{t(language, "previousWeek")}</Button>
            <Button type="button" variant="outline" className="h-11 rounded-lg px-2 text-[#11607f]" disabled={busy || nextWeek === null} onClick={() => nextWeek && navigateWeek(nextWeek)}>{t(language, "nextWeek")}<ChevronRight size={16} /></Button>
          </div>
        </>}
      </div>
      {!collapsed && <form onSubmit={submit} className="mx-auto max-w-5xl">
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
          <div>
            <label className="field-label">{t(language, "studentCode")}<Input ref={studentInput} className="h-16 rounded-lg bg-white py-2 text-2xl font-bold caret-[#164d6b] placeholder:text-sm md:text-2xl focus:ring-2 focus:ring-[#2c8399]/40" value={student} onChange={(event) => { setScanError(false); onInputChange(); setStudent(event.target.value); }} onFocus={(event) => event.currentTarget.select()} placeholder={t(language, "studentPlaceholder")} autoComplete="off" required /></label>
            <p className="mt-2 text-sm text-[#526a76]">{t(language, "touchInstructions")}</p>
            <div className="mt-5 grid gap-3">
              <WeekPicker language={language} week={week} onChange={(value) => { onInputChange(); setWeek(value); }} />
              <Button type="submit" className="h-11 w-fit rounded-lg px-5 font-bold" disabled={busy}><Search size={17} />{t(language, busy ? "fetching" : "manualFetch")}</Button>
            </div>
          </div>
          <div role="group" aria-label={t(language, "enterStudentNumber")} className="grid grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => <Button key={digit} type="button" variant="secondary" className="h-16 rounded-lg text-2xl font-bold sm:h-21 sm:text-4xl" onClick={() => appendDigit(digit)}>{digit}</Button>)}
            <Button type="button" variant="secondary" className="h-16 rounded-lg bg-[#fff0eb] font-bold text-[#963d35] hover:bg-[#f9e1da] sm:h-21" onClick={() => { acceptStudent(""); studentInput.current?.focus(); }}>{t(language, "clearNumber")}</Button>
            <Button type="button" variant="secondary" className="h-16 rounded-lg text-2xl font-bold sm:h-21 sm:text-4xl" onClick={() => appendDigit("0")}>0</Button>
            <Button type="button" variant="secondary" className="h-16 rounded-lg sm:h-21" aria-label={t(language, "backspace")} onClick={() => acceptStudent(student.slice(0, -1))}><Delete size={22} /></Button>
          </div>
        </div>
      </form>}
      {scanError && <p role="alert" className="mt-2 text-sm font-bold text-[#963d35]">{t(language, "invalidScan")}</p>}
    </section>
  );
}
