import { isRecord } from "../shared/types.js";
import { LocalizedError } from "../shared/i18n.js";
import type { MessageKey, MessageParams } from "../shared/i18n.js";
import type { Connection, Project } from "../shared/types.js";

type Fetcher = (url: URL, options: RequestInit) => Promise<Response>;
type Input = { student?: unknown; week?: unknown; project?: unknown };
const PORTAL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const amsterdamTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Amsterdam",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

class ZermeloHttpError extends LocalizedError {
  status: number;
  constructor(status: number, key: MessageKey, params: MessageParams) {
    super(key, params);
    this.status = status;
  }
}

export function portalUrl(name: unknown): string {
  const portal = typeof name === "string" ? name.trim().toLowerCase() : "";
  if (!PORTAL.test(portal)) throw new LocalizedError("invalidPortal");
  return `https://${portal}.zportal.nl`;
}

export function validWeek(week: unknown): week is string {
  if (typeof week !== "string" || !/^\d{6}$/.test(week)) return false;
  const year = Number(week.slice(0, 4));
  const number = Number(week.slice(4));
  if (year < 1970 || number < 1 || number > 53) return false;
  const jan1 = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  const dec31 = new Date(Date.UTC(year, 11, 31)).getUTCDay();
  return number <= 52 || jan1 === 4 || (jan1 === 3 && dec31 === 4);
}

async function request(base: string, path: string, { token, params, method = "GET", fetcher = fetch }: {
  token?: string; params?: Record<string, string>; method?: string; fetcher?: Fetcher;
} = {}): Promise<unknown> {
  const url = new URL(`/api/${path}`, base);
  if (params) url.search = new URLSearchParams(params).toString();
  let response;
  try {
    response = await fetcher(url, {
      method,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new LocalizedError("zermeloUnreachable");
  }
  if (!response.ok) {
    if (method === "GET") {
      let errorResponse: unknown;
      try {
        errorResponse = await response.json();
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
      const errorBody = isRecord(errorResponse) && isRecord(errorResponse.response) ? errorResponse.response : {};
      const details = [errorBody.message, errorBody.details]
        .filter((value): value is string => typeof value === "string" && !!value.trim())
        .map((value) => {
          const redacted = token ? value.replaceAll(token, "[token verborgen]") : value;
          return redacted.replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, 500);
        });
      if (details.length) throw new ZermeloHttpError(response.status, "zermeloHttpDetails", { status: response.status, details: details.join(" ") });
    }
    throw new ZermeloHttpError(response.status, "zermeloHttp", { status: response.status });
  }
  try {
    return await response.json();
  } catch {
    throw new LocalizedError("invalidZermeloResponse");
  }
}

export async function exchangeCode(portal: unknown, code: unknown, fetcher?: Fetcher): Promise<Connection> {
  const base = portalUrl(portal);
  let normalized = typeof code === "string" ? code.trim() : "";
  if (/^[\d\s]+$/.test(normalized)) normalized = normalized.replace(/\s/g, "");
  if (!/^[a-zA-Z0-9-]{4,128}$/.test(normalized)) {
    throw new LocalizedError("invalidConnectionCode");
  }
  const data = await request(base, "oauth/token", {
    method: "POST",
    params: { code: normalized },
    ...(fetcher && { fetcher }),
  });
  if (!isRecord(data) || typeof data.access_token !== "string" || !data.access_token) {
    throw new LocalizedError("missingToken");
  }
  return { portal: new URL(base).hostname.split(".")[0]!, token: data.access_token };
}

export async function getProjects(connection: Connection, fetcher?: Fetcher): Promise<Project[]> {
  const data = await request(portalUrl(connection.portal), "partners/~me", {
    token: connection.token,
    ...(fetcher && { fetcher }),
  });
  if (!isRecord(data) || !Array.isArray(data.schoolInSchoolYears)) {
    throw new LocalizedError("invalidZermeloProjects");
  }
  return data.schoolInSchoolYears.map((project: unknown) => {
    if (!isRecord(project) || (typeof project.id !== "number" && typeof project.id !== "string")) {
      throw new LocalizedError("invalidZermeloProject");
    }
    return {
      id: project.id,
      ...(typeof project.schoolYear === "string" || typeof project.schoolYear === "number" ? { year: project.schoolYear } : {}),
      ...(isRecord(project.school) && typeof project.school.name === "string" ? { school: project.school.name } : {}),
    };
  });
}

function weekRange(week: string): { start: number; end: number } {
  const jan4 = new Date(Date.UTC(Number(week.slice(0, 4)), 0, 4));
  const monday = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000
    + (Number(week.slice(4)) - 1) * 7 * 86400000;
  function localMidnight(date: number): number {
    const noon = date + 12 * 3600000;
    const parts = Object.fromEntries(amsterdamTime.formatToParts(noon).map(({ type, value }) => [type, Number(value)]));
    const localNoon = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour, parts.minute, parts.second);
    return (date - (localNoon - noon)) / 1000;
  }
  return { start: localMidnight(monday), end: localMidnight(monday + 7 * 86400000) };
}

async function getAppointments(connection: Connection, student: string, week: string, project: string, fetcher?: Fetcher): Promise<unknown[]> {
  const range = weekRange(week);
  const params: Record<string, string> = {
    user: student,
    start: String(range.start),
    end: String(range.end),
    valid: "true",
    fields: "id,start,end,subjects,teachers,locations,groups,cancelled,optional,changeDescription,content,students",
  };
  if (project) params.schoolInSchoolYear = project;
  const data = await request(portalUrl(connection.portal), "v3/appointments", {
    token: connection.token, params, ...(fetcher && { fetcher }),
  });
  const response = isRecord(data) && isRecord(data.response) ? data.response : {};
  if (!Array.isArray(response.data) || !Number.isInteger(response.totalRows) || response.totalRows !== response.data.length) {
    throw new LocalizedError("incompleteAppointments");
  }
  if (response.data.some((appointment: unknown) => !isRecord(appointment) || !Array.isArray(appointment.students) || !appointment.students.includes(student))) {
    throw new LocalizedError("unconfirmedStudent");
  }
  return response.data.map((value: unknown) => {
    if (!isRecord(value)) throw new LocalizedError("invalidAppointment");
    const { students, ...appointment } = value;
    return appointment;
  });
}

export async function getSchedule(connection: Connection, { student, week, project }: Input, fetcher?: Fetcher): Promise<unknown[]> {
  if (typeof student !== "string" || !/^[a-zA-Z0-9._-]{1,80}$/.test(student.trim())) {
    throw new LocalizedError("invalidStudent");
  }
  if (!validWeek(week)) throw new LocalizedError("invalidWeek");
  if (project !== undefined && (typeof project !== "string" || (project && !/^\d+$/.test(project)))) throw new LocalizedError("invalidProjectId");
  const params: Record<string, string> = { student: student.trim(), week, fields: "user,week,appointments" };
  if (project) params.schoolInSchoolYear = project;
  let data;
  try {
    data = await request(portalUrl(connection.portal), "liveschedule", {
      token: connection.token,
      params,
      ...(fetcher && { fetcher }),
    });
  } catch (error) {
    if (!(error instanceof ZermeloHttpError) || error.status !== 403) throw error;
    try {
      return await getAppointments(connection, student.trim(), week, project || "", fetcher);
    } catch (fallbackError) {
      if (fallbackError instanceof ZermeloHttpError && fallbackError.status === 403) {
        throw new LocalizedError("scheduleNotFound");
      }
      if (!(fallbackError instanceof Error)) throw fallbackError;
      throw new LocalizedError("scheduleFallbackError", {
        primary: error.localized,
        fallback: fallbackError instanceof LocalizedError ? fallbackError.localized : fallbackError.message,
      });
    }
  }
  if (!isRecord(data) || !isRecord(data.response) || !Array.isArray(data.response.data)) throw new LocalizedError("invalidSchedule");
  const rows = data.response.data;
  if (rows.some((row: unknown) => !isRecord(row) || !Array.isArray(row.appointments))) {
    throw new LocalizedError("missingAppointmentList");
  }
  return rows.flatMap((row: unknown) => isRecord(row) && Array.isArray(row.appointments) ? row.appointments : []);
}
