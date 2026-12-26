import { isRecord } from "./types.js";
import type { Appointment } from "./types.js";

export function formatLocations(locations: string[] | null | undefined): string {
  return (locations ?? [])
    .map((location) => location.replace(/[^\p{L}\p{M}\p{N}\s/-]+/gu, " ").replace(/\s+/g, " ").trim())
    .filter((location) => /[\p{L}\p{N}]/u.test(location))
    .join(", ");
}

export function isAppointment(value: unknown): value is Appointment {
  if (!isRecord(value) || typeof value.start !== "number" || !Number.isFinite(value.start) ||
      typeof value.end !== "number" || !Number.isFinite(value.end)) return false;
  for (const key of ["subjects", "teachers", "locations", "groups"]) {
    const field = value[key];
    if (field != null && (!Array.isArray(field) || !field.every((item: unknown) => typeof item === "string"))) return false;
  }
  for (const key of ["content", "changeDescription"]) {
    if (value[key] != null && typeof value[key] !== "string") return false;
  }
  for (const key of ["cancelled", "optional"]) {
    if (value[key] != null && typeof value[key] !== "boolean") return false;
  }
  return value.id == null || typeof value.id === "number" || typeof value.id === "string";
}
