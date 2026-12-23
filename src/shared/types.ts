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

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
