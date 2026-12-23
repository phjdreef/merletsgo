import test from "node:test";
import assert from "node:assert/strict";
import { exchangeCode, getProjects, getSchedule, portalUrl, validWeek } from "../zermelo.js";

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
  await assert.rejects(getSchedule(connection, { student: "1", week: "202701", project: "" }, async () => new Response("", { status: 403 })), /HTTP 403/);
  await assert.rejects(getSchedule(connection, { student: "1", week: "202701", project: "abc" }), /project-ID/);
});
