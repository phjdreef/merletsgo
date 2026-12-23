import test from "node:test";
import assert from "node:assert/strict";
import { exchangeCode, getProjects, getSchedule, portalUrl, validWeek } from "../dist/server/zermelo.js";
import { isAppointment } from "../dist/shared/appointment.js";
import { translate } from "../dist/shared/i18n.js";

test("accepteert lege optionele afspraakvelden maar geen ongeldige tijden", () => {
  assert.equal(isAppointment({ start: 1, end: 2, content: null, locations: null }), true);
  assert.equal(isAppointment({ start: "1", end: 2 }), false);
  assert.equal(isAppointment({ start: 1, end: 2, locations: [4] }), false);
});

test("controleert portalnamen en voorkomt andere hosts", () => {
  assert.equal(portalUrl(" School-1 "), "https://school-1.zportal.nl");
  for (const portal of ["school.zportal.nl", "school/path", "school@evil", "-school", ""]) {
    assert.throws(() => portalUrl(portal));
  }
});

test("controleert ISO-weken rond jaarovergangen", () => {
  assert.equal(validWeek("202053"), true);
  assert.equal(validWeek("202653"), true);
  assert.equal(validWeek("202553"), false);
  assert.equal(validWeek("202700"), false);
  assert.equal(validWeek("2027-W01"), false);
});

test("wisselt een code in zonder die aan de browser terug te geven", async () => {
  const fetcher = async (url, options) => {
    assert.equal(url.origin, "https://school.zportal.nl");
    assert.equal(url.pathname, "/api/oauth/token");
    assert.equal(url.searchParams.get("code"), "123456789012");
    assert.equal(options.method, "POST");
    return Response.json({ access_token: "test-token" });
  };
  assert.deepEqual(await exchangeCode("school", "123456789012", fetcher), { portal: "school", token: "test-token" });
});

test("accepteert een numerieke koppelcode met spaties, maar geen ongeldige codes", async () => {
  const fetcher = async (url) => {
    assert.equal(url.searchParams.get("code"), "123456789012");
    return Response.json({ access_token: "test-token" });
  };
  await exchangeCode("school", " 123 456 789 012 ", fetcher);
  for (const code of ["123 abcd", "123 45!", "1 2 3", null]) {
    await assert.rejects(exchangeCode("school", code, fetcher), /geldige koppel-/);
  }
});

test("haalt partnerprojecten en leerlingrooster op met de benodigde filters", async () => {
  const connection = { portal: "school", token: "test-token" };
  const fetcher = async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer test-token");
    if (url.pathname === "/api/partners/~me") {
      return Response.json({ schoolInSchoolYears: [{ id: 100, schoolYear: 2026, school: { name: "School" } }] });
    }
    assert.equal(url.pathname, "/api/liveschedule");
    assert.equal(url.searchParams.get("student"), "12345");
    assert.equal(url.searchParams.get("week"), "202701");
    assert.equal(url.searchParams.get("schoolInSchoolYear"), "100");
    assert.equal(url.searchParams.get("fields"), "user,week,appointments");
    return Response.json({ response: { data: [{ appointments: [{ id: 1 }] }] } });
  };
  assert.deepEqual(await getProjects(connection, fetcher), [{ id: 100, year: 2026, school: "School" }]);
  assert.deepEqual(await getSchedule(connection, { student: "12345", week: "202701", project: "100" }, fetcher), [{ id: 1 }]);
});

test("meldt fouten en accepteert geen ongeldig roosterantwoord", async () => {
  const connection = { portal: "school", token: "token" };
  await assert.rejects(getSchedule(connection, { student: "1", week: "202701", project: "" }, async () => Response.json({ response: { data: [{}] } })), /afsprakenlijst/);
  await assert.rejects(getSchedule(connection, { student: "1", week: "202701", project: "" }, async () => new Response("", { status: 403 })), {
    message: "Het rooster kan niet worden gevonden of je hebt geen rechten om dit rooster te bekijken.",
  });
  await assert.rejects(getSchedule(connection, { student: "1", week: "202701", project: "abc" }), /project-ID/);
});

test("toont andere fouten van de alternatieve afsprakenroute", async () => {
  const connection = { portal: "school", token: "token" };
  const input = { student: "12345", week: "202701", project: "" };
  await assert.rejects(getSchedule(connection, input, async (url) => new Response("", {
    status: url.pathname === "/api/liveschedule" ? 403 : 500,
  })), (error) => {
    assert.match(error.message, /Alternatieve afsprakenroute: Zermelo gaf HTTP 500/);
    assert.match(translate("en", error.localized.key, error.localized.params), /Alternative appointments request: Zermelo returned HTTP 500/);
    return true;
  });
});

test("toont foutdetails van Zermelo zonder het toegangstoken", async () => {
  const connection = { portal: "school", token: "geheim-token" };
  const fetcher = async () => Response.json({
    response: { message: "Geen toegang", details: "Token geheim-token heeft geen rechten." },
  }, { status: 403 });
  await assert.rejects(getProjects(connection, fetcher), {
    message: "Zermelo gaf HTTP 403: Geen toegang Token [token verborgen] heeft geen rechten.",
  });
});

test("haalt bij een 403 afspraken voor de leerling op en houdt rekening met zomertijd", async () => {
  const connection = { portal: "school", token: "token" };
  const input = { student: "12345", week: "202613", project: "" };
  const fetcher = async (url) => {
    if (url.pathname === "/api/liveschedule") return new Response("", { status: 403 });
    assert.equal(url.pathname, "/api/v3/appointments");
    assert.equal(url.searchParams.get("user"), "12345");
    assert.equal(Number(url.searchParams.get("start")), Date.parse("2026-03-22T23:00:00Z") / 1000);
    assert.equal(Number(url.searchParams.get("end")), Date.parse("2026-03-29T22:00:00Z") / 1000);
    assert.match(url.searchParams.get("fields"), /students/);
    return Response.json({ response: { totalRows: 1, data: [{ id: 1, students: ["12345", "andere"] }] } });
  };
  assert.deepEqual(await getSchedule(connection, input, fetcher), [{ id: 1 }]);
});

test("weigert onvolledige afsprakenlijsten en afspraken zonder bevestigde leerling", async () => {
  const connection = { portal: "school", token: "token" };
  const input = { student: "12345", week: "202701", project: "" };
  for (const response of [
    { totalRows: 2, data: [{ id: 1, students: ["12345"] }] },
    { totalRows: 1, data: [{ id: 1, students: ["andere"] }] },
    { totalRows: 1, data: [{ id: 1 }] },
  ]) {
    const fetcher = async (url) => url.pathname === "/api/liveschedule"
      ? new Response("", { status: 403 })
      : Response.json({ response });
    await assert.rejects(getSchedule(connection, input, fetcher), /onvolledige|niet kon worden bevestigd/);
  }
});

test("gebruikt geen alternatieve route voor andere fouten dan 403", async () => {
  let calls = 0;
  await assert.rejects(getSchedule(
    { portal: "school", token: "token" },
    { student: "12345", week: "202701", project: "" },
    async () => { calls++; return new Response("", { status: 401 }); },
  ), /HTTP 401/);
  assert.equal(calls, 1);
});
