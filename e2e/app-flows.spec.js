import { expect, test } from "@playwright/test";
import { apiResponse, enterStudent, mockAppApi, openApp, unlockSettings, waitForSchedules } from "./support.js";

const oldAppointment = {
  start: 1797202800,
  end: 1797206400,
  locations: ["A101"],
};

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
