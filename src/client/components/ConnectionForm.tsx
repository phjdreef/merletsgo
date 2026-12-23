import { ArrowRight, ExternalLink } from "lucide-react";
import type { FormEvent } from "react";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import { Button } from "./ui/button.js";
import { Input } from "./ui/input.js";

interface Props {
  language: Language;
  busy: boolean;
  onConnect: (portal: string, code: string) => Promise<boolean>;
}

export function ConnectionForm({ language, busy, onConnect }: Props) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const connected = await onConnect(String(data.get("portal") || ""), String(data.get("code") || ""));
    const code = form.elements.namedItem("code");
    if (connected && code instanceof HTMLInputElement) code.value = "";
  }

  return (
    <section className="card mx-auto max-w-2xl p-4 sm:p-5" aria-labelledby="connect-title">
      <h2 id="connect-title" className="section-title">{t(language, "connectTitle")}</h2>
      <p className="mt-2 max-w-xl text-sm leading-5 text-[#5b6971]">{t(language, "connectIntro")}</p>
      <a className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-[#11607f] underline underline-offset-4" href="https://merletcollege.zportal.nl/" target="_blank" rel="noreferrer">{t(language, "openPortal")} <ExternalLink size={14} /></a>
      <form className="mt-4 grid gap-3" onSubmit={submit}>
        <label className="field-label">{t(language, "portalName")} <span className="field-hint">{t(language, "withoutDomain")}</span>
          <Input className="h-11 rounded-lg bg-white py-2 text-sm" name="portal" placeholder={t(language, "portalPlaceholder")} autoComplete="off" required />
        </label>
        <label className="field-label">{t(language, "connectionCode")}
          <Input className="h-11 rounded-lg bg-white py-2 text-sm" name="code" type="password" autoComplete="off" required />
        </label>
        <p className="text-sm leading-5 text-[#6b777d]">{t(language, "tokenInfo")}</p>
        <Button className="h-11 justify-self-start rounded-lg px-5 font-bold" type="submit" disabled={busy}>{t(language, busy ? "connecting" : "connect")} <ArrowRight size={17} /></Button>
      </form>
    </section>
  );
}
