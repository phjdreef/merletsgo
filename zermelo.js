const PORTAL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function portalUrl(name) {
  const portal = typeof name === "string" ? name.trim().toLowerCase() : "";
  if (!PORTAL.test(portal)) throw new Error("Vul alleen de portalnaam in, bijvoorbeeld school.");
  return `https://${portal}.zportal.nl`;
}

export function validWeek(week) {
  if (typeof week !== "string" || !/^\d{6}$/.test(week)) return false;
  const year = Number(week.slice(0, 4));
  const number = Number(week.slice(4));
  if (year < 1970 || number < 1 || number > 53) return false;
  const jan1 = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  const dec31 = new Date(Date.UTC(year, 11, 31)).getUTCDay();
  return number <= 52 || jan1 === 4 || (jan1 === 3 && dec31 === 4);
}

async function request(base, path, { token, params, method = "GET", fetcher = fetch } = {}) {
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
    throw new Error("Zermelo is niet bereikbaar of de verbinding is geweigerd.");
  }
  if (!response.ok) {
    throw new Error(`Zermelo gaf HTTP ${response.status}. Controleer de code, rechten en instellingen.`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error("Zermelo gaf een ongeldig antwoord.");
  }
}

export async function exchangeCode(portal, code, fetcher) {
  const base = portalUrl(portal);
  if (typeof code !== "string" || !/^[a-zA-Z0-9-]{4,128}$/.test(code.trim())) {
    throw new Error("Vul een geldige koppel- of autorisatiecode in.");
  }
  const data = await request(base, "oauth/token", {
    method: "POST",
    params: { code: code.trim() },
    fetcher,
  });
  if (typeof data?.access_token !== "string" || !data.access_token) {
    throw new Error("Zermelo gaf geen toegangstoken terug.");
  }
  return { portal: new URL(base).hostname.split(".")[0], token: data.access_token };
}

export async function getProjects(connection, fetcher) {
  const data = await request(portalUrl(connection.portal), "partners/~me", {
    token: connection.token,
    fetcher,
  });
  if (!Array.isArray(data?.schoolInSchoolYears)) {
    throw new Error("Zermelo gaf geen geldige projectlijst terug.");
  }
  return data.schoolInSchoolYears.map((project) => ({
    id: project.id,
    year: project.schoolYear,
    school: project.school?.name,
  }));
}

export async function getSchedule(connection, { student, week, project }, fetcher) {
  if (typeof student !== "string" || !/^[a-zA-Z0-9._-]{1,80}$/.test(student.trim())) {
    throw new Error("Vul een geldige leerlingcode in.");
  }
  if (!validWeek(week)) throw new Error("Vul een geldige ISO-week in, bijvoorbeeld 202701.");
  if (project && !/^\d+$/.test(project)) throw new Error("Het roosterproject-ID moet een getal zijn.");
  const params = { student: student.trim(), week, fields: "user,week,appointments" };
  if (project) params.schoolInSchoolYear = project;
  const data = await request(portalUrl(connection.portal), "liveschedule", {
    token: connection.token,
    params,
    fetcher,
  });
  if (!Array.isArray(data?.response?.data)) throw new Error("Zermelo gaf een ongeldig roosterantwoord.");
  const rows = data.response.data;
  if (rows.some((row) => !Array.isArray(row.appointments))) {
    throw new Error("Het roosterantwoord bevat geen afsprakenlijst. Controleer de veldrechten.");
  }
  return rows.flatMap((row) => row.appointments);
}
