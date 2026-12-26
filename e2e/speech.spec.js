import { expect, test } from "@playwright/test";
import { mockAppApi, openApp } from "./support.js";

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
  await page.addInitScript(() => {
    window.__voiceRandom = 0;
    window.__playedVoices = [];
    Math.random = () => window.__voiceRandom;
    window.Worker = class {
      postMessage(message) {
        if (message.type === "phonemize") {
          window.__playedVoices.push(message.data[1][0].voice);
          queueMicrotask(() => this.onmessage({ data: {} }));
        } else if (message.type === "generate") {
          queueMicrotask(() => this.onmessage({ data: { file: new Blob(["audio"]) } }));
        }
      }
      terminate() {}
    };
    window.Audio = class {
      addEventListener(type, callback) { if (type === "ended") this.ended = callback; }
      play() { queueMicrotask(() => this.ended()); return Promise.resolve(); }
      pause() {}
    };
  });
  await page.route("https://huggingface.co/**", async (route) => {
    const url = route.request().url();
    const voice = /([^/]+)\.onnx(?:\.json)?$/.exec(url)?.[1];
    await route.fulfill({ status: 200, body: url.endsWith(".json") ? JSON.stringify({ voice }) : "model" });
  });
  await openApp(page);
  await page.getByText("Instellingen", { exact: true }).click();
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
});

test("meldt het als het stemvoorbeeld niet kan worden gedownload", async ({ page }) => {
  await mockAppApi(page);
  await openApp(page);
  await page.getByText("Instellingen", { exact: true }).click();
  await page.getByRole("button", { name: "Luister naar een stem" }).click();
  await expect(page.getByRole("alert")).toContainText("De stem kon niet worden afgespeeld");
  await expect(page.getByRole("button", { name: "Luister naar een stem" })).toBeEnabled();
});
