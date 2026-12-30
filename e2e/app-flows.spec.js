import { expect, test } from "@playwright/test";
import { apiResponse, enterStudent, mockAppApi, openApp, unlockSettings, waitForSchedules } from "./support.js";

const oldAppointment = {
  start: 1797202800,
  end: 1797206400,
  locations: ["A101"],
};

test.describe("aanraakscherm", () => {
  test.use({ hasTouch: true });

  test("opent toetsenbord met aanraking en neemt de ingevoerde waarde over", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 480 });
    const api = await mockAppApi(page);
    await openApp(page);
    await unlockSettings(page);
    await page.getByLabel("Terug naar start na (seconden)").tap();
    const keyboard = page.getByRole("dialog", { name: /Schermtoetsenbord/ });
    await expect(keyboard).toBeVisible();
    expect(await keyboard.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(true);
    await keyboard.getByRole("button", { name: "3", exact: true }).tap();
    await keyboard.getByRole("button", { name: "0", exact: true }).tap();
    await keyboard.getByRole("button", { name: "Gereed" }).tap();
    await expect.poll(() => api.settings.inactivitySeconds).toBe(30);
  });
});

test("schermtoetsenbord werkt voor getallen en tijden in instellingen", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 480 });
  const api = await mockAppApi(page);
  await openApp(page);
  await page.getByLabel("Leerlingcode").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await unlockSettings(page);
  await page.getByLabel("Terug naar start na (seconden)").click();
  let keyboard = page.getByRole("dialog", { name: /Schermtoetsenbord/ });
  await expect(keyboard).toBeVisible();
  await keyboard.getByRole("button", { name: "2", exact: true }).click();
  await keyboard.getByRole("button", { name: "5", exact: true }).click();
  await keyboard.getByRole("button", { name: "Teken verwijderen" }).click();
  await keyboard.getByRole("button", { name: "9", exact: true }).click();
  await expect(keyboard.getByLabel("Invoer")).toHaveValue("29");
  await keyboard.getByRole("button", { name: "Gereed" }).click();
  await expect.poll(() => api.settings.inactivitySeconds).toBe(29);
  await page.getByLabel("Project-ID").click();
  keyboard = page.getByRole("dialog", { name: /Schermtoetsenbord/ });
  await keyboard.getByLabel("Invoer").fill("321");
  await keyboard.getByRole("button", { name: "Gereed" }).click();
  await expect.poll(() => api.settings.project).toBe("321");
  await page.getByLabel("Spraakmelding vóór de les (minuten)").click();
  keyboard = page.getByRole("dialog", { name: /Schermtoetsenbord/ });
  await keyboard.getByRole("button", { name: "5", exact: true }).click();
  await keyboard.getByRole("button", { name: "9", exact: true }).click();
  await expect(keyboard.getByLabel("Invoer")).toHaveValue("59");
  await keyboard.getByLabel("Invoer").evaluate((input) => input.setSelectionRange(0, 0));
  await keyboard.getByRole("button", { name: "7", exact: true }).click();
  await expect(keyboard.getByLabel("Invoer")).toHaveValue("59");
  await keyboard.getByRole("button", { name: "Gereed" }).click();
  await expect.poll(() => api.settings.reminderMinutes).toBe(59);
  await page.getByLabel("Spraakmelding vóór de les (minuten)").click();
  keyboard = page.getByRole("dialog", { name: /Schermtoetsenbord/ });
  await keyboard.getByRole("button", { name: "9", exact: true }).click();
  await keyboard.getByRole("button", { name: "Annuleren" }).click();
  await expect(page.getByLabel("Spraakmelding vóór de les (minuten)")).toHaveValue("59");
  await page.getByLabel("Gebruik schooltijden voor het scherm").check();
  await page.getByLabel("Dinsdag Begintijd").click();
  keyboard = page.getByRole("dialog", { name: /Schermtoetsenbord/ });
  await keyboard.getByLabel("Invoer").fill("2460");
  await keyboard.getByRole("button", { name: "Gereed" }).click();
  await expect(keyboard.getByRole("alert")).toContainText("geldige tijd");
  await keyboard.getByRole("button", { name: "Wissen" }).click();
  for (const digit of "0830") await keyboard.getByRole("button", { name: digit, exact: true }).click();
  await keyboard.getByRole("button", { name: "Gereed" }).click();
  await expect(page.getByLabel("Dinsdag Begintijd")).toHaveValue("08:30");
  await page.getByRole("button", { name: "Schermtijden opslaan" }).click();
  await expect.poll(() => api.settings.screenSchedule?.days[1]?.start).toBe("08:30");
});

test("schermtoetsenbord ondersteunt letters en geheime koppelcodes", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 480 });
  const api = await mockAppApi(page, { status: { connected: false } });
  await openApp(page);
  await page.getByRole("button", { name: "Koppelen", exact: true }).click();
  const pin = page.getByRole("dialog");
  await pin.getByLabel("Voer de beheerpincode in").fill("123456");
  await pin.getByRole("button", { name: "Doorgaan" }).click();
  await page.getByLabel("Portalnaam").click();
  let keyboard = page.getByRole("dialog", { name: /Schermtoetsenbord/ });
  for (const key of "school") await keyboard.getByRole("button", { name: key, exact: true }).click();
  await keyboard.getByRole("button", { name: "Gereed" }).click();
  await expect(page.getByLabel("Portalnaam")).toHaveValue("school");
  await page.getByLabel("Koppel- of autorisatiecode").click();
  keyboard = page.getByRole("dialog", { name: /Schermtoetsenbord/ });
  await expect(keyboard.getByLabel("Invoer")).toHaveAttribute("type", "password");
  await keyboard.getByRole("button", { name: "Hoofdletters" }).click();
  await keyboard.getByRole("button", { name: "A", exact: true }).click();
  await keyboard.getByRole("button", { name: "Hoofdletters" }).click();
  for (const key of ["b", "-", "1", "2"]) await keyboard.getByRole("button", { name: key, exact: true }).click();
  await keyboard.getByRole("button", { name: "Gereed" }).click();
  await expect(page.getByLabel("Koppel- of autorisatiecode")).toHaveValue("Ab-12");
  await page.getByRole("button", { name: "Verbinden", exact: true }).click();
  await expect.poll(() => api.requests.connections.length).toBe(1);
  expect(api.requests.connections[0]).toEqual({ portal: "school", code: "Ab-12" });
});

test("schermtoetsenbord sluit als de beheersessie verloopt", async ({ page }) => {
  await page.clock.install();
  await mockAppApi(page);
  await openApp(page);
  await unlockSettings(page);
  await page.getByLabel("Project-ID").click();
  await expect(page.getByRole("dialog", { name: /Schermtoetsenbord/ })).toBeVisible();
  await page.clock.runFor(60_001);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("footer details")).not.toHaveAttribute("open");
});

test("slaat schooltijden per dag op en waarschuwt als het Pi-schermscript ontbreekt", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 480 });
  const api = await mockAppApi(page, { screenAvailable: false });
  await openApp(page);
  await unlockSettings(page);
  await page.getByLabel("Gebruik schooltijden voor het scherm").check();
  await expect(page.getByRole("alert")).toContainText("schermscript op de Pi");
  expect(await page.locator("footer fieldset").evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.getByLabel("Dinsdag Begintijd").fill("08:00");
  await page.getByLabel("Dinsdag Eindtijd").fill("07:00");
  await page.getByRole("button", { name: "Schermtijden opslaan" }).click();
  await expect(page.getByText("Vul geldige tijden in.", { exact: false })).toBeVisible();
  expect(api.settings.screenSchedule).toBeUndefined();
  await page.getByLabel("Dinsdag Eindtijd").fill("14:30");
  await page.getByLabel("Woensdag", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Schermtijden opslaan" }).click();
  await expect.poll(() => api.settings.screenSchedule?.days[1]?.start).toBe("08:00");
  expect(api.settings.screenSchedule.days[1].end).toBe("14:30");
  expect(api.settings.screenSchedule.days[2].enabled).toBe(false);
  await page.getByLabel("Maandag Eindtijd").fill("13:30");
  await page.locator("footer summary").click();
  await unlockSettings(page);
  await expect(page.getByLabel("Maandag Eindtijd")).toHaveValue("15:00");
  await page.reload();
  await unlockSettings(page);
  await expect(page.getByLabel("Gebruik schooltijden voor het scherm")).toBeChecked();
  await expect(page.getByLabel("Dinsdag Begintijd")).toHaveValue("08:00");
  await expect(page.getByLabel("Dinsdag Eindtijd")).toHaveValue("14:30");
  await expect(page.getByLabel("Woensdag", { exact: true })).not.toBeChecked();
});

test("toont de screensaver tijdens schooltijd en verwerkt een scan bij het ontwaken", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T08:00:00Z") });
  const days = Array.from({ length: 7 }, () => ({ enabled: true, start: "07:30", end: "15:00" }));
  const api = await mockAppApi(page, { settings: { screenSchedule: { enabled: true, days } } });
  await openApp(page);
  await expect(page.getByLabel("Leerlingcode")).toBeVisible();
  await page.clock.runFor(60_100);
  await expect(page.getByText("Raak het scherm aan of scan je pas")).toBeVisible();
  await page.mouse.click(10, 10);
  await expect(page.getByText("Raak het scherm aan of scan je pas")).toHaveCount(0);
  await page.clock.runFor(60_100);
  await expect(page.getByText("Raak het scherm aan of scan je pas")).toBeVisible();
  await page.keyboard.type("1234567890");
  await page.clock.runFor(350);
  await waitForSchedules(api, 1);
  expect(api.requests.schedules[0].student).toBe("1234567890");
  await expect(page.getByText("Raak het scherm aan of scan je pas")).toHaveCount(0);
});

test("beweegt de screensaver zonder tekst buiten het scherm te plaatsen", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 480 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-12-14T08:00:00Z") });
  const days = Array.from({ length: 7 }, () => ({ enabled: true, start: "07:30", end: "15:00" }));
  await mockAppApi(page, { settings: { screenSchedule: { enabled: true, days } } });
  await openApp(page);
  await expect(page.getByLabel("Leerlingcode")).toBeVisible();
  await page.clock.runFor(60_100);
  const content = page.getByText("Raak het scherm aan of scan je pas").locator("..");
  await expect(content).toBeVisible();
  for (const viewport of [{ width: 800, height: 480 }, { width: 480, height: 320 }, { width: 320, height: 480 }, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport);
    const positions = await content.evaluate((element) => {
      const animation = element.getAnimations().find((item) => item.animationName === "screensaver-drift");
      if (!animation) return null;
      animation.pause();
      return [0, 12_000, 24_000, 36_000].map((time) => {
        animation.currentTime = time;
        const content = element.getBoundingClientRect();
        const clock = element.querySelector("p").getBoundingClientRect();
        return { left: content.left, right: content.right, top: content.top, bottom: content.bottom, clockX: clock.x, clockY: clock.y };
      });
    });
    expect(positions).not.toBeNull();
    expect(new Set(positions.map((position) => Math.round(position.clockX))).size).toBeGreaterThan(1);
    expect(new Set(positions.map((position) => Math.round(position.clockY))).size).toBeGreaterThan(1);
    for (const position of positions) {
      expect(position.left).toBeGreaterThanOrEqual(0);
      expect(position.right).toBeLessThanOrEqual(viewport.width);
      expect(position.top).toBeGreaterThanOrEqual(0);
      expect(position.bottom).toBeLessThanOrEqual(viewport.height);
    }
  }
  const icon = content.locator("svg");
  const rotation = await icon.evaluate((element) => {
    const animation = element.getAnimations().find((item) => item.animationName === "spin");
    if (!animation) return null;
    animation.pause();
    return [0, 3_000].map((time) => {
      animation.currentTime = time;
      return getComputedStyle(element).transform;
    });
  });
  expect(rotation).not.toBeNull();
  expect(rotation[0]).not.toBe(rotation[1]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(content).toHaveCSS("animation-name", "none");
  await expect(icon).toHaveCSS("animation-name", "none");
});

test("verbergt de screensaver zodra de schooltijd eindigt", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T13:58:50Z") });
  const days = Array.from({ length: 7 }, () => ({ enabled: true, start: "07:30", end: "15:00" }));
  await mockAppApi(page, { settings: { screenSchedule: { enabled: true, days } } });
  await openApp(page);
  await expect(page.getByLabel("Leerlingcode")).toBeVisible();
  await page.clock.runFor(60_100);
  await expect(page.getByText("Raak het scherm aan of scan je pas")).toBeVisible();
  await page.clock.runFor(11_000);
  await expect(page.getByText("Raak het scherm aan of scan je pas")).toHaveCount(0);
});

test("toont lesuren naast tijden en laat ontbrekende lesuren weg", async ({ page }) => {
  const monday = Date.parse("2026-12-14T07:30:00Z") / 1000;
  const tuesday = Date.parse("2026-12-15T07:30:00Z") / 1000;
  const appointments = [
    { ...oldAppointment, start: monday, end: monday + 3000, startTimeSlotName: "1", endTimeSlotName: "1" },
    { ...oldAppointment, start: monday + 3000, end: monday + 9000, startTimeSlotName: "2A", endTimeSlotName: "3B" },
    { ...oldAppointment, start: monday + 9000, end: monday + 12000, startTimeSlotName: "4" },
    { ...oldAppointment, start: monday + 12000, end: monday + 15000, endTimeSlotName: "6" },
    { ...oldAppointment, start: monday + 15000, end: monday + 18000, startTimeSlotName: " ", endTimeSlotName: "", startTimeSlot: 7, endTimeSlot: 7 },
    { ...oldAppointment, start: tuesday, end: tuesday + 2400, startTimeSlotName: "1", endTimeSlotName: "1" },
    { ...oldAppointment, start: tuesday + 2400, end: tuesday + 4800, startTimeSlotName: "2", endTimeSlotName: "2" },
  ];
  const api = await mockAppApi(page, { onSchedule: () => ({ appointments }) });
  await openApp(page);
  await enterStudent(page, api, "1234567890");
  const entries = page.getByRole("region", { name: "Roosterafspraken" }).locator("article");
  await expect(entries.nth(0)).toContainText("08:30 – 09:20");
  await expect(entries.nth(0)).toContainText("Lesuur 1");
  await expect(entries.nth(5)).toContainText("08:30 – 09:10");
  await expect(entries.nth(5)).toContainText("Lesuur 1");
  await expect(entries.nth(6)).toContainText("09:10 – 09:50");
  await expect(entries.nth(6)).toContainText("Lesuur 2");
  await expect(page.getByText("Lesuren 2A–3B", { exact: true })).toBeVisible();
  await expect(page.getByText("Vanaf lesuur 4", { exact: true })).toBeVisible();
  await expect(page.getByText("Tot en met lesuur 6", { exact: true })).toBeVisible();
  await expect(entries.nth(4).getByText(/lesuur/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Taal" }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect(page.getByText("Period 1", { exact: true })).toHaveCount(2);
  await expect(page.getByText("Periods 2A–3B", { exact: true })).toBeVisible();
  await expect(page.getByText("From period 4", { exact: true })).toBeVisible();
  await expect(page.getByText("Through period 6", { exact: true })).toBeVisible();
});

async function openSettings(page) {
  const open = await page.locator("footer details").evaluate((element) => element.open);
  if (open) await page.locator("footer summary").click();
  else await unlockSettings(page);
}

async function enterStudentWithClock(page, api, student) {
  await page.getByLabel("Leerlingcode").fill(student);
  await page.clock.runFor(300);
  await waitForSchedules(api, 1);
}

test("pincode instellen, opnieuw vragen en kioskfout tonen", async ({ page }) => {
  const api = await mockAppApi(page, { pinConfigured: false });
  await openApp(page);
  await page.locator("footer summary").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Kies een pincode van 6 tot 10 cijfers.", { exact: false })).toBeVisible();
  for (const digit of "123456") await dialog.getByRole("button", { name: digit, exact: true }).click();
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await dialog.getByLabel("Herhaal de pincode").fill("111111");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await expect(dialog.getByRole("alert")).toContainText("komen niet overeen");
  await dialog.getByLabel("Herhaal de pincode").fill("123456");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await expect(dialog).toHaveCount(0);
  expect(api.requests.auth).toHaveLength(1);

  await page.getByRole("button", { name: "Kiosk verlaten" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Voer de beheerpincode in").fill("999999");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Onjuiste pincode");
  await dialog.getByLabel("Voer de beheerpincode in").fill("123456");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Werk eerst het kioskscript");

  await unlockSettings(page);
  expect(api.requests.auth).toHaveLength(4);
});

test("pincode werkt met de echte lokale server en blijft na herladen ingesteld", async ({ page }) => {
  await page.route("https://huggingface.co/**", (route) => route.abort());
  await openApp(page);
  const unauthorized = await page.evaluate(async () => (await fetch("/api/disconnect", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  })).status);
  expect(unauthorized).toBe(401);
  await page.getByRole("button", { name: "Koppelen", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Voer de beheerpincode in").fill("123456");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await dialog.getByLabel("Herhaal de pincode").fill("123456");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await expect(page.getByLabel("Portalnaam")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Koppelen", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Voer de beheerpincode in").fill("999999");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Onjuiste pincode");
  await dialog.getByLabel("Voer de beheerpincode in").fill("123456");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await expect(page.getByLabel("Portalnaam")).toBeVisible();
});

test("beheerscherm sluit na inactiviteit en koppelen vraagt pincode", async ({ page }) => {
  await page.clock.install();
  await mockAppApi(page, { status: { connected: false } });
  await openApp(page);
  await expect(page.getByLabel("Portalnaam")).toHaveCount(0);
  await page.getByRole("button", { name: "Koppelen", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Voer de beheerpincode in").fill("123456");
  await dialog.getByRole("button", { name: "Doorgaan" }).click();
  await expect(page.getByLabel("Portalnaam")).toBeVisible();
  await page.clock.runFor(60_001);
  await expect(page.getByLabel("Portalnaam")).toHaveCount(0);
  await page.getByRole("button", { name: "Koppelen", exact: true }).click();
  await expect(dialog).toBeVisible();
});

test("slaat een actief instellingenveld op voordat beheer door inactiviteit sluit", async ({ page }) => {
  await page.clock.install();
  const api = await mockAppApi(page);
  await openApp(page);
  await unlockSettings(page);
  await page.getByLabel("Terug naar start na (seconden)").fill("25");
  await page.clock.runFor(60_001);
  await expect(page.locator("footer details")).not.toHaveAttribute("open");
  await expect.poll(() => api.settings.inactivitySeconds).toBe(25);
});

test("instellingen en versie blijven bewaard na opnieuw laden", async ({ page }) => {
  const api = await mockAppApi(page, {
    settings: { language: "nl", inactivitySeconds: 30, project: "123", selectedProject: "" },
  });
  await openApp(page);
  await openSettings(page);

  const versionText = await page.getByText(/^Versie:/).textContent();
  const version = versionText.split(": ")[1];
  const timeout = page.getByLabel("Terug naar start na (seconden)");
  const reminder = page.getByLabel("Spraakmelding vóór de les (minuten)");
  await expect(timeout).toHaveValue("30");
  await expect(reminder).toHaveValue("5");
  await expect(page.getByLabel("Project-ID")).toHaveValue("123");

  await timeout.fill("4");
  await timeout.press("Tab");
  await expect(page.getByRole("alert")).toContainText("tussen 5 en 300");
  await timeout.fill("20");
  await timeout.press("Tab");
  await reminder.fill("61");
  await reminder.press("Tab");
  await expect(page.getByRole("alert")).toContainText("tussen 1 en 60");
  await reminder.fill("12");
  await reminder.press("Tab");
  await page.getByLabel("Project-ID").fill("456");
  await page.getByRole("button", { name: "Taal" }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();

  await expect.poll(() => api.settings).toEqual({
    language: "en", inactivitySeconds: 20, reminderMinutes: 12, project: "456", selectedProject: "",
  });
  await expect(page.getByText("Scan your card, check your timetable")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("merletsgo-language"))).toBe("en");

  await page.reload();
  await expect(page.getByLabel("Student code")).toBeVisible();
  await openSettings(page);
  await expect(page.getByLabel("Return to start after (seconds)")).toHaveValue("20");
  await expect(page.getByLabel("Voice reminder before class (minutes)")).toHaveValue("12");
  await expect(page.getByLabel("Project ID")).toHaveValue("456");
  await expect(page.getByText(/^Version:/)).toContainText(version);
});

test("een mislukte opslag van instellingen kan opnieuw worden geprobeerd", async ({ page }) => {
  let attempts = 0;
  const api = await mockAppApi(page, {
    status: { connected: false },
    settings: { language: "nl", inactivitySeconds: 10, project: "", selectedProject: "" },
    onSave: (settings, _count, state) => {
      attempts++;
      if (attempts === 1) return apiResponse({ localized: { key: "invalidSettings" } }, 400);
      state.settings = settings;
      return { settings };
    },
  });
  await openApp(page);
  await openSettings(page);
  const timeout = page.getByLabel("Terug naar start na (seconden)");
  await timeout.fill("25");
  await timeout.press("Tab");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Instellingen konden niet worden opgeslagen");
  await alert.getByRole("button", { name: "Opnieuw proberen" }).click();
  await expect(alert).toHaveCount(0);
  expect(attempts).toBe(2);
  await expect.poll(() => api.settings.inactivitySeconds).toBe(25);
});

test("een taalwijziging verbergt een mislukte beheersave niet en opnieuw proberen vraagt de pincode", async ({ page }) => {
  const api = await mockAppApi(page, {
    onSave: (settings, count, state) => {
      if (count === 1) return apiResponse({ localized: { key: "invalidSettings" } }, 400);
      state.settings = settings;
      return { settings };
    },
  });
  await openApp(page);
  await unlockSettings(page);
  const timeout = page.getByLabel("Terug naar start na (seconden)");
  await timeout.fill("25");
  await timeout.press("Tab");
  await expect(page.getByRole("alert")).toContainText("Instellingen konden niet worden opgeslagen");
  await page.getByRole("button", { name: "Taal" }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect(page.getByRole("alert")).toContainText("Settings could not be saved");
  await page.locator("footer summary").click();
  await page.getByRole("alert").getByRole("button", { name: "Try again" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Enter the administrator PIN").fill("123456");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect.poll(() => api.settings.inactivitySeconds).toBe(25);
  expect(api.settings.language).toBe("en");
});

test("een verouderd rooster overschrijft geen nieuwer resultaat", async ({ page }) => {
  let resolveOld;
  const api = await mockAppApi(page, {
    onSchedule: (input, count) => count === 1
      ? new Promise((resolve) => { resolveOld = resolve; })
      : { appointments: [{ ...oldAppointment, subjects: ["Nieuw resultaat"] }] },
  });
  await openApp(page);
  const student = page.getByLabel("Leerlingcode");
  await student.fill("1111111111");
  await waitForSchedules(api, 1);
  await student.fill("2222222222");
  await expect(page.getByText("Nieuw resultaat")).toBeVisible();

  resolveOld({ appointments: [{ ...oldAppointment, subjects: ["Oud resultaat"] }] });
  await expect(page.getByText("Oud resultaat")).toHaveCount(0);
  await expect(page.getByText("Nieuw resultaat")).toBeVisible();
});

test("taalkeuze vertaalt een bestaande fout, bewaart invoer en wordt onthouden", async ({ page }) => {
  const api = await mockAppApi(page, {
    onSchedule: () => apiResponse({
      error: "Fout",
      localized: { key: "scheduleNotFound" },
    }, 400),
  });
  await openApp(page);
  const student = page.getByLabel("Leerlingcode");
  await student.fill("1234567890");
  await expect(page.getByRole("alert")).toContainText("rooster kan niet worden gevonden");

  await page.getByRole("button", { name: "Taal" }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect(page.getByRole("alert")).toContainText("timetable could not be found");
  await expect(page.getByLabel("Student code")).toHaveValue("1234567890");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText("Scan your card, check your timetable")).toBeVisible();
  expect(api.requests.schedules).toHaveLength(1);
  expect(await page.evaluate(() => localStorage.getItem("merletsgo-language"))).toBe("en");

  await page.reload();
  await expect(page.getByLabel("Student code")).toBeVisible();
  await expect(page.getByRole("button", { name: "Language" })).toContainText("EN");
});

test("weekknoppen blijven correct over de jaarwisseling en behouden het project", async ({ page }) => {
  await page.clock.install({ time: new Date("2027-01-01T10:00:00Z") });
  const api = await mockAppApi(page);
  await openApp(page);
  await openSettings(page);
  await page.getByLabel("Project-ID").fill("123");
  await openSettings(page);
  await enterStudent(page, api, "1234567890");

  await expect(page.getByText(/1234567890 · 2026-W53/)).toBeVisible();
  expect(api.requests.schedules[0]).toMatchObject({ week: "202653", project: "123" });

  await page.getByRole("button", { name: "Week terug" }).click();
  await waitForSchedules(api, 2);
  expect(api.requests.schedules[1].week).toBe("202652");
  await page.getByRole("button", { name: "Week verder" }).click();
  await waitForSchedules(api, 3);
  expect(api.requests.schedules[2].week).toBe("202653");
  await page.getByRole("button", { name: "Week verder" }).click();
  await waitForSchedules(api, 4);
  expect(api.requests.schedules[3].week).toBe("202701");
  expect(api.requests.schedules.every((request) => request.student === "1234567890" && request.project === "123")).toBe(true);
});

test("weekknoppen werken ook met een handmatig opgehaalde leerlingcode", async ({ page }) => {
  const api = await mockAppApi(page);
  await openApp(page);
  await enterStudent(page, api, "leerling", { manual: true });
  await page.getByRole("button", { name: "Week verder" }).click();
  await waitForSchedules(api, 2);
  expect(api.requests.schedules[1].student).toBe("leerling");
  expect(api.requests.schedules[1].week).not.toBe(api.requests.schedules[0].week);
});

test("na een mislukte weekwissel kan de leerling terug naar het vorige rooster", async ({ page }) => {
  const api = await mockAppApi(page, {
    onSchedule: (_input, count) => count === 2
      ? apiResponse({ localized: { key: "scheduleNotFound" } }, 400)
      : { appointments: [{ ...oldAppointment }] },
  });
  await openApp(page);
  await enterStudentWithClock(page, api, "1234567890");
  await expect(page.getByText("Lokaal: A101")).toBeVisible();

  await page.getByRole("button", { name: "Week verder" }).click();
  await waitForSchedules(api, 2);
  await expect(page.getByRole("alert")).toContainText("rooster kan niet worden gevonden");
  await expect(page.getByText("Lokaal: A101")).toHaveCount(0);
  await page.getByRole("button", { name: "Week terug" }).click();
  await waitForSchedules(api, 3);
  await expect(page.getByText("Lokaal: A101")).toBeVisible();
  expect(api.requests.schedules[2].week).toBe(api.requests.schedules[0].week);
});

test("een toetsenbordscanner kan dezelfde pas opnieuw scannen", async ({ page }) => {
  const api = await mockAppApi(page);
  await openApp(page);
  await page.getByRole("button", { name: "1" }).focus();
  await page.keyboard.type("1234567890");
  await page.keyboard.press("Enter");
  await waitForSchedules(api, 1);
  await page.getByRole("button", { name: "Week terug" }).focus();
  await page.keyboard.type("1234567890");
  await waitForSchedules(api, 2);
  expect(api.requests.schedules[0].student).toBe("1234567890");
  expect(api.requests.schedules[1].student).toBe("1234567890");
  expect(api.requests.schedules[1].week).toBe(api.requests.schedules[0].week);
});

test("het aanraaktoetsenbord verwijdert cijfers en zoekt automatisch na tien cijfers", async ({ page }) => {
  const api = await mockAppApi(page);
  await openApp(page);
  const student = page.getByLabel("Leerlingcode");
  const keypad = page.getByRole("group", { name: "Leerlingnummer invoeren" });
  await keypad.getByRole("button", { name: "1" }).click();
  await keypad.getByRole("button", { name: "2" }).click();
  await keypad.getByRole("button", { name: "Laatste cijfer verwijderen" }).click();
  await expect(student).toHaveValue("1");
  await keypad.getByRole("button", { name: "Wissen" }).click();
  await expect(student).toHaveValue("");
  await expect(student).toBeFocused();
  for (const digit of "123456789") await keypad.getByRole("button", { name: digit, exact: true }).click();
  expect(api.requests.schedules).toHaveLength(0);
  await keypad.getByRole("button", { name: "0", exact: true }).click();
  await waitForSchedules(api, 1);
  expect(api.requests.schedules[0].student).toBe("1234567890");
  await expect(page.getByText("Geen afspraken gevonden voor deze week.")).toBeVisible();
});

test("de scanner verandert geen ander invoerveld", async ({ page }) => {
  const api = await mockAppApi(page);
  await openApp(page);
  await openSettings(page);
  const project = page.getByLabel("Project-ID");
  await project.focus();
  await page.keyboard.type("1234567890");
  await expect(project).toHaveValue("1234567890");
  expect(api.requests.schedules).toHaveLength(0);
});

test("het roosterproject staat in instellingen en een wijziging ververst het rooster", async ({ page }) => {
  const api = await mockAppApi(page);
  await openApp(page);
  await enterStudent(page, api, "1234567890");
  await openSettings(page);
  await page.getByLabel("Project-ID").fill("456");
  await waitForSchedules(api, 2);
  expect(api.requests.schedules[1]).toMatchObject({ student: "1234567890", project: "456" });
});

test("de verwachte 403 voor persoonlijke projecten wordt onderdrukt", async ({ page }) => {
  const api = await mockAppApi(page, {
    onProjects: () => apiResponse({
      localized: { key: "zermeloHttpDetails", params: { status: 403, details: "Alleen partners" } },
    }, 400),
  });
  await openApp(page);
  await expect.poll(() => api.requests.projects.length).toBe(1);
  await openSettings(page);
  await expect(page.getByLabel("Project-ID")).toBeVisible();
  await expect(page.getByText(/Projecten konden niet worden opgehaald/)).toHaveCount(0);
});

test("onverwachte projectfouten worden getoond", async ({ page }) => {
  const api = await mockAppApi(page, {
    onProjects: () => apiResponse({
      localized: { key: "zermeloHttp", params: { status: 500 } },
    }, 400),
  });
  await openApp(page);
  await expect.poll(() => api.requests.projects.length).toBe(1);
  await openSettings(page);
  await expect(page.getByText(/Projecten konden niet worden opgehaald: Zermelo gaf HTTP 500/)).toBeVisible();
});

test("een ongeldig project voorkomt het roosterverzoek", async ({ page }) => {
  const api = await mockAppApi(page);
  await openApp(page);
  await openSettings(page);
  await page.getByLabel("Project-ID").fill("ongeldig");
  await page.getByLabel("Leerlingcode").fill("1234567890");
  await page.getByRole("button", { name: "Handmatig ophalen" }).click();
  await expect(page.getByRole("alert")).toContainText("project-ID moet een getal zijn");
  expect(api.requests.schedules).toHaveLength(0);
});

test("na een mislukte roosteropvraag wordt de leerlingcode geselecteerd", async ({ page }) => {
  const api = await mockAppApi(page, {
    onSchedule: () => apiResponse({ localized: { key: "scheduleNotFound" } }, 400),
  });
  await openApp(page);
  const student = page.getByLabel("Leerlingcode");
  await student.fill("1234567890");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect.poll(() => student.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([0, 10]);
});

test("volgende leerling wist het rooster maar behoudt project en weeknavigatie herstelt de huidige week", async ({ page }) => {
  const api = await mockAppApi(page);
  await openApp(page);
  const weekPicker = page.getByRole("button", { name: "Week" });
  const currentWeekLabel = await weekPicker.textContent();
  await openSettings(page);
  await page.getByLabel("Project-ID").fill("123");
  await openSettings(page);
  await enterStudent(page, api, "1234567890");
  await page.getByRole("button", { name: "Week verder" }).click();
  await waitForSchedules(api, 2);
  await page.getByRole("button", { name: "Volgende leerling" }).click();

  await expect(page.getByLabel("Leerlingcode")).toHaveValue("");
  await expect(page.getByLabel("Leerlingcode")).toBeFocused();
  await expect(page.getByRole("button", { name: "Week" })).toHaveText(currentWeekLabel);
  await openSettings(page);
  await expect(page.getByLabel("Project-ID")).toHaveValue("123");
  await expect(page.getByText("Lokaal: A101")).toHaveCount(0);
  await expect(page.getByText(/1234567890/)).toHaveCount(0);

  await enterStudent(page, api, "9876543210", { count: 3 });
  expect(api.requests.schedules[2]).toMatchObject({ student: "9876543210", project: "123" });
});

test("inactiviteit wist het rooster en aanraken begint de wachttijd opnieuw", async ({ page }) => {
  await page.clock.pauseAt(new Date());
  const api = await mockAppApi(page, {
    settings: { inactivitySeconds: 10 },
    onSchedule: () => ({ appointments: [{ ...oldAppointment }] }),
  });
  await openApp(page);
  await enterStudentWithClock(page, api, "1234567890");
  await expect(page.getByText("Lokaal: A101")).toBeVisible();

  await page.clock.runFor(9999);
  await expect(page.getByText("Lokaal: A101")).toBeVisible();
  await page.getByRole("button", { name: "Week verder" }).dispatchEvent("pointerdown");
  await page.clock.runFor(9999);
  await expect(page.getByText("Lokaal: A101")).toBeVisible();
  await page.clock.runFor(1);
  await expect(page.getByLabel("Leerlingcode")).toHaveValue("");
  await expect(page.getByText("Lokaal: A101")).toHaveCount(0);
});

test("de ingestelde wachttijd bepaalt wanneer het rooster sluit", async ({ page }) => {
  await page.clock.pauseAt(new Date());
  const api = await mockAppApi(page, {
    settings: { inactivitySeconds: 12 },
    onSchedule: () => ({ appointments: [{ ...oldAppointment }] }),
  });
  await openApp(page);
  await enterStudentWithClock(page, api, "1234567890");
  await expect(page.getByText("Lokaal: A101")).toBeVisible();
  await page.clock.runFor(11999);
  await expect(page.getByText("Lokaal: A101")).toBeVisible();
  await page.clock.runFor(1);
  await expect(page.getByLabel("Leerlingcode")).toHaveValue("");
});

test("focusverlies herstelt de leerlingcode maar laat andere invoervelden met rust", async ({ page }) => {
  await mockAppApi(page);
  await openApp(page);
  const student = page.getByLabel("Leerlingcode");
  await student.evaluate((input) => input.blur());
  await expect(student).toBeFocused();

  const week = page.getByRole("button", { name: "Week" });
  await week.focus();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(week).toBeFocused();
});

test("volgende leerling annuleert een lopende aanvraag en negeert het late antwoord", async ({ page }) => {
  let resolvePending;
  const api = await mockAppApi(page, {
    onSchedule: () => new Promise((resolve) => { resolvePending = resolve; }),
  });
  await openApp(page);
  await page.getByLabel("Leerlingcode").fill("1234567890");
  await waitForSchedules(api, 1);
  await page.getByRole("button", { name: "Volgende leerling" }).click();
  resolvePending({ appointments: [{ ...oldAppointment, subjects: ["Oud rooster"] }] });
  await expect(page.getByText("Oud rooster")).toHaveCount(0);
  await expect(page.getByLabel("Leerlingcode")).toHaveValue("");
});

test("een mislukte roosteropvraag keert na inactiviteit terug naar de invoer", async ({ page }) => {
  await page.clock.pauseAt(new Date());
  const api = await mockAppApi(page, {
    settings: { inactivitySeconds: 10 },
    onSchedule: () => apiResponse({ localized: { key: "scheduleNotFound" } }, 400),
  });
  await openApp(page);
  await page.getByLabel("Leerlingcode").fill("1234567890");
  await page.clock.runFor(300);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Volgende leerling" })).toBeVisible();
  await page.clock.runFor(10000);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("Leerlingcode")).toHaveValue("");
});
