const $ = (selector) => document.querySelector(selector);
const message = $("#message");
const connectForm = $("#connect-form");
const scheduleForm = $("#schedule-form");
const results = $("#results");
const projects = $("#projects");

async function api(path, data = {}) {
  const response = await fetch(`/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Verzoek mislukt (${response.status}).`);
  return result;
}

function showError(error) {
  message.textContent = error.message || "Er is een fout opgetreden.";
  message.hidden = false;
}

function clearError() {
  message.hidden = true;
  message.textContent = "";
}

function setConnected(connected, portal) {
  $("#connect-section").hidden = connected;
  $("#schedule-section").hidden = !connected;
  $("#connection-status").textContent = connected ? "Verbonden" : "Niet verbonden";
  $("#portal-name").textContent = connected ? `${portal}.zportal.nl` : "";
}

function currentWeek() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  const date = new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const year = date.getUTCFullYear();
  const week = Math.ceil(((date - new Date(Date.UTC(year, 0, 1))) / 86400000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function renderAppointments(appointments) {
  results.replaceChildren();
  if (!appointments.length) {
    results.append(element("p", "Geen afspraken gevonden voor deze week.", "muted"));
    return;
  }
  const dayFormat = new Intl.DateTimeFormat("nl-NL", {
    timeZone: "Europe/Amsterdam", weekday: "long", day: "numeric", month: "long",
  });
  const timeFormat = new Intl.DateTimeFormat("nl-NL", {
    timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit",
  });
  let lastDay = "";
  let dayNode;
  for (const appointment of [...appointments].sort((a, b) => a.start - b.start)) {
    if (!Number.isFinite(appointment.start) || !Number.isFinite(appointment.end)) {
      throw new Error("Een afspraak bevat een ongeldige begintijd of eindtijd.");
    }
    const start = new Date(appointment.start * 1000);
    const end = new Date(appointment.end * 1000);
    const day = dayFormat.format(start);
    if (day !== lastDay) {
      dayNode = element("div", "", "day");
      dayNode.append(element("h3", day));
      results.append(dayNode);
      lastDay = day;
    }
    const card = element("article", "", `appointment${appointment.cancelled ? " cancelled" : ""}`);
    card.append(element("div", `${timeFormat.format(start)} – ${timeFormat.format(end)}`, "time"));
    const details = element("div", "");
    details.append(element("h4", appointment.subjects?.join(", ") || appointment.content || "Afspraak"));
    const description = [appointment.locations?.join(", "), appointment.teachers?.join(", "), appointment.groups?.join(", ")].filter(Boolean).join(" · ");
    if (description) details.append(element("p", description));
    if (appointment.cancelled) details.append(element("span", "Uitgevallen", "tag"));
    if (appointment.optional) details.append(element("p", "Optionele les"));
    if (appointment.changeDescription) details.append(element("p", appointment.changeDescription));
    if (appointment.content && appointment.subjects?.length) details.append(element("p", appointment.content));
    card.append(details);
    dayNode.append(card);
  }
}

async function loadProjects() {
  projects.replaceChildren(new Option("Zelf invoeren / geen", ""));
  $("#project-message").textContent = "Roosterprojecten ophalen...";
  try {
    const data = await api("projects");
    for (const project of data.projects) {
      projects.add(new Option(`${project.school || "School"} · ${project.year || "jaar onbekend"} · ${project.id}`, String(project.id)));
    }
    $("#project-message").textContent = data.projects.length ? "Selecteer een project of vul zelf een ID in." : "Geen roosterprojecten beschikbaar; vul zo nodig een ID in.";
  } catch (error) {
    $("#project-message").textContent = `Projecten konden niet worden opgehaald: ${error.message} Vul zo nodig zelf een project-ID in.`;
  }
}

connectForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const button = connectForm.querySelector("button");
  button.disabled = true;
  try {
    const data = await api("connect", Object.fromEntries(new FormData(connectForm)));
    connectForm.reset();
    setConnected(true, data.portal);
    await loadProjects();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
});

projects.addEventListener("change", () => { scheduleForm.elements.project.value = projects.value; });
scheduleForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  results.replaceChildren(element("p", "Rooster ophalen...", "muted"));
  const button = scheduleForm.querySelector("button");
  button.disabled = true;
  try {
    const input = Object.fromEntries(new FormData(scheduleForm));
    input.week = input.week.replace("-W", "");
    const data = await api("schedule", input);
    renderAppointments(data.appointments);
  } catch (error) {
    results.replaceChildren(element("p", "Rooster niet beschikbaar.", "muted"));
    showError(error);
  } finally {
    button.disabled = false;
  }
});

$("#disconnect").addEventListener("click", async () => {
  clearError();
  try {
    await api("disconnect");
    scheduleForm.reset();
    scheduleForm.elements.week.value = currentWeek();
    results.replaceChildren(element("p", "Vraag een rooster op om afspraken te zien.", "muted"));
    setConnected(false);
  } catch (error) {
    showError(error);
  }
});

scheduleForm.elements.week.value = currentWeek();
try {
  const status = await api("status");
  setConnected(status.connected, status.portal);
  if (status.connected) await loadProjects();
} catch (error) {
  showError(error);
}
