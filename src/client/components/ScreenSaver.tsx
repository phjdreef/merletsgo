import { CalendarDays, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";

export function ScreenSaver({ language }: { language: Language }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const clock = useMemo(() => new Intl.DateTimeFormat(language === "nl" ? "nl-NL" : "en-GB", {
    timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit",
  }), [language]);
  const time = clock.format(now);

  return (
    <div role="region" aria-label={t(language, "screenSchedule")} className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#164d6b] px-4 text-center text-white">
      <div aria-hidden="true" className="absolute left-[12%] top-[18%] h-16 w-16 rounded-full bg-[#ef7064] motion-safe:animate-bounce" />
      <div aria-hidden="true" className="absolute bottom-[18%] right-[14%] h-20 w-20 rounded-full bg-[#f7be69] motion-safe:animate-pulse" />
      <Sparkles aria-hidden="true" className="absolute right-[20%] top-[15%] h-12 w-12 text-[#f7be69] motion-safe:animate-pulse" />
      <div className="screensaver-drift relative flex max-w-[75vw] flex-col items-center gap-3">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-[#fff3ee] text-[#ef7064] shadow-xl motion-safe:animate-bounce"><CalendarDays size={44} className="motion-safe:animate-[spin_12s_linear_infinite]" /></div>
        <h2 className="text-3xl font-bold sm:text-5xl">{t(language, "appTitle")}</h2>
        <p className="text-6xl font-bold tabular-nums sm:text-8xl">{time}</p>
        <p className="rounded-full bg-white/15 px-5 py-2 text-lg font-semibold">{t(language, "screenTouch")}</p>
      </div>
    </div>
  );
}
