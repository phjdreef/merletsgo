import { isRecord, isSettings } from "../../shared/types.js";
import { isLocalizedMessage, LocalizedError } from "../../shared/i18n.js";
import { isAppointment } from "../../shared/appointment.js";
import type { Appointment, Project, ScheduleInput, Settings } from "../../shared/types.js";

async function post(path: string, input: object = {}, signal?: AbortSignal): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      ...(signal && { signal }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new LocalizedError("localServerUnreachable");
  }
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new LocalizedError("invalidServerResponse");
  }
  if (!isRecord(result)) throw new LocalizedError("invalidServerResponse");
  if (!response.ok) {
    if (isLocalizedMessage(result.localized)) throw new LocalizedError(result.localized.key, result.localized.params);
    if (typeof result.error === "string") throw new Error(result.error);
    throw new LocalizedError("requestFailed", { status: response.status });
  }
  return result;
}

function isProject(value: unknown): value is Project {
  return isRecord(value) && (typeof value.id === "string" || typeof value.id === "number") &&
    (value.year === undefined || typeof value.year === "string" || typeof value.year === "number") &&
    (value.school === undefined || typeof value.school === "string");
}

export async function getStatus(): Promise<{ connected: boolean; portal?: string }> {
  const result = await post("status");
  if (typeof result.connected !== "boolean" ||
      (result.connected && typeof result.portal !== "string")) {
    throw new LocalizedError("invalidConnectionStatus");
  }
  return { connected: result.connected, ...(typeof result.portal === "string" && { portal: result.portal }) };
}

export async function getSettings(): Promise<Settings | null> {
  const result = await post("settings");
  if (result.settings !== null && !isSettings(result.settings)) throw new LocalizedError("invalidServerResponse");
  return result.settings;
}

export async function getBuild(): Promise<string> {
  const result = await post("build");
  if (typeof result.build !== "string" || !result.build) throw new LocalizedError("invalidServerResponse");
  return result.build;
}

export async function saveSettings(settings: Settings): Promise<void> {
  const result = await post("settings/save", settings);
  if (!isSettings(result.settings)) throw new LocalizedError("invalidServerResponse");
}

export async function connect(portal: string, code: string): Promise<string> {
  const result = await post("connect", { portal, code });
  if (typeof result.portal !== "string") throw new LocalizedError("invalidPortalResponse");
  return result.portal;
}

export async function disconnect(): Promise<void> {
  await post("disconnect");
}

export async function getProjects(): Promise<Project[]> {
  const result = await post("projects");
  if (!Array.isArray(result.projects) || !result.projects.every(isProject)) {
    throw new LocalizedError("invalidProjectList");
  }
  return result.projects;
}

export async function getSchedule(input: ScheduleInput, signal?: AbortSignal): Promise<Appointment[]> {
  const result = await post("schedule", { ...input, week: input.week.replace("-W", "") }, signal);
  if (!Array.isArray(result.appointments) || !result.appointments.every(isAppointment)) {
    throw new LocalizedError("invalidScheduleData");
  }
  return result.appointments;
}
