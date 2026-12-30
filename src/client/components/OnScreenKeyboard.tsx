import { Dialog } from "radix-ui";
import { useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, PointerEvent } from "react";
import { translate as t } from "../../shared/i18n.js";
import type { Language } from "../../shared/i18n.js";
import { Button } from "./ui/button.js";
import { Input } from "./ui/input.js";

export interface KeyboardRequest {
  label: string;
  value: string;
  mode: "number" | "time" | "text";
  secret?: boolean;
  maxLength?: number;
  onConfirm: (value: string) => void;
}

export function openKeyboardOnPointer(event: PointerEvent<HTMLInputElement>, request: KeyboardRequest, open: (request: KeyboardRequest) => void): void {
  if (event.button !== 0) return;
  event.preventDefault();
  open(request);
}

interface Props {
  language: Language;
  request: KeyboardRequest;
  onClose: () => void;
}

export function OnScreenKeyboard({ language, request, onClose }: Props) {
  const [value, setValue] = useState(() => request.mode === "time" ? request.value.replace(":", "") : request.value);
  const [uppercase, setUppercase] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const selection = useRef<number | null>(null);
  const maxLength = request.mode === "time" ? 4 : request.maxLength ?? 128;

  useLayoutEffect(() => {
    if (selection.current === null) return;
    const position = selection.current;
    selection.current = null;
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(position, position);
  }, [value]);

  function setFromKey(next: string, position: number) {
    setInvalid(false);
    if (next === value) {
      inputRef.current?.setSelectionRange(position, position);
      return;
    }
    selection.current = position;
    setValue(next);
  }

  function insert(text: string) {
    const input = inputRef.current;
    const start = input?.selectionStart ?? value.length;
    const end = input?.selectionEnd ?? start;
    const available = Math.max(0, maxLength - (value.length - (end - start)));
    const inserted = text.slice(0, available);
    setFromKey(value.slice(0, start) + inserted + value.slice(end), start + inserted.length);
  }

  function backspace() {
    const input = inputRef.current;
    const start = input?.selectionStart ?? value.length;
    const end = input?.selectionEnd ?? start;
    const from = start === end ? Math.max(0, start - 1) : start;
    setFromKey(value.slice(0, from) + value.slice(end), from);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (request.mode === "time") {
      if (!/^\d{4}$/.test(value) || Number(value.slice(0, 2)) > 23 || Number(value.slice(2)) > 59) {
        setInvalid(true);
        return;
      }
      request.onConfirm(`${value.slice(0, 2)}:${value.slice(2)}`);
    } else {
      request.onConfirm(value);
    }
    onClose();
  }

  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
  const letters = "qwertyuiopasdfghjklzxcvbnm".split("");
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[95dvh] w-[min(96vw,700px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-white p-3 text-[#213b49] shadow-lg"
          onOpenAutoFocus={(event) => { event.preventDefault(); inputRef.current?.focus(); inputRef.current?.select(); }}>
          <Dialog.Title className="section-title">{t(language, "keyboardTitle", { field: request.label })}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm">{t(language, request.mode === "time" ? "keyboardTimeHint" : "keyboardHint")}</Dialog.Description>
          <form onSubmit={submit} className="mt-2 grid gap-2">
            <Input ref={inputRef} aria-label={t(language, "keyboardValue")} type={request.secret ? "password" : "text"} inputMode="none" autoComplete="off" maxLength={maxLength} value={value}
              onChange={(event) => {
                const next = request.mode === "text" ? event.target.value : event.target.value.replace(/\D/g, "");
                setInvalid(false);
                setValue(next.slice(0, maxLength));
              }} />
            <div className={`grid gap-1 ${request.mode === "text" ? "grid-cols-10" : "mx-auto w-full max-w-72 grid-cols-3"}`}>
              {digits.map((digit) => <Button key={digit} type="button" variant="outline" className="h-11 min-w-0 px-0 text-lg" onPointerDown={(event) => event.preventDefault()} onClick={() => insert(digit)}>{digit}</Button>)}
              {request.mode === "text" && letters.map((letter) => {
                const key = uppercase ? letter.toUpperCase() : letter;
                return <Button key={letter} type="button" variant="outline" className="h-11 min-w-0 px-0 text-lg" onPointerDown={(event) => event.preventDefault()} onClick={() => insert(key)}>{key}</Button>;
              })}
              {request.mode === "text" && <Button type="button" variant="outline" className="h-11 min-w-0 px-0 text-lg" onPointerDown={(event) => event.preventDefault()} onClick={() => insert("-")}>-</Button>}
            </div>
            <div className="flex flex-wrap gap-2">
              {request.mode === "text" && <Button type="button" variant="outline" className="h-11" aria-pressed={uppercase} onPointerDown={(event) => event.preventDefault()} onClick={() => setUppercase((current) => !current)}>{t(language, "keyboardShift")}</Button>}
              <Button type="button" variant="outline" className="h-11" onPointerDown={(event) => event.preventDefault()} onClick={backspace}>{t(language, "keyboardBackspace")}</Button>
              <Button type="button" variant="outline" className="h-11" onPointerDown={(event) => event.preventDefault()} onClick={() => setFromKey("", 0)}>{t(language, "clearNumber")}</Button>
            </div>
            {invalid && <p role="alert" className="text-sm text-[#963d35]">{t(language, "keyboardInvalidTime")}</p>}
            <div className="flex gap-2">
              <Button type="submit" className="h-11">{t(language, "keyboardConfirm")}</Button>
              <Button type="button" variant="outline" className="h-11" onClick={onClose}>{t(language, "pinCancel")}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
