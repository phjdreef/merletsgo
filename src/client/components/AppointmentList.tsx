import { BookOpen, CalendarDays, MapPin, UsersRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Appointment } from "../../shared/types.js";
import { formatLocations } from "../../shared/appointment.js";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import { currentWeek, dateFormats } from "../lib/date.js";
import { useScheduleSpeech } from "../lib/useScheduleSpeech.js";

interface Props {
  language: Language;
  appointments: Appointment[] | null;
  loading: boolean;
  week: string | null;
  reminderMinutes: number;
}

export function AppointmentList({ language, appointments, loading, week, reminderMinutes }: Props) {
  useScheduleSpeech({ appointments, week, language, reminderMinutes });
  const { day: dayFormat, time: timeFormat } = useMemo(() => dateFormats(language), [language]);
  const listRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ pointerId: number; startY: number; scrollTop: number } | null>(null);
  const [, setClockTick] = useState(0);
  const sorted = useMemo(() => [...(appointments || [])].sort((a, b) => a.start - b.start), [appointments]);
  const now = Date.now() / 1000;
  const eligible = week === currentWeek() ? sorted.filter((appointment) => !appointment.cancelled) : [];
  const current = eligible.find((appointment) => appointment.start <= now && appointment.end > now);
  const next = eligible.find((appointment) => appointment.start > now);
  const target = current || next || eligible.at(-1);

  useEffect(() => {
    if (!appointments?.length) return;
    const timer = window.setInterval(() => setClockTick((tick) => tick + 1), 60000);
    return () => window.clearInterval(timer);
  }, [appointments]);

  useEffect(() => {
    const list = listRef.current;
    const targetElement = targetRef.current;
    if (!list) return;
    if (!targetElement) {
      list.scrollTop = 0;
      return;
    }
    list.scrollTop += targetElement.getBoundingClientRect().top - list.getBoundingClientRect().top - 44;
  }, [appointments, week]);

  const days = new Map<string, Appointment[]>();
  for (const appointment of sorted) {
    const day = dayFormat.format(new Date(appointment.start * 1000));
    const entries = days.get(day) || [];
    entries.push(appointment);
    days.set(day, entries);
  }

  return (
    <section className="mt-3 flex min-h-32 flex-1 flex-col" aria-labelledby="results-title" aria-live="polite">
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <h2 id="results-title" className="section-title">{t(language, "appointments")}</h2>
        <div className="flex items-center gap-2">
          {appointments && !loading && <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#6b7b82]">{t(language, appointments.length === 1 ? "appointmentCountOne" : "appointmentCountOther", { count: appointments.length })}</span>}
        </div>
      </div>
      {loading ? <EmptyState text={t(language, "loadingSchedule")} /> : !appointments ? <EmptyState text={t(language, "scheduleInstructions")} /> : appointments.length === 0 ? <EmptyState text={t(language, "noAppointments")} /> :
        <div
          ref={listRef}
          role="region"
          aria-label={t(language, "appointmentList")}
          tabIndex={0}
          className="min-h-0 flex-1 select-none overflow-y-auto rounded-xl"
          onPointerDown={(event) => {
            if (event.pointerType !== "mouse" || event.button !== 0) return;
            dragRef.current = { pointerId: event.pointerId, startY: event.clientY, scrollTop: event.currentTarget.scrollTop };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (drag?.pointerId !== event.pointerId) return;
            event.currentTarget.scrollTop = drag.scrollTop + drag.startY - event.clientY;
          }}
          onPointerUp={(event) => { if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null; }}
          onPointerCancel={(event) => { if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null; }}
          onLostPointerCapture={(event) => { if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null; }}
        >
          <div className="grid gap-2">{Array.from(days, ([day, entries]) => (
          <div key={day} className="rounded-xl border border-[#ecdfd9] bg-white shadow-[0_8px_24px_rgba(70,43,33,0.04)]">
            <h3 className="sticky top-0 z-10 rounded-t-xl border-b border-[#f1e9e5] bg-[#fffaf6] px-4 py-2 text-sm font-bold capitalize text-[#214d63]">{day}</h3>
            <div className="divide-y divide-[#f1ece9]">{entries.map((item, index) => (
              <article key={`${item.id ?? item.start}-${index}`} ref={item === target ? targetRef : undefined} className={`grid gap-1 px-4 py-2.5 sm:grid-cols-[115px_1fr_auto] sm:items-center sm:gap-3 ${item === current || (!current && item === next) ? "bg-[#eef7f9]" : ""}`}>
                <div className="text-sm font-bold tabular-nums text-[#e9675c]">{timeFormat.format(new Date(item.start * 1000))} – {timeFormat.format(new Date(item.end * 1000))}</div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className={`font-bold text-[#203e4d] ${item.cancelled ? "line-through opacity-60" : ""}`}>{item.subjects?.join(", ") || item.content || t(language, "appointment")}</h4>
                    {item === current && <span className="tag bg-[#cceaf0] text-[#164b69]">{t(language, "currentAppointment")}</span>}
                    {!current && item === next && <span className="tag bg-[#cceaf0] text-[#164b69]">{t(language, "nextAppointment")}</span>}
                    {item.cancelled && <span className="tag bg-[#ffedea] text-[#af4c42]">{t(language, "cancelled")}</span>}
                    {item.optional && <span className="tag bg-[#fff3ce] text-[#8a620a]">{t(language, "optionalAppointment")}</span>}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#738087]">
                    {!!item.teachers?.length && <span className="inline-flex items-center gap-1"><UsersRound size={14} />{item.teachers.join(", ")}</span>}
                    {!!item.groups?.length && <span className="inline-flex items-center gap-1"><BookOpen size={14} />{item.groups.join(", ")}</span>}
                  </div>
                  {item.changeDescription && <p className="mt-1 text-sm text-[#9b554f]">{item.changeDescription}</p>}
                  {item.content && !!item.subjects?.length && <p className="mt-1 text-sm text-[#738087]">{item.content}</p>}
                </div>
                <div className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-[#164d6b] px-2.5 py-1 text-sm font-bold text-white">
                  <MapPin size={14} aria-hidden="true" />
                  <span>{t(language, "classroom")}: {formatLocations(item.locations) || t(language, "classroomUnknown")}</span>
                </div>
              </article>
            ))}</div>
          </div>
          ))}</div>
        </div>}
    </section>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="flex min-h-20 items-center justify-center gap-3 rounded-2xl border border-dashed border-[#dfd4cc] bg-white/70 p-4 text-center text-sm text-[#78868c]"><CalendarDays size={20} />{text}</div>;
}
