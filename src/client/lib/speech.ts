import type { Language } from "../../shared/i18n.js";

const dutchVoices = ["nl_NL-alex-medium", "nl_NL-ronnie-medium", "nl_NL-pim-medium"] as const;
const englishVoice = "en_US-amy-medium";
type Voice = typeof dutchVoices[number] | typeof englishVoice;
const pending = new Map<Voice, Promise<void>>();
const ready = new Set<Voice>();
const cacheName = "merletsgo-piper-voices-v1";

function voiceUrls(voice: Voice): [string, string] {
  const [locale, name, quality] = voice.split("-");
  const base = `https://huggingface.co/rhasspy/piper-voices/resolve/main/${locale?.split("_")[0]}/${locale}/${name}/${quality}/${voice}.onnx`;
  return [`${base}.json`, base];
}

async function cacheVoice(voice: Voice): Promise<void> {
  const cache = await caches.open(cacheName);
  for (const url of voiceUrls(voice)) {
    const stored = await cache.match(url);
    if (stored && (await stored.blob()).size > 0) continue;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Stem downloaden mislukt (${response.status}): ${voice}`);
    const blob = await response.blob();
    if (!blob.size) throw new Error(`Leeg stembestand: ${voice}`);
    await cache.put(url, new Response(blob, { headers: response.headers }));
  }
  ready.add(voice);
}

function prepareVoice(voice: Voice): Promise<void> {
  let promise = pending.get(voice);
  if (!promise) {
    promise = cacheVoice(voice).catch((error: unknown) => {
      pending.delete(voice);
      throw error;
    });
    pending.set(voice, promise);
  }
  return promise;
}

export async function prepareVoices(language: Language): Promise<void> {
  const voices: readonly Voice[] = language === "nl" ? dutchVoices : [englishVoice];
  for (const voice of voices) {
    try {
      await prepareVoice(voice);
    } catch (error) {
      console.error("Stem voorbereiden mislukt:", error);
    }
  }
}

function chooseVoice(language: Language): Voice {
  return language === "nl" ? dutchVoices[Math.floor(Math.random() * dutchVoices.length)]! : englishVoice;
}

function speakWithSystemVoice(text: string, language: Language): void {
  if (typeof window.speechSynthesis?.speak !== "function" ||
      typeof window.SpeechSynthesisUtterance !== "function") {
    console.warn("Spraakmeldingen worden niet ondersteund door deze browser.");
    return;
  }
  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.lang = language === "nl" ? "nl-NL" : "en-US";
  utterance.onerror = (event) => console.error("Spraakmelding kon niet worden afgespeeld:", event.error);
  window.speechSynthesis.speak(utterance);
}

function workerRequest<T>(worker: Worker, type: string, data: unknown[], signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const cleanup = () => { window.clearTimeout(timeout); signal?.removeEventListener("abort", abort); };
    const abort = () => { cleanup(); reject(new DOMException("Afgebroken", "AbortError")); };
    const timeout = window.setTimeout(() => { cleanup(); reject(new Error(`Spraakverwerking duurde te lang: ${type}`)); }, 30000);
    worker.onmessage = (event: MessageEvent<T>) => { cleanup(); resolve(event.data); };
    worker.onerror = (event) => { cleanup(); reject(new Error(event.message)); };
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    worker.postMessage({ type, data });
  });
}

async function generate(text: string, voice: Voice, signal?: AbortSignal): Promise<Blob> {
  const cache = await caches.open(cacheName);
  const [configUrl, modelUrl] = voiceUrls(voice);
  const [config, model] = await Promise.all([cache.match(configUrl), cache.match(modelUrl)]);
  if (!config || !model) throw new Error(`Stem niet beschikbaar: ${voice}`);
  const modelUrlObject = URL.createObjectURL(await model.blob());
  const phonemizer = new Worker("/worker/PhonemizeWebWorker.js", { type: "module" });
  const onnx = new Worker("/worker/OnnxWebWorker.js", { type: "module" });
  const abort = () => { phonemizer.terminate(); onnx.terminate(); };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    if (signal?.aborted) throw new DOMException("Afgebroken", "AbortError");
    const voiceData: [unknown, string] = [await config.json(), modelUrlObject];
    phonemizer.postMessage({ type: "constructor", data: { basePath: "/piper/" } });
    onnx.postMessage({ type: "constructor", data: { basePath: "/onnx/", numThreads: 1 } });
    const phonemes = await workerRequest<unknown>(phonemizer, "phonemize", [text, voiceData], signal);
    const result = await workerRequest<{ file: Blob }>(onnx, "generate", [phonemes, voiceData], signal);
    return result.file;
  } finally {
    signal?.removeEventListener("abort", abort);
    phonemizer.terminate();
    onnx.terminate();
    URL.revokeObjectURL(modelUrlObject);
  }
}

function playAudio(blob: Blob, signal?: AbortSignal): Promise<void> {
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", abort);
      URL.revokeObjectURL(url);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => { audio.pause(); finish(); };
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    audio.addEventListener("ended", () => finish(), { once: true });
    audio.addEventListener("error", () => finish(new Error("De lokale spraak kon niet worden afgespeeld.")), { once: true });
    void audio.play().catch(finish);
  });
}

export async function previewVoice(text: string, language: Language): Promise<void> {
  const voice = chooseVoice(language);
  await prepareVoice(voice);
  await playAudio(await generate(text, voice));
}

export function speakScheduleMessage(text: string, language: Language, signal?: AbortSignal): void {
  const voice = chooseVoice(language);
  if (!ready.has(voice)) {
    void prepareVoice(voice).catch((error: unknown) => console.error("Stem voorbereiden mislukt:", error));
    speakWithSystemVoice(text, language);
    return;
  }
  void generate(text, voice, signal).then((blob) => playAudio(blob, signal)).catch((error: unknown) => {
    if (signal?.aborted) return;
    console.error("Lokale spraak mislukt; de systeemstem wordt gebruikt:", error);
    speakWithSystemVoice(text, language);
  });
}
