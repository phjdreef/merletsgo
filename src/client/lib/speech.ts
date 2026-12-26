import type { Language } from "../../shared/i18n.js";

const dutchVoices = ["nl_NL-alex-medium", "nl_NL-ronnie-medium", "nl_NL-pim-medium"] as const;
const englishVoice = "en_US-amy-medium";
type Voice = typeof dutchVoices[number] | typeof englishVoice;
const pending = new Map<Voice, Promise<void>>();
const ready = new Set<Voice>();
const cacheName = "merletsgo-piper-voices-v1";
let sessionLimit: 1 | 4 = 1;
type VoiceData = [unknown, string];

interface SpeechEngine {
  phonemizer: Worker;
  onnx: Worker;
  moduleLoaded: boolean;
  voices: Map<Voice, VoiceData>;
  disposed: boolean;
}

let engine: SpeechEngine | null = null;
let queue: Promise<void> = Promise.resolve();

function exclusive<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const result = queue.then(() => {
    signal?.throwIfAborted();
    return work();
  });
  queue = result.then(() => undefined, () => undefined);
  return result;
}

function disposeEngine(current: SpeechEngine): void {
  if (current.disposed) return;
  current.disposed = true;
  if (engine === current) engine = null;
  current.phonemizer.terminate();
  current.onnx.terminate();
  for (const [, url] of current.voices.values()) URL.revokeObjectURL(url);
  current.voices.clear();
}

function getEngine(): SpeechEngine {
  if (engine) return engine;
  const phonemizer = new Worker("/worker/PhonemizeWebWorker.js", { type: "module" });
  let onnx: Worker;
  try {
    onnx = new Worker("/worker/OnnxWebWorker.js", { type: "module" });
  } catch (error) {
    phonemizer.terminate();
    throw error;
  }
  const current: SpeechEngine = { phonemizer, onnx, moduleLoaded: false, voices: new Map(), disposed: false };
  try {
    phonemizer.postMessage({ type: "constructor", data: { basePath: "/piper/" } });
    onnx.postMessage({ type: "constructor", data: { basePath: "/onnx/", numThreads: 1 } });
    engine = current;
    return current;
  } catch (error) {
    disposeEngine(current);
    throw error;
  }
}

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

export async function prepareVoices(language: Language, maxVoices: 1 | 4): Promise<void> {
  sessionLimit = maxVoices;
  const voices: readonly Voice[] = language === "nl" ? dutchVoices : [englishVoice];
  for (const [index, voice] of voices.entries()) {
    try {
      await prepareVoice(voice);
      if (index < sessionLimit) await warmVoice(voice);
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

function workerRequest<T>(current: SpeechEngine, worker: Worker, type: string, data: unknown[], signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const cleanup = () => {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      worker.onmessage = null;
      worker.onerror = null;
    };
    const fail = (error: unknown) => { cleanup(); disposeEngine(current); reject(error); };
    const abort = () => fail(signal?.reason ?? new DOMException("Afgebroken", "AbortError"));
    const timeout = window.setTimeout(() => fail(new Error(`Spraakverwerking duurde te lang: ${type}`)), 30000);
    worker.onmessage = (event: MessageEvent<T>) => { cleanup(); resolve(event.data); };
    worker.onerror = (event) => fail(new Error(event.message));
    signal?.addEventListener("abort", abort, { once: true });
    try {
      worker.postMessage({ type, data });
    } catch (error) {
      fail(error);
    }
  });
}

async function loadVoice(current: SpeechEngine, voice: Voice, signal?: AbortSignal): Promise<VoiceData> {
  const existing = current.voices.get(voice);
  if (existing) return existing;
  const cache = await caches.open(cacheName);
  const [configUrl, modelUrl] = voiceUrls(voice);
  const [config, model] = await Promise.all([cache.match(configUrl), cache.match(modelUrl)]);
  if (!config || !model) throw new Error(`Stem niet beschikbaar: ${voice}`);
  signal?.throwIfAborted();
  const modelUrlObject = URL.createObjectURL(await model.blob());
  try {
    const voiceData: VoiceData = [await config.json(), modelUrlObject];
    signal?.throwIfAborted();
    await workerRequest(current, current.onnx, "loadSession", [voiceData], signal);
    current.voices.set(voice, voiceData);
    return voiceData;
  } catch (error) {
    URL.revokeObjectURL(modelUrlObject);
    throw error;
  }
}

async function getReadyVoice(voice: Voice, signal?: AbortSignal): Promise<{ current: SpeechEngine; voiceData: VoiceData }> {
  let current = getEngine();
  if (!current.voices.has(voice) && current.voices.size >= sessionLimit) {
    disposeEngine(current);
    current = getEngine();
  }
  if (!current.moduleLoaded) {
    await workerRequest(current, current.phonemizer, "loadModule", [], signal);
    current.moduleLoaded = true;
  }
  return { current, voiceData: await loadVoice(current, voice, signal) };
}

function warmVoice(voice: Voice): Promise<void> {
  return exclusive(async () => { await getReadyVoice(voice); });
}

function generate(text: string, voice: Voice, signal?: AbortSignal): Promise<Blob> {
  return exclusive(async () => {
    const { current, voiceData } = await getReadyVoice(voice, signal);
    const phonemes = await workerRequest<unknown>(current, current.phonemizer, "phonemize", [text, voiceData], signal);
    const result = await workerRequest<{ file: Blob }>(current, current.onnx, "generate", [phonemes, voiceData], signal);
    return result.file;
  }, signal);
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
