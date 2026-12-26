import { Dialog } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { errorMessage, translate as t } from "../../shared/i18n.js";
import type { Language, LocalizedMessage } from "../../shared/i18n.js";
import * as api from "../lib/api.js";
import { Button } from "./ui/button.js";
import { Input } from "./ui/input.js";

interface Props {
  language: Language;
  configured: boolean;
  onCancel: () => void;
  onSuccess: (token: string) => void;
}

export function PinDialog({ language, configured, onCancel, onSuccess }: Props) {
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<LocalizedMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const value = confirming ? confirmation : pin;
  const setValue = confirming ? setConfirmation : setPin;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6,10}$/.test(value)) {
      setError({ key: "invalidPin" });
      return;
    }
    if (!configured && !confirming) {
      setError(null);
      setConfirming(true);
      return;
    }
    if (!configured && confirmation !== pin) {
      setConfirmation("");
      setError({ key: "pinMismatch" });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await api.authenticate(pin, !configured);
      if (active.current) onSuccess(token);
      else await api.endAdmin(token);
    } catch (failure) {
      if (active.current) setError(errorMessage(failure));
      else console.error("Pincodecontrole of afsluiten mislukt:", failure);
    } finally {
      if (active.current) setBusy(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[95dvh] w-[min(90vw,360px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-white p-4 text-[#213b49] shadow-lg">
          <Dialog.Title className="section-title">{t(language, configured ? "pinEnter" : "pinSetup")}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm">{t(language, configured ? "pinEnter" : "pinInstructions")}</Dialog.Description>
          <form onSubmit={submit} className="mt-3 grid gap-3">
            <label className="field-label">{t(language, confirming ? "pinConfirm" : "pinEnter")}
              <Input autoFocus type="password" inputMode="none" autoComplete="off" maxLength={10} value={value}
                onChange={(event) => setValue(event.target.value.replace(/\D/g, "").slice(0, 10))} />
            </label>
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((digit) =>
                <Button type="button" variant="outline" className="h-11" key={digit} onClick={() => setValue((previous) => (previous + digit).slice(0, 10))}>{digit}</Button>)}
              <Button type="button" variant="outline" className="h-11 col-span-2" onClick={() => setValue((previous) => previous.slice(0, -1))}>{t(language, "backspace")}</Button>
            </div>
            {error && <p role="alert" className="text-sm text-[#963d35]">{t(language, error.key, error.params)}</p>}
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>{t(language, "pinSubmit")}</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>{t(language, "pinCancel")}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
