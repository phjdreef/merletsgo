import { expect, test } from "@playwright/test";
import { apiResponse, mockAppApi, openApp, unlockSettings } from "./support.js";

async function mockPiper(page, { holdFirst = false, failFirst = false } = {}) {
  await page.addInitScript(({ holdFirst, failFirst }) => {
    window.__voiceRandom = 0;
    window.__playedVoices = [];
    window.__voiceSessions = [];
    window.__workerStarts = [];
    window.__workerStops = 0;
    window.__audioPlays = 0;
    window.__generatedUrls = [];
    window.__generationCount = 0;
    Math.random = () => window.__voiceRandom;
    window.Worker = class {
      constructor(url) { window.__workerStarts.push(url); }
      postMessage(message) {
        if (message.type === "loadModule") {
          queueMicrotask(() => this.onmessage?.({ data: null }));
        } else if (message.type === "loadSession") {
          window.__voiceSessions.push({ voice: message.data[0][0].voice, url: message.data[0][1] });
          queueMicrotask(() => this.onmessage?.({ data: null }));
        } else if (message.type === "phonemize") {
          window.__playedVoices.push(message.data[1][0].voice);
          queueMicrotask(() => this.onmessage?.({ data: {} }));
        } else if (message.type === "generate") {
          window.__generatedUrls.push(message.data[1][1]);
          window.__generationCount++;
          const callback = this.onmessage;
          if (holdFirst && window.__generationCount === 1) {
            window.__finishGeneration = () => callback?.({ data: { file: new Blob(["audio"]) } });
          } else if (failFirst && window.__generationCount === 1) {
            queueMicrotask(() => this.onerror?.({ message: "Genereren mislukt" }));
          } else {
            queueMicrotask(() => this.onmessage?.({ data: { file: new Blob(["audio"]) } }));
          }
        }
      }
      terminate() { window.__workerStops++; }
    };
    window.Audio = class {
      addEventListener(type, callback) { if (type === "ended") this.ended = callback; }
      play() { window.__audioPlays++; queueMicrotask(() => this.ended()); return Promise.resolve(); }
      pause() {}
    };
  }, { holdFirst, failFirst });
  await page.route("https://huggingface.co/**", async (route) => {
    const url = route.request().url();
    const voice = /([^/]+)\.onnx(?:\.json)?$/.exec(url)?.[1];
    await route.fulfill({ status: 200, body: url.endsWith(".json") ? JSON.stringify({ voice }) : "model" });
  });
}

async function requestFakeSchedule(page) {
  await openApp(page);
  const scheduleRequest = page.waitForRequest((request) => request.url().endsWith("/api/schedule"));
  await page.getByLabel("Leerlingcode").fill("1234567890");
  await scheduleRequest;
  await expect(page.getByRole("region", { name: "Roosterafspraken" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__speechAnnouncements)).toHaveLength(1);
  return page.evaluate(() => window.__speechAnnouncements[0]);
}

test("spreekt een lokaal uit bij een les die binnen vijf minuten begint", async ({ page }) => {
  const start = Math.floor(Date.now() / 1000) + 240;
  await mockAppApi(page, { onSchedule: () => ({ appointments: [{
    id: "playwright-upcoming",
    start,
    end: start + 3600,
    subjects: ["Wiskunde"],
    locations: ["C202"],
  }] }) });

  const announcement = await requestFakeSchedule(page);
  expect(announcement.lang).toBe("nl-NL");
  expect(announcement.text).toContain("C202");
  expect(announcement.text).toMatch(/\d+ minuten/);
});

test("gebruikt de ingestelde waarschuwingstijd en spreekt opgeschoonde lokalen uit", async ({ page }) => {
  const start = Math.floor(Date.now() / 1000) + 8 * 60;
  await mockAppApi(page, { settings: { reminderMinutes: 10 }, onSchedule: () => ({ appointments: [{
    id: "playwright-custom-reminder",
    start,
    end: start + 3600,
    subjects: ["Wiskunde"],
    locations: ["C_202!", "B-1/2"],
  }] }) });
  const announcement = await requestFakeSchedule(page);
  expect(announcement.text).toContain("C 202, B-1/2");
  await expect(page.getByText("Lokaal: C 202, B-1/2")).toBeVisible();
});

test("spreekt de thuismelding uit als alle afspraken van vandaag voorbij zijn", async ({ page }) => {
  const end = Math.floor(Date.now() / 1000) - 60;
  await mockAppApi(page, { onSchedule: () => ({ appointments: [{
    id: "playwright-finished",
    start: end - 3600,
    end,
    subjects: ["Wiskunde"],
    locations: ["C202"],
  }] }) });

  const announcement = await requestFakeSchedule(page);
  expect(announcement.lang).toBe("nl-NL");
  expect(announcement.text).toMatch(/Gelukkig|Dat was het|Geen lessen meer/);
});

test("speelt willekeurige Nederlandse stemmen en altijd Amy voor Engels", async ({ page }) => {
  const end = Math.floor(Date.now() / 1000) - 60;
  await mockAppApi(page, { onSchedule: () => ({ appointments: [{
    id: "voice-test", start: end - 3600, end, subjects: ["Wiskunde"],
  }] }) });
  await mockPiper(page);
  await openApp(page);
  await expect.poll(() => page.evaluate(() => window.__voiceSessions.map((session) => session.voice))).toEqual([
    "nl_NL-alex-medium", "nl_NL-ronnie-medium", "nl_NL-pim-medium",
  ]);
  await unlockSettings(page);
  for (const [random, voice] of [[0, "nl_NL-alex-medium"], [0.4, "nl_NL-ronnie-medium"], [0.9, "nl_NL-pim-medium"]]) {
    await page.evaluate((value) => { window.__voiceRandom = value; }, random);
    await page.getByRole("button", { name: "Luister naar een stem" }).click();
    await expect.poll(() => page.evaluate(() => window.__playedVoices.at(-1))).toBe(voice);
    await expect(page.getByRole("button", { name: "Luister naar een stem" })).toBeEnabled();
  }
  await page.evaluate(() => { window.__voiceRandom = 0.4; });
  await page.getByLabel("Leerlingcode").fill("1234567890");
  await expect.poll(() => page.evaluate(() => window.__playedVoices.length)).toBe(4);
  expect(await page.evaluate(() => window.__playedVoices.at(-1))).toBe("nl_NL-ronnie-medium");
  await page.getByRole("button", { name: "Taal" }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await page.getByRole("button", { name: "Listen to a voice" }).click();
  await expect.poll(() => page.evaluate(() => window.__playedVoices.at(-1))).toBe("en_US-amy-medium");
  await expect.poll(() => page.evaluate(() => window.__voiceSessions.length)).toBe(4);
  const engine = await page.evaluate(() => ({
    starts: window.__workerStarts,
    stops: window.__workerStops,
    sessions: window.__voiceSessions,
    generated: window.__generatedUrls,
  }));
  expect(engine.starts).toHaveLength(2);
  expect(engine.stops).toBe(0);
  expect(engine.sessions.map((session) => session.voice)).toEqual([
    "nl_NL-alex-medium", "nl_NL-ronnie-medium", "nl_NL-pim-medium", "en_US-amy-medium",
  ]);
  expect(engine.generated).toEqual([
    engine.sessions[0].url, engine.sessions[1].url, engine.sessions[2].url,
    engine.sessions[1].url, engine.sessions[3].url,
  ]);
});

test("een afgebroken melding speelt niet alsnog af en een volgende melding werkt", async ({ page }) => {
  const start = Math.floor(Date.now() / 1000) + 240;
  const api = await mockAppApi(page, { onSchedule: () => ({ appointments: [{
    id: "cancelled-voice", start, end: start + 3600, locations: ["C202"],
  }] }) });
  await mockPiper(page, { holdFirst: true });
  await openApp(page);
  await expect.poll(() => page.evaluate(() => window.__voiceSessions.length)).toBe(3);
  await page.getByLabel("Leerlingcode").fill("1234567890");
  await expect.poll(() => page.evaluate(() => typeof window.__finishGeneration)).toBe("function");
  await page.getByRole("button", { name: "Volgende leerling" }).click();
  await page.evaluate(() => window.__finishGeneration());
  expect(await page.evaluate(() => window.__audioPlays)).toBe(0);
  await page.getByLabel("Leerlingcode").fill("0987654321");
  await expect.poll(() => api.requests.schedules.length).toBe(2);
  await expect.poll(() => page.evaluate(() => window.__audioPlays)).toBe(1);
  expect(await page.evaluate(() => window.__workerStops)).toBe(2);
});

test("een afgebroken melding in de wachtrij wordt niet afgespeeld", async ({ page }) => {
  const start = Math.floor(Date.now() / 1000) + 240;
  const api = await mockAppApi(page, { onSchedule: () => ({ appointments: [{
    id: "queued-voice", start, end: start + 3600, locations: ["C202"],
  }] }) });
  await mockPiper(page, { holdFirst: true });
  await openApp(page);
  await expect.poll(() => page.evaluate(() => window.__voiceSessions.length)).toBe(3);
  await unlockSettings(page);
  await page.getByRole("button", { name: "Luister naar een stem" }).click();
  await expect.poll(() => page.evaluate(() => typeof window.__finishGeneration)).toBe("function");
  await page.getByLabel("Leerlingcode").fill("1234567890");
  await expect.poll(() => api.requests.schedules.length).toBe(1);
  await page.getByRole("button", { name: "Volgende leerling" }).click();
  await page.evaluate(() => window.__finishGeneration());
  await expect.poll(() => page.evaluate(() => window.__audioPlays)).toBe(1);
  await page.getByRole("button", { name: "Luister naar een stem" }).click();
  await expect.poll(() => page.evaluate(() => window.__audioPlays)).toBe(2);
  expect(await page.evaluate(() => window.__generationCount)).toBe(2);
});

test("herstelt de spraakengine na een fout bij het genereren", async ({ page }) => {
  await mockAppApi(page);
  await mockPiper(page, { failFirst: true });
  await openApp(page);
  await expect.poll(() => page.evaluate(() => window.__voiceSessions.length)).toBe(3);
  await unlockSettings(page);
  await page.getByRole("button", { name: "Luister naar een stem" }).click();
  await expect(page.getByRole("alert")).toContainText("De stem kon niet worden afgespeeld");
  await page.getByRole("button", { name: "Luister naar een stem" }).click();
  await expect.poll(() => page.evaluate(() => window.__audioPlays)).toBe(1);
  expect(await page.evaluate(() => window.__workerStops)).toBe(2);
});

test("een apparaat met weinig geheugen houdt maximaal één stem geladen", async ({ page }) => {
  await mockAppApi(page, { voiceCapacity: 1 });
  await mockPiper(page);
  await openApp(page);
  await expect.poll(() => page.evaluate(() => window.__voiceSessions.length)).toBe(1);
  await unlockSettings(page);
  await page.evaluate(() => { window.__voiceRandom = 0.9; });
  await page.getByRole("button", { name: "Luister naar een stem" }).click();
  await expect.poll(() => page.evaluate(() => window.__audioPlays)).toBe(1);
  expect(await page.evaluate(() => window.__voiceSessions.map((session) => session.voice))).toEqual([
    "nl_NL-alex-medium", "nl_NL-pim-medium",
  ]);
  expect(await page.evaluate(() => window.__workerStops)).toBe(2);
});

test("bij een onbekende geheugencapaciteit blijft de spraak beschikbaar in zuinige modus", async ({ page }) => {
  await mockAppApi(page, { voiceCapacityResult: apiResponse({ localized: { key: "unexpectedError" } }, 500) });
  await mockPiper(page);
  await openApp(page);
  await expect.poll(() => page.evaluate(() => window.__voiceSessions.length)).toBe(1);
  await unlockSettings(page);
  await page.getByRole("button", { name: "Luister naar een stem" }).click();
  await expect.poll(() => page.evaluate(() => window.__audioPlays)).toBe(1);
  expect(await page.evaluate(() => window.__voiceSessions.length)).toBe(1);
});

test("meldt het als het stemvoorbeeld niet kan worden gedownload", async ({ page }) => {
  await mockAppApi(page);
  await openApp(page);
  await unlockSettings(page);
  await page.getByRole("button", { name: "Luister naar een stem" }).click();
  await expect(page.getByRole("alert")).toContainText("De stem kon niet worden afgespeeld");
  await expect(page.getByRole("button", { name: "Luister naar een stem" })).toBeEnabled();
});
