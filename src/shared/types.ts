export interface Connection {
  portal: string;
  token: string;
}

export interface Project {
  id: string | number;
  year?: string | number;
  school?: string;
}

export interface Appointment {
  id?: string | number | null;
  start: number;
  end: number;
  startTimeSlotName?: string | null;
  endTimeSlotName?: string | null;
  subjects?: string[] | null;
  teachers?: string[] | null;
  locations?: string[] | null;
  groups?: string[] | null;
  content?: string | null;
  cancelled?: boolean | null;
  optional?: boolean | null;
  changeDescription?: string | null;
}

export interface ScheduleInput {
  student: string;
  week: string;
  project: string;
}

export interface ScreenDay {
  enabled: boolean;
  start: string;
  end: string;
}

export interface ScreenSchedule {
  enabled: boolean;
  days: ScreenDay[];
}

export interface Settings {
  language: "nl" | "en";
  inactivitySeconds: number;
  reminderMinutes: number;
  project: string;
  selectedProject: string;
  screenSchedule?: ScreenSchedule;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isScreenSchedule(value: unknown): value is ScreenSchedule {
  return isRecord(value) && typeof value.enabled === "boolean" &&
    Array.isArray(value.days) && value.days.length === 7 &&
    value.days.every((day: unknown) => isRecord(day) && typeof day.enabled === "boolean" &&
      typeof day.start === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(day.start) &&
      typeof day.end === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(day.end) &&
      (!day.enabled || day.start < day.end));
}

export function isSettings(value: unknown): value is Settings {
  return isRecord(value) && (value.language === "nl" || value.language === "en") &&
    typeof value.inactivitySeconds === "number" && Number.isInteger(value.inactivitySeconds) &&
    value.inactivitySeconds >= 5 && value.inactivitySeconds <= 300 &&
    typeof value.reminderMinutes === "number" && Number.isInteger(value.reminderMinutes) &&
    value.reminderMinutes >= 1 && value.reminderMinutes <= 60 &&
    typeof value.project === "string" && value.project.length <= 64 &&
    typeof value.selectedProject === "string" && value.selectedProject.length <= 64 &&
    (value.selectedProject === "" || value.selectedProject === value.project) &&
    (value.screenSchedule === undefined || isScreenSchedule(value.screenSchedule));
}
