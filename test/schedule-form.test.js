import test, { after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { readFile } from "node:fs/promises";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.NodeFilter = dom.window.NodeFilter;
globalThis.EventTarget = dom.window.EventTarget;
globalThis.DocumentFragment = dom.window.DocumentFragment;
globalThis.HTMLFormElement = dom.window.HTMLFormElement;
globalThis.CustomEvent = dom.window.CustomEvent;
globalThis.MutationObserver = dom.window.MutationObserver;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
dom.window.HTMLElement.prototype.scrollIntoView = () => {};

const React = await import("react");
const { act, cleanup, fireEvent, render, screen, waitFor, within } = await import("@testing-library/react");
const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
const { ScheduleForm } = await vite.ssrLoadModule("/src/client/components/ScheduleForm.tsx");
const { AppointmentList } = await vite.ssrLoadModule("/src/client/components/AppointmentList.tsx");
const { adjacentWeek, currentWeek, weekForDate, weekStart } = await vite.ssrLoadModule("/src/client/lib/date.ts");
const { default: App } = await vite.ssrLoadModule("/src/client/App.tsx");
const { useAppUpdates } = await vite.ssrLoadModule("/src/client/lib/useAppUpdates.ts");

afterEach(() => {
  cleanup();
  localStorage.clear();
});
after(async () => {
  await vite.close();
  dom.window.close();
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function mockAppFetch(t, handler, initialSettings = null) {
  let settings = initialSettings;
  t.mock.method(globalThis, "fetch", async (path, options) => {
    if (path === "/api/settings") return Response.json({ settings });
    if (path === "/api/settings/save") {
      settings = JSON.parse(options.body);
      return Response.json({ settings });
    }
    return handler(path, options);
  });
  return () => settings;
}

test("instellingen en versie blijven beschikbaar na opnieuw laden", async (t) => {
  const saved = mockAppFetch(t, async (path) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    throw new Error(`Onverwacht verzoek: ${path}`);
  }, { language: "nl", inactivitySeconds: 30, project: "123", selectedProject: "" });
  const first = render(React.createElement(App));
  await screen.findByLabelText("Leerlingcode");
  fireEvent.click(screen.getByText("Instellingen"));
  const timeout = screen.getByLabelText("Terug naar start na (seconden)");
  await waitFor(() => assert.equal(timeout.value, "30"));
  assert.equal(screen.getByLabelText("Project-ID").value, "123");
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  assert.ok(screen.getByText(`Versie: ${version}`));

  fireEvent.change(timeout, { target: { value: "4" } });
  fireEvent.blur(timeout);
  assert.ok(screen.getByText(/tussen 5 en 300/));
  fireEvent.change(timeout, { target: { value: "20" } });
  fireEvent.blur(timeout);
  fireEvent.change(screen.getByLabelText("Project-ID"), { target: { value: "456" } });
  fireEvent.keyDown(screen.getByRole("button", { name: "Taal" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "English" }));
  await waitFor(() => assert.ok(screen.getByText(`Version: ${version}`)));
  await waitFor(() => assert.deepEqual(saved(), { language: "en", inactivitySeconds: 20, project: "456", selectedProject: "" }));
  first.unmount();
  render(React.createElement(App));
  await screen.findByLabelText("Student code");
  fireEvent.click(screen.getByText("Settings"));
  assert.equal(screen.getByLabelText("Return to start after (seconds)").value, "20");
  assert.equal(screen.getByLabelText("Project ID").value, "456");
});

test("een mislukte opslag van instellingen kan opnieuw worden geprobeerd", async (t) => {
  let attempts = 0;
  const stored = { language: "nl", inactivitySeconds: 10, project: "", selectedProject: "" };
  t.mock.method(globalThis, "fetch", async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: false });
    if (path === "/api/settings") return Response.json({ settings: stored });
    if (path === "/api/settings/save") {
      attempts++;
      if (attempts === 1) return Response.json({ localized: { key: "invalidSettings" } }, { status: 400 });
      return Response.json({ settings: JSON.parse(options.body) });
    }
    throw new Error(`Onverwacht verzoek: ${path}`);
  });
  t.mock.method(console, "error", () => {});
  render(React.createElement(App));
  await screen.findByText("Koppel je rooster");
  fireEvent.click(screen.getByText("Instellingen"));
  const timeout = screen.getByLabelText("Terug naar start na (seconden)");
  fireEvent.change(timeout, { target: { value: "25" } });
  fireEvent.blur(timeout);
  const alert = await screen.findByRole("alert");
  assert.match(alert.textContent, /Instellingen konden niet worden opgeslagen/);
  fireEvent.click(within(alert).getByRole("button", { name: "Opnieuw proberen" }));
  await waitFor(() => assert.ok(!screen.queryByRole("alert")));
  assert.equal(attempts, 2);
});

test("een nieuwe appbuild wordt na inactiviteit in de browser geladen", async (t) => {
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  let time = 0;
  let tick;
  let build = version;
  let reloads = 0;
  t.mock.method(Date, "now", () => time);
  t.mock.method(window, "setInterval", (callback) => { tick = callback; return 123456; });
  t.mock.method(window, "clearInterval", () => {});
  t.mock.method(globalThis, "fetch", async (path) => {
    assert.equal(path, "/api/build");
    return Response.json({ build });
  });
  const reload = () => { reloads++; };
  function Probe() { useAppUpdates(10, reload); return null; }
  render(React.createElement(Probe));
  time = 11000;
  await act(async () => tick());
  assert.equal(reloads, 0);
  build = "nieuwe-build";
  fireEvent.keyDown(window, { key: "1" });
  time = 20000;
  await act(async () => tick());
  assert.equal(reloads, 0);
  time = 21000;
  await act(async () => tick());
  assert.equal(reloads, 1);
});

function chooseAnotherWeek() {
  const start = weekStart(currentWeek());
  let date = new Date(start.getFullYear(), start.getMonth(), 15);
  if (weekForDate(date) === currentWeek()) date = new Date(start.getFullYear(), start.getMonth(), 1);
  fireEvent.click(screen.getByRole("button", { name: "Week" }));
  const day = document.querySelector(`[data-slot="calendar"] button[data-day="${date.toLocaleDateString()}"]`);
  assert.ok(day);
  fireEvent.click(day);
  return weekForDate(date);
}

test("de kalender kiest de juiste ISO-week rond de jaarwisseling", () => {
  assert.equal(weekForDate(new Date(2027, 0, 1)), "2026-W53");
  assert.equal(weekForDate(new Date(2027, 0, 4)), "2027-W01");
  const start = weekStart("2026-W53");
  assert.equal(start.getFullYear(), 2026);
  assert.equal(start.getMonth(), 11);
  assert.equal(start.getDate(), 28);
  assert.equal(adjacentWeek("1970-W01", -1), null);
  assert.equal(adjacentWeek("9999-W52", 1), null);
});

test("vraagt automatisch op bij tien cijfers en bij verandering van week of project", async () => {
  const requests = [];
  const props = {
    busy: false,
    language: "nl",
    collapsed: false,
    resetVersion: 0,
    canAutoFetch: true,
    project: "",
    onSubmit: (input) => requests.push(input),
    onInputChange: () => {},
  };
  const view = render(React.createElement(ScheduleForm, props));
  const student = screen.getByLabelText("Leerlingcode");
  fireEvent.change(student, { target: { value: "123456789" } });
  await wait(400);
  assert.equal(requests.length, 0);

  fireEvent.change(student, { target: { value: "123456789a" } });
  await wait(400);
  assert.equal(requests.length, 0);

  fireEvent.change(student, { target: { value: "1234567890" } });
  await waitFor(() => assert.equal(requests.length, 1));
  assert.equal(requests[0].student, "1234567890");

  const nextWeek = chooseAnotherWeek();
  await waitFor(() => assert.equal(requests.length, 2));
  assert.equal(requests[1].week, nextWeek);

  view.rerender(React.createElement(ScheduleForm, { ...props, project: "123" }));
  await waitFor(() => assert.equal(requests.length, 3));
  assert.equal(requests[2].project, "123");
});

test("een handmatige aanvraag annuleert de geplande automatische aanvraag", async () => {
  const requests = [];
  render(React.createElement(ScheduleForm, {
    busy: false,
    language: "nl",
    collapsed: false,
    canAutoFetch: true,
    project: "",
    onSubmit: (input) => requests.push(input),
    onInputChange: () => {},
  }));
  fireEvent.change(screen.getByLabelText("Leerlingcode"), { target: { value: "1234567890" } });
  fireEvent.click(screen.getByRole("button", { name: "Handmatig ophalen" }));
  await wait(400);
  assert.equal(requests.length, 1);
  fireEvent.change(screen.getByLabelText("Leerlingcode"), { target: { value: "leerling" } });
  fireEvent.click(screen.getByRole("button", { name: "Handmatig ophalen" }));
  assert.equal(requests.length, 2);
  assert.equal(requests[1].student, "leerling");
});

test("een verouderd rooster kan een nieuwer resultaat niet overschrijven", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    return new Promise((resolve) => requests.push({ signal: options.signal, resolve }));
  });
  render(React.createElement(App));
  const student = await screen.findByLabelText("Leerlingcode");
  fireEvent.change(student, { target: { value: "1234567890" } });
  await waitFor(() => assert.equal(requests.length, 1));

  fireEvent.change(student, { target: { value: "1234567891" } });
  assert.equal(requests[0].signal.aborted, true);
  await waitFor(() => assert.equal(requests.length, 2));
  const response = (subject) => Response.json({
    appointments: [{ start: 1797202800, end: 1797206400, subjects: [subject] }],
  });
  await act(async () => requests[1].resolve(response("Nieuw resultaat")));
  assert.ok(screen.getByText("Nieuw resultaat"));
  await act(async () => requests[0].resolve(response("Oud resultaat")));
  assert.ok(screen.getByText("Nieuw resultaat"));
  assert.equal(screen.queryByText("Oud resultaat"), null);
});

test("taalkeuze vertaalt ook bestaande fouten, bewaart invoer en wordt onthouden", async (t) => {
  let scheduleRequests = 0;
  mockAppFetch(t, async (path) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    scheduleRequests++;
    return Response.json({ error: "Fout", localized: { key: "scheduleNotFound" } }, { status: 400 });
  });
  const firstRender = render(React.createElement(App));
  const student = await screen.findByLabelText("Leerlingcode");
  assert.equal(document.title, "MerLet's Go!");
  assert.ok(screen.getByText("Scan je pas, check je rooster"));
  fireEvent.change(student, { target: { value: "1234567890" } });
  assert.match((await screen.findByRole("alert")).textContent, /rooster kan niet worden gevonden/);
  fireEvent.keyDown(within(screen.getByRole("contentinfo")).getByRole("button", { name: "Taal" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "English" }));
  assert.match(screen.getByRole("alert").textContent, /timetable could not be found/);
  assert.equal(screen.getByLabelText("Student code").value, "1234567890");
  assert.equal(document.documentElement.lang, "en");
  assert.equal(document.title, "MerLet's Go!");
  assert.ok(screen.getByText("Scan your card, check your timetable"));
  assert.equal(localStorage.getItem("merletsgo-language"), "en");
  await wait(400);
  assert.equal(scheduleRequests, 1);
  firstRender.unmount();
  render(React.createElement(App));
  assert.ok(await screen.findByLabelText("Student code"));
  assert.match(within(screen.getByRole("contentinfo")).getByRole("button", { name: "Language" }).textContent, /EN/);
});

test("afspraakdatums en statussen volgen de gekozen taal", () => {
  const appointments = [{ start: 1797202800, end: 1797206400, cancelled: true }];
  const view = render(React.createElement(AppointmentList, { language: "nl", appointments, loading: false, week: "2026-W51" }));
  assert.ok(screen.getByText("maandag 14 december"));
  assert.ok(screen.getByText("Uitgevallen"));
  view.rerender(React.createElement(AppointmentList, { language: "en", appointments, loading: false, week: "2026-W51" }));
  assert.ok(screen.getByText("Monday 14 December"));
  assert.ok(screen.getByText("Cancelled"));
  assert.ok(screen.getByText("1 appointment"));
});

test("de afsprakenlijst kan worden gesleept met een als muis herkend touchscreen", () => {
  const appointments = [{ start: 1797202800, end: 1797206400, subjects: ["Wiskunde"] }];
  render(React.createElement(AppointmentList, { language: "nl", appointments, loading: false, week: "2026-W50" }));
  const list = screen.getByRole("region", { name: "Roosterafspraken" });
  const captured = [];
  list.setPointerCapture = (id) => captured.push(id);
  const pointer = (type, options) => {
    const event = new window.MouseEvent(type, { bubbles: true, clientY: options.y, button: options.button ?? 0 });
    Object.defineProperties(event, {
      pointerId: { value: options.id ?? 1 },
      pointerType: { value: options.pointerType ?? "mouse" },
    });
    fireEvent(list, event);
  };

  list.scrollTop = 100;
  pointer("pointerdown", { y: 200 });
  pointer("pointermove", { y: 150 });
  assert.equal(list.scrollTop, 150);
  assert.deepEqual(captured, [1]);
  pointer("pointerup", { y: 150 });
  pointer("pointermove", { y: 100 });
  assert.equal(list.scrollTop, 150);

  pointer("pointerdown", { y: 200, pointerType: "touch" });
  pointer("pointermove", { y: 150, pointerType: "touch" });
  pointer("pointerdown", { y: 200, button: 2 });
  pointer("pointermove", { y: 150 });
  assert.equal(list.scrollTop, 150);
  assert.deepEqual(captured, [1]);
});

test("weekknoppen halen hetzelfde rooster op rond de jaarwisseling zonder dubbele aanvragen", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-01T10:00:00Z") });
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    requests.push(JSON.parse(options.body));
    return Response.json({ appointments: [{ start: 1797202800, end: 1797206400, locations: ["A101"] }] });
  });
  render(React.createElement(App));
  const student = await screen.findByLabelText("Leerlingcode");
  fireEvent.click(screen.getByText("Instellingen"));
  fireEvent.change(screen.getByLabelText("Project-ID"), { target: { value: "123" } });
  fireEvent.click(screen.getByText("Instellingen"));
  fireEvent.change(student, { target: { value: "1234567890" } });
  assert.ok(await screen.findByText("Lokaal: A101"));
  assert.equal(requests[0].week, "202653");
  assert.equal(screen.queryByLabelText("Leerlingcode"), null);
  assert.equal(screen.queryByRole("group", { name: "Leerlingnummer invoeren" }), null);
  assert.ok(screen.getByText(/1234567890 ·/));
  assert.ok(within(screen.getByRole("banner")).getByRole("button", { name: "Volgende leerling" }));
  assert.equal(within(screen.getByRole("region", { name: "Afspraken" })).queryByRole("button", { name: "Volgende leerling" }), null);

  fireEvent.click(screen.getByRole("button", { name: "Week terug" }));
  await waitFor(() => assert.equal(requests.length, 2));
  assert.equal(requests[1].week, "202652");
  await waitFor(() => assert.equal(screen.getByRole("button", { name: "Week verder" }).disabled, false));
  fireEvent.click(screen.getByRole("button", { name: "Week verder" }));
  await waitFor(() => assert.equal(requests.length, 3));
  assert.equal(requests[2].week, "202653");
  await waitFor(() => assert.equal(screen.getByRole("button", { name: "Week verder" }).disabled, false));
  fireEvent.click(screen.getByRole("button", { name: "Week verder" }));
  await waitFor(() => assert.equal(requests.length, 4));
  assert.equal(requests[3].week, "202701");
  assert.ok(requests.every((input) => input.student === "1234567890" && input.project === "123"));
  await wait(400);
  assert.equal(requests.length, 4);
});

test("weekknoppen werken ook voor handmatig opgehaalde leerlingcodes", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    requests.push(JSON.parse(options.body));
    return Response.json({ appointments: [] });
  });
  render(React.createElement(App));
  fireEvent.change(await screen.findByLabelText("Leerlingcode"), { target: { value: "leerling" } });
  fireEvent.click(screen.getByRole("button", { name: "Handmatig ophalen" }));
  fireEvent.click(await screen.findByRole("button", { name: "Week verder" }));
  await waitFor(() => assert.equal(requests.length, 2));
  assert.equal(requests[1].student, "leerling");
  assert.notEqual(requests[1].week, requests[0].week);
  await wait(400);
  assert.equal(requests.length, 2);
});

test("na een mislukte weekwissel kan de leerling terug naar het vorige rooster", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    requests.push(JSON.parse(options.body));
    if (requests.length === 2) {
      return Response.json({ localized: { key: "scheduleNotFound" } }, { status: 400 });
    }
    return Response.json({ appointments: [{ start: 1797202800, end: 1797206400, locations: ["A101"] }] });
  });
  render(React.createElement(App));
  fireEvent.change(await screen.findByLabelText("Leerlingcode"), { target: { value: "1234567890" } });
  await screen.findByText("Lokaal: A101");
  fireEvent.click(screen.getByRole("button", { name: "Week verder" }));
  assert.match((await screen.findByRole("alert")).textContent, /rooster kan niet worden gevonden/);
  assert.equal(screen.queryByText("Lokaal: A101"), null);
  fireEvent.click(screen.getByRole("button", { name: "Week terug" }));
  await screen.findByText("Lokaal: A101");
  assert.equal(requests.length, 3);
  assert.equal(requests[2].week, requests[0].week);
});

test("springt naar de huidige les of de volgende niet-uitgevallen les, alleen in de huidige week", (t) => {
  const now = Date.parse("2026-12-14T10:00:00Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  t.mock.method(dom.window.HTMLElement.prototype, "getBoundingClientRect", function () {
    return { top: this.tagName === "ARTICLE" ? 500 : 100 };
  });
  const seconds = now / 1000;
  const appointments = [
    { start: seconds - 7200, end: seconds - 3600, subjects: ["Vorige"], locations: ["A1"] },
    { start: seconds - 1200, end: seconds + 1200, subjects: ["Huidig"], locations: ["B2"] },
    { start: seconds + 1800, end: seconds + 3600, subjects: ["Volgende"], locations: ["C3"] },
  ];
  const view = render(React.createElement(AppointmentList, { language: "nl", appointments, loading: false, week: "2026-W51" }));
  assert.match(screen.getByText("Nu").closest("article").textContent, /Huidig/);
  assert.equal(screen.getByRole("region", { name: "Roosterafspraken" }).scrollTop, 356);

  const cancelledCurrent = appointments.map((item) => item.subjects[0] === "Huidig" ? { ...item, cancelled: true } : item);
  view.rerender(React.createElement(AppointmentList, { language: "nl", appointments: cancelledCurrent, loading: false, week: "2026-W51" }));
  assert.match(screen.getByText("Hierna").closest("article").textContent, /Volgende/);
  view.rerender(React.createElement(AppointmentList, { language: "nl", appointments: cancelledCurrent, loading: false, week: "2026-W50" }));
  assert.equal(screen.queryByText("Hierna"), null);
  assert.equal(screen.getByRole("region", { name: "Roosterafspraken" }).scrollTop, 0);
});

test("een toetsenbordscanner zoekt ook zonder invoerfocus en kan dezelfde pas opnieuw scannen", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    requests.push(JSON.parse(options.body));
    return Response.json({ appointments: [] });
  });
  render(React.createElement(App));
  const keyButton = await screen.findByRole("button", { name: "1" });
  keyButton.focus();
  for (const key of "1234567890") fireEvent.keyDown(keyButton, { key });
  assert.equal(fireEvent.keyDown(keyButton, { key: "Enter" }), false);
  await waitFor(() => assert.equal(requests.length, 1));
  assert.equal(requests[0].student, "1234567890");
  const previous = await screen.findByRole("button", { name: "Week terug" });
  previous.focus();
  for (const key of "1234567890") fireEvent.keyDown(previous, { key });
  assert.equal(fireEvent.keyDown(previous, { key: "Enter" }), false);
  await waitFor(() => assert.equal(requests.length, 2));
  assert.equal(requests[1].student, "1234567890");
  assert.equal(requests[1].week, requests[0].week);
  await wait(400);
  assert.equal(requests.length, 2);
});

test("touch-toetsenbord zoekt automatisch na tien cijfers en kan cijfers verwijderen", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    requests.push(JSON.parse(options.body));
    return Response.json({ appointments: [] });
  });
  render(React.createElement(App));
  const student = await screen.findByLabelText("Leerlingcode");
  assert.equal(screen.queryByRole("region", { name: "Afspraken" }), null);
  const keypad = screen.getByRole("group", { name: "Leerlingnummer invoeren" });
  fireEvent.click(within(keypad).getByRole("button", { name: "1" }));
  fireEvent.click(within(keypad).getByRole("button", { name: "2" }));
  fireEvent.click(within(keypad).getByRole("button", { name: "Laatste cijfer verwijderen" }));
  assert.equal(student.value, "1");
  const clear = within(keypad).getByRole("button", { name: "Wissen" });
  clear.focus();
  fireEvent.click(clear);
  assert.equal(student.value, "");
  assert.equal(document.activeElement, student);
  for (const digit of "123456789") fireEvent.click(within(keypad).getByRole("button", { name: digit }));
  await wait(400);
  assert.equal(requests.length, 0);
  fireEvent.click(within(keypad).getByRole("button", { name: "0" }));
  await waitFor(() => assert.equal(requests.length, 1));
  assert.equal(requests[0].student, "1234567890");
  assert.ok(await screen.findByRole("region", { name: "Afspraken" }));
});

test("scanneropvang laat bewerkingen in andere invoervelden ongemoeid", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    requests.push(JSON.parse(options.body));
    return Response.json({ appointments: [] });
  });
  render(React.createElement(App));
  await screen.findByLabelText("Leerlingcode");
  fireEvent.click(screen.getByText("Instellingen"));
  const project = screen.getByLabelText("Project-ID");
  project.focus();
  for (const key of "1234567890") assert.equal(fireEvent.keyDown(project, { key }), true);
  await wait(400);
  assert.equal(requests.length, 0);
});

test("het roosterproject staat in de footer en een wijziging ververst het rooster", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    requests.push(JSON.parse(options.body));
    return Response.json({ appointments: [] });
  });
  render(React.createElement(App));
  fireEvent.change(await screen.findByLabelText("Leerlingcode"), { target: { value: "1234567890" } });
  await waitFor(() => assert.equal(requests.length, 1));
  const footer = screen.getByRole("contentinfo");
  fireEvent.click(within(footer).getByText("Instellingen"));
  const project = within(footer).getByLabelText("Project-ID");
  project.focus();
  fireEvent.change(project, { target: { value: "456" } });
  assert.equal(document.activeElement, project);
  await waitFor(() => assert.equal(requests.length, 2));
  assert.equal(requests[1].project, "456");
});

test("verbergt alleen de verwachte 403 voor persoonlijke roosterprojecten", async (t) => {
  const warnings = [];
  t.mock.method(console, "warn", (message) => warnings.push(message));
  mockAppFetch(t, async (path) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    assert.equal(path, "/api/projects");
    return Response.json({ localized: { key: "zermeloHttpDetails", params: { status: 403, details: "Alleen partners" } } }, { status: 400 });
  });
  render(React.createElement(App));
  await waitFor(() => assert.equal(warnings.length, 1));
  fireEvent.click(screen.getByText("Instellingen"));
  assert.ok(screen.getByLabelText("Project-ID"));
  assert.equal(screen.queryByText(/Projecten konden niet worden opgehaald/), null);
});

test("meldt onverwachte fouten bij het ophalen van projecten", async (t) => {
  mockAppFetch(t, async (path) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    assert.equal(path, "/api/projects");
    return Response.json({ localized: { key: "zermeloHttp", params: { status: 500 } } }, { status: 400 });
  });
  render(React.createElement(App));
  fireEvent.click(await screen.findByText("Instellingen"));
  assert.ok(await screen.findByText(/Projecten konden niet worden opgehaald: Zermelo gaf HTTP 500/));
});

test("een ongeldig project wordt gemeld bij handmatig ophalen", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    requests.push(JSON.parse(options.body));
    return Response.json({ appointments: [] });
  });
  render(React.createElement(App));
  const student = await screen.findByLabelText("Leerlingcode");
  fireEvent.click(screen.getByText("Instellingen"));
  fireEvent.change(screen.getByLabelText("Project-ID"), { target: { value: "ongeldig" } });
  fireEvent.change(student, { target: { value: "1234567890" } });
  fireEvent.click(screen.getByRole("button", { name: "Handmatig ophalen" }));
  assert.match(screen.getByRole("alert").textContent, /project-ID moet een getal zijn/);
  assert.equal(requests.length, 0);
});

test("een scan zonder enter wordt verwerkt, maar langere scans worden geweigerd", async () => {
  const requests = [];
  render(React.createElement(ScheduleForm, {
    language: "nl",
    collapsed: false,
    busy: false,
    canAutoFetch: true,
    project: "",
    onSubmit: (input) => requests.push(input),
    onInputChange: () => {},
  }));
  for (const key of "1234567890") fireEvent.keyDown(document.body, { key });
  await waitFor(() => assert.equal(requests.length, 1));
  assert.equal(requests[0].student, "1234567890");

  for (const key of "1234567890123") fireEvent.keyDown(document.body, { key });
  fireEvent.keyDown(document.body, { key: "Enter" });
  assert.match(screen.getByRole("alert").textContent, /10 cijfers/);
  await wait(400);
  assert.equal(requests.length, 1);
});

test("na een mislukte aanvraag wordt de leerlingcode geselecteerd voor een nieuwe scan", async (t) => {
  let respond;
  mockAppFetch(t, async (path) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    return new Promise((resolve) => { respond = resolve; });
  });
  render(React.createElement(App));
  const student = await screen.findByLabelText("Leerlingcode");
  student.focus();
  fireEvent.change(student, { target: { value: "1234567890" } });
  await waitFor(() => assert.equal(typeof respond, "function"));
  await act(async () => respond(Response.json({ localized: { key: "scheduleNotFound" } }, { status: 400 })));
  assert.ok(await screen.findByRole("alert"));
  assert.equal(student.selectionStart, 0);
  assert.equal(student.selectionEnd, 10);
});

test("volgende leerling wist het rooster en de invoer, maar behoudt het roosterproject", async (t) => {
  const requests = [];
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    requests.push(JSON.parse(options.body));
    return Response.json({ appointments: [{ start: 1797202800, end: 1797206400, locations: ["A101"] }] });
  });
  render(React.createElement(App));
  const student = await screen.findByLabelText("Leerlingcode");
  assert.equal(document.activeElement, student);
  fireEvent.click(screen.getByText("Instellingen"));
  fireEvent.change(screen.getByLabelText("Project-ID"), { target: { value: "123" } });
  fireEvent.click(screen.getByText("Instellingen"));
  chooseAnotherWeek();
  fireEvent.change(student, { target: { value: "1234567890" } });
  await screen.findByText("Lokaal: A101");
  fireEvent.click(screen.getByRole("button", { name: "Volgende leerling" }));
  assert.equal(screen.getByLabelText("Leerlingcode").value, "");
  assert.equal(document.activeElement, screen.getByLabelText("Leerlingcode"));
  assert.match(screen.getByRole("button", { name: "Week" }).textContent, new RegExp(`Week ${currentWeek().slice(-2)}`));
  fireEvent.click(screen.getByText("Instellingen"));
  assert.equal(screen.getByLabelText("Project-ID").value, "123");
  fireEvent.click(screen.getByText("Instellingen"));
  assert.equal(screen.queryByText("Lokaal: A101"), null);
  assert.equal(screen.queryByText(/1234567890/), null);
  await wait(400);
  assert.equal(requests.length, 1);
  fireEvent.change(screen.getByLabelText("Leerlingcode"), { target: { value: "9876543210" } });
  await waitFor(() => assert.equal(requests.length, 2));
  assert.equal(requests[1].student, "9876543210");
  assert.equal(requests[1].project, "123");
});

test("na 10 seconden inactiviteit sluit het rooster, met opnieuw tellen bij aanraken", async (t) => {
  const originalSetTimeout = window.setTimeout.bind(window);
  const originalClearTimeout = window.clearTimeout.bind(window);
  const timers = new Map();
  let time = 0;
  let nextId = 1000000;
  t.mock.method(window, "setTimeout", (callback, delay, ...args) => {
    if (delay !== 10000) return originalSetTimeout(callback, delay, ...args);
    const id = nextId++;
    timers.set(id, { callback, due: time + delay });
    return id;
  });
  t.mock.method(window, "clearTimeout", (id) => {
    if (id >= 1000000) timers.delete(id);
    else originalClearTimeout(id);
  });
  function advance(ms) {
    time += ms;
    for (const [id, timer] of timers) {
      if (timer.due <= time) {
        timers.delete(id);
        timer.callback();
      }
    }
  }
  mockAppFetch(t, async (path) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    return Response.json({ appointments: [{ start: 1797202800, end: 1797206400, locations: ["A101"] }] });
  });
  render(React.createElement(App));
  fireEvent.change(await screen.findByLabelText("Leerlingcode"), { target: { value: "1234567890" } });
  await screen.findByText("Lokaal: A101");
  assert.equal(timers.size, 1);
  advance(9999);
  assert.ok(screen.getByText("Lokaal: A101"));
  fireEvent.pointerDown(screen.getByRole("button", { name: "Week verder" }));
  advance(9999);
  assert.ok(screen.getByText("Lokaal: A101"));
  await act(async () => advance(1));
  assert.equal(screen.queryByText("Lokaal: A101"), null);
  assert.equal(screen.getByLabelText("Leerlingcode").value, "");
  assert.equal(document.activeElement, screen.getByLabelText("Leerlingcode"));
  assert.equal(timers.size, 0);
});

test("de ingestelde wachttijd bepaalt wanneer het rooster sluit", async (t) => {
  const originalSetTimeout = window.setTimeout.bind(window);
  const originalClearTimeout = window.clearTimeout.bind(window);
  let reset;
  t.mock.method(window, "setTimeout", (callback, delay, ...args) => {
    if (delay === 12000) { reset = callback; return 1000000; }
    return originalSetTimeout(callback, delay, ...args);
  });
  t.mock.method(window, "clearTimeout", (id) => {
    if (id !== 1000000) originalClearTimeout(id);
  });
  mockAppFetch(t, async (path) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    if (path === "/api/schedule") return Response.json({ appointments: [{ start: 1797202800, end: 1797206400, locations: ["A101"] }] });
    throw new Error(`Onverwacht verzoek: ${path}`);
  }, { language: "nl", inactivitySeconds: 12, project: "", selectedProject: "" });
  render(React.createElement(App));
  fireEvent.change(await screen.findByLabelText("Leerlingcode"), { target: { value: "1234567890" } });
  await screen.findByText("Lokaal: A101");
  assert.equal(typeof reset, "function");
  await act(async () => reset());
  assert.equal(screen.queryByText("Lokaal: A101"), null);
});

test("herstelt verloren focus zonder andere invoervelden te onderbreken", async (t) => {
  let pageHasFocus = false;
  t.mock.method(document, "hasFocus", () => pageHasFocus);
  render(React.createElement(ScheduleForm, {
    language: "nl",
    collapsed: false,
    resetVersion: 0,
    busy: false,
    canAutoFetch: true,
    project: "",
    onSubmit: () => {},
    onInputChange: () => {},
  }));
  const student = screen.getByLabelText("Leerlingcode");
  student.blur();
  await wait(20);
  assert.ok(document.activeElement !== student);

  pageHasFocus = true;
  fireEvent(window, new dom.window.Event("focus"));
  assert.ok(document.activeElement === student, "vensterfocus herstelt de leerlingcodefocus");

  const week = screen.getByLabelText("Week");
  week.focus();
  fireEvent(window, new dom.window.Event("focus"));
  assert.ok(document.activeElement === week, "de weekkeuze behoudt focus");

  student.focus();
  student.blur();
  await waitFor(() => assert.ok(document.activeElement === student, "focusverlies herstelt de leerlingcodefocus"));
});

test("volgende leerling breekt een lopende aanvraag af en negeert het late antwoord", async (t) => {
  let pending;
  mockAppFetch(t, async (path, options) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    return new Promise((resolve) => { pending = { resolve, signal: options.signal }; });
  });
  render(React.createElement(App));
  fireEvent.change(await screen.findByLabelText("Leerlingcode"), { target: { value: "1234567890" } });
  await waitFor(() => assert.ok(pending));
  fireEvent.click(screen.getByRole("button", { name: "Volgende leerling" }));
  assert.equal(pending.signal.aborted, true);
  await act(async () => pending.resolve(Response.json({
    appointments: [{ start: 1797202800, end: 1797206400, subjects: ["Oud rooster"] }],
  })));
  assert.equal(screen.queryByText("Oud rooster"), null);
  assert.equal(screen.getByLabelText("Leerlingcode").value, "");
});

test("een mislukte roosteropvraag gaat ook terug naar de invoer na inactiviteit", async (t) => {
  const originalSetTimeout = window.setTimeout.bind(window);
  const originalClearTimeout = window.clearTimeout.bind(window);
  let reset;
  t.mock.method(window, "setTimeout", (callback, delay, ...args) => {
    if (delay === 10000) { reset = callback; return 1000000; }
    return originalSetTimeout(callback, delay, ...args);
  });
  t.mock.method(window, "clearTimeout", (id) => {
    if (id !== 1000000) originalClearTimeout(id);
  });
  mockAppFetch(t, async (path) => {
    if (path === "/api/status") return Response.json({ connected: true, portal: "voorbeeld" });
    if (path === "/api/projects") return Response.json({ projects: [] });
    assert.equal(path, "/api/schedule");
    return Response.json({ localized: { key: "scheduleNotFound" } }, { status: 400 });
  });
  render(React.createElement(App));
  fireEvent.change(await screen.findByLabelText("Leerlingcode"), { target: { value: "1234567890" } });
  assert.ok(await screen.findByRole("alert"));
  assert.ok(screen.getByRole("button", { name: "Volgende leerling" }));
  assert.equal(typeof reset, "function");
  await act(async () => reset());
  assert.equal(screen.queryByRole("alert"), null);
  assert.equal(screen.getByLabelText("Leerlingcode").value, "");
});
