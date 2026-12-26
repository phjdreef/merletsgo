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

export interface Settings {
  language: "nl" | "en";
  inactivitySeconds: number;
  reminderMinutes: number;
  project: string;
  selectedProject: string;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isSettings(value: unknown): value is Settings {
  return isRecord(value) && (value.language === "nl" || value.language === "en") &&
    typeof value.inactivitySeconds === "number" && Number.isInteger(value.inactivitySeconds) &&
    value.inactivitySeconds >= 5 && value.inactivitySeconds <= 300 &&
    typeof value.reminderMinutes === "number" && Number.isInteger(value.reminderMinutes) &&
    value.reminderMinutes >= 1 && value.reminderMinutes <= 60 &&
    typeof value.project === "string" && value.project.length <= 64 &&
    typeof value.selectedProject === "string" && value.selectedProject.length <= 64 &&
    (value.selectedProject === "" || value.selectedProject === value.project);
}
