import { addDays, format } from "date-fns";
import { enGB, nl } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import { weekForDate, weekStart } from "../lib/date.js";
import { Button } from "./ui/button.js";
import { Calendar } from "./ui/calendar.js";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover.js";

interface Props {
  language: Language;
  week: string;
  onChange: (week: string) => void;
}

export function WeekPicker({ language, week, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const start = weekStart(week);
  const end = addDays(start, 6);
  const locale = language === "nl" ? nl : enGB;
  const dateLabel = `${format(start, "d MMM", { locale })} – ${format(end, "d MMM", { locale })}`;

  return (
    <div className="field-label">
      <span>{t(language, "week")}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" aria-label={t(language, "week")} className="h-11 w-full min-w-0 justify-start rounded-lg border-input bg-white px-3 text-left font-medium text-[#213b49]">
            <CalendarDays className="text-[#2c8399]" />
            <span className="truncate">{t(language, "week")} {week.slice(-2)} · {dateLabel}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto max-w-[calc(100vw-1rem)] p-0">
          <p className="px-3 pt-3 text-xs text-[#64767f]">{t(language, "selectWeek")}</p>
          <Calendar
            mode="range"
            selected={{ from: start, to: end }}
            defaultMonth={start}
            locale={locale}
            ISOWeek
            labels={{
              labelNav: () => t(language, "calendarNavigation"),
              labelPrevious: () => t(language, "previousMonth"),
              labelNext: () => t(language, "nextMonth"),
              labelDayButton: (date, modifiers) => [
                modifiers.today ? t(language, "today") : null,
                format(date, "PPPP", { locale }),
                modifiers.selected ? t(language, "selected") : null,
              ].filter(Boolean).join(", "),
            }}
            className="[--cell-size:--spacing(10)]"
            disabled={{ before: new Date(1970, 0, 1) }}
            onDayClick={(date) => {
              const nextWeek = weekForDate(date);
              if (nextWeek !== week) onChange(nextWeek);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
