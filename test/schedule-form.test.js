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
const { useScheduleSpeech } = await vite.ssrLoadModule("/src/client/lib/useScheduleSpeech.ts");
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

function todayAtNoonUtc() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), 12);
}

function mockSpeech(t, utterances) {
  const speechDescriptor = Object.getOwnPropertyDescriptor(window, "speechSynthesis");
  const utteranceDescriptor = Object.getOwnPropertyDescriptor(window, "SpeechSynthesisUtterance");
  class FakeUtterance {
    constructor(text) { this.text = text; }
  }
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: { speak: (utterance) => utterances.push(utterance) },
  });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: FakeUtterance });
  t.after(() => {
    if (speechDescriptor) Object.defineProperty(window, "speechSynthesis", speechDescriptor);
    else delete window.speechSynthesis;
    if (utteranceDescriptor) Object.defineProperty(window, "SpeechSynthesisUtterance", utteranceDescriptor);
    else delete window.SpeechSynthesisUtterance;
  });
}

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

test("spreekt vijf minuten voor lessen het lokaal uit, wisselt teksten af en herhaalt niet", (t) => {
  let now = todayAtNoonUtc();
  const start = now / 1000 + 600;
  let pending;
  const utterances = [];
  t.mock.method(Date, "now", () => now);
  t.mock.method(window, "setTimeout", (callback, delay) => {
    pending = { callback, delay };
    return 1;
  });
  t.mock.method(window, "clearTimeout", () => {});
  mockSpeech(t, utterances);
  function Probe(props) { useScheduleSpeech(props); return null; }

  const props = {
    appointments: [
      { id: 1, start, end: start + 600, locations: ["B102"] },
      { id: 2, start: start + 1200, end: start + 1800, locations: ["C204"] },
    ],
    week: currentWeek(),
    language: "nl",
    reminderMinutes: 5,
  };
  const view = render(React.createElement(Probe, props));
  assert.equal(pending.delay, 5 * 60 * 1000);
  now += pending.delay;
  act(() => pending.callback());
  assert.equal(utterances.length, 1);
  assert.equal(utterances[0].lang, "nl-NL");
  assert.match(utterances[0].text, /5 minuten/);
  assert.match(utterances[0].text, /B102/);

  now += pending.delay;
  act(() => pending.callback());
  now += pending.delay;
  act(() => pending.callback());
  assert.equal(utterances.length, 2);
  assert.match(utterances[1].text, /C204/);
  assert.notEqual(utterances[1].text, utterances[0].text);
  view.rerender(React.createElement(Probe, { ...props, language: "en" }));
  assert.equal(utterances.length, 2);
  view.unmount();
});

test("spreekt na de laatste afspraak een thuismelding uit", (t) => {
  const now = todayAtNoonUtc();
  const end = now / 1000 - 60;
  const utterances = [];
  t.mock.method(Date, "now", () => now);
  mockSpeech(t, utterances);
  function Probe(props) { useScheduleSpeech(props); return null; }

  render(React.createElement(Probe, {
    appointments: [{ id: 1, start: end - 3600, end }],
    week: currentWeek(),
    language: "nl",
    reminderMinutes: 5,
  }));
  assert.equal(utterances.length, 1);
  assert.match(utterances[0].text, /Gelukkig|Lekker naar huis|Geen lessen meer/);
});

test("respecteert de ingestelde waarschuwingstijd en maakt lokaalnamen leesbaar", (t) => {
  let now = todayAtNoonUtc();
  const start = now / 1000 + 15 * 60;
  const utterances = [];
  let pending;
  t.mock.method(Date, "now", () => now);
  t.mock.method(window, "setTimeout", (callback, delay) => { pending = { callback, delay }; return 1; });
  t.mock.method(window, "clearTimeout", () => {});
  mockSpeech(t, utterances);
  function Probe(props) { useScheduleSpeech(props); return null; }
  const props = {
    appointments: [{ id: 1, start, end: start + 3600, locations: [" C_202! ", "B-1/2", "___"] }],
    week: currentWeek(), language: "nl", reminderMinutes: 10,
  };
  const view = render(React.createElement(Probe, props));
  assert.equal(pending.delay, 5 * 60 * 1000);
  assert.equal(utterances.length, 0);
  view.rerender(React.createElement(Probe, { ...props, reminderMinutes: 12 }));
  assert.equal(pending.delay, 3 * 60 * 1000);
  now += pending.delay;
  act(() => pending.callback());
  assert.equal(utterances.length, 1);
  assert.match(utterances[0].text, /C 202, B-1\/2/);
  assert.doesNotMatch(utterances[0].text, /_|C 202!/);
});

test("toont opgeschoonde lokalen en meldt ontbrekende locaties", () => {
  render(React.createElement(AppointmentList, {
    language: "nl", loading: false, week: "2026-W51", reminderMinutes: 5,
    appointments: [
      { start: 1797202800, end: 1797206400, locations: ["Étage_A-1/2!", "___"] },
      { start: 1797210000, end: 1797213600, locations: ["___"] },
    ],
  }));
  assert.ok(screen.getByText("Lokaal: Étage A-1/2"));
  assert.ok(screen.getByText("Lokaal: Onbekend"));
});

test("een nieuwe appbuild wordt pas na inactiviteit geladen", async (t) => {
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
  function Probe() { useAppUpdates(10, () => { reloads++; }); return null; }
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

test("ScheduleForm haalt automatisch op bij tien cijfers en verandering van week of project", async () => {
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

test("afspraakdatums en statussen volgen de taal van AppointmentList", () => {
  const appointments = [{ start: 1797202800, end: 1797206400, cancelled: true }];
  const view = render(React.createElement(AppointmentList, {
    language: "nl", appointments, loading: false, week: "2026-W51", reminderMinutes: 5,
  }));
  assert.ok(screen.getByText("maandag 14 december"));
  assert.ok(screen.getByText("Uitgevallen"));
  view.rerender(React.createElement(AppointmentList, {
    language: "en", appointments, loading: false, week: "2026-W51", reminderMinutes: 5,
  }));
  assert.ok(screen.getByText("Monday 14 December"));
  assert.ok(screen.getByText("Cancelled"));
  assert.ok(screen.getByText("1 appointment"));
});

test("de afsprakenlijst ondersteunt slepen met een als muis herkend touchscreen", () => {
  const appointments = [{ start: 1797202800, end: 1797206400, subjects: ["Wiskunde"] }];
  render(React.createElement(AppointmentList, { language: "nl", appointments, loading: false, week: "2026-W50", reminderMinutes: 5 }));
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

test("AppointmentList markeert de huidige of volgende niet-uitgevallen afspraak", (t) => {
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
  const view = render(React.createElement(AppointmentList, {
    language: "nl", appointments, loading: false, week: "2026-W51", reminderMinutes: 5,
  }));
  assert.match(screen.getByText("Nu").closest("article").textContent, /Huidig/);
  assert.equal(screen.getByRole("region", { name: "Roosterafspraken" }).scrollTop, 356);

  const cancelledCurrent = appointments.map((item) =>
    item.subjects[0] === "Huidig" ? { ...item, cancelled: true } : item);
  view.rerender(React.createElement(AppointmentList, {
    language: "nl", appointments: cancelledCurrent, loading: false, week: "2026-W51", reminderMinutes: 5,
  }));
  assert.match(screen.getByText("Hierna").closest("article").textContent, /Volgende/);
  view.rerender(React.createElement(AppointmentList, {
    language: "nl", appointments: cancelledCurrent, loading: false, week: "2026-W50", reminderMinutes: 5,
  }));
  assert.equal(screen.queryByText("Hierna"), null);
  assert.equal(screen.getByRole("region", { name: "Roosterafspraken" }).scrollTop, 0);
});

test("ScheduleForm verwerkt een scan zonder Enter en weigert langere scans", async () => {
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
