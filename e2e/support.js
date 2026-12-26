import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

export function apiResponse(body, status = 200) {
  return { body, status };
}

export async function mockAppApi(page, options = {}) {
  const state = {
    settings: {
      language: "nl",
      inactivitySeconds: 300,
      reminderMinutes: 5,
      project: "",
      selectedProject: "",
      ...options.settings,
    },
    requests: { projects: [], saves: [], schedules: [] },
  };

  await page.addInitScript(() => {
    const announcements = [];
    class FakeUtterance {
      constructor(text) {
        this.text = text;
        this.lang = "";
      }
    }
    Object.defineProperty(window, "__speechAnnouncements", { value: announcements });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: FakeUtterance });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { speak: (utterance) => announcements.push({ text: utterance.text, lang: utterance.lang }) },
    });
  });

  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const input = route.request().postDataJSON() ?? {};
    let result;

    if (path === "/api/settings") {
      result = { settings: state.settings };
    } else if (path === "/api/settings/save") {
      state.requests.saves.push(input);
      result = options.onSave
        ? await options.onSave(input, state.requests.saves.length, state)
        : null;
      if (!result) {
        state.settings = input;
        result = { settings: state.settings };
      }
    } else if (path === "/api/status") {
      result = options.status ?? { connected: true, portal: "voorbeeld" };
    } else if (path === "/api/projects") {
      state.requests.projects.push(input);
      result = options.onProjects
        ? await options.onProjects(state.requests.projects.length, state)
        : { projects: options.projects ?? [] };
    } else if (path === "/api/schedule") {
      state.requests.schedules.push(input);
      result = options.onSchedule
        ? await options.onSchedule(input, state.requests.schedules.length, { route, state })
        : { appointments: [] };
    } else if (path === "/api/build") {
      result = { build: options.build ?? process.env.APP_BUILD ?? version };
    } else {
      result = apiResponse({ error: `Unexpected API request: ${path}` }, 404);
    }

    const status = result.status ?? 200;
    const body = result.body ?? result;
    try {
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    } catch (error) {
      if (!route.request().failure()) throw error;
    }
  });
  await page.route("https://huggingface.co/**", (route) => route.abort());

  return {
    requests: state.requests,
    get settings() { return state.settings; },
  };
}

export async function openApp(page) {
  await page.goto("/");
}

export async function waitForSchedules(api, count) {
  await expect.poll(() => api.requests.schedules.length).toBe(count);
}

export async function enterStudent(page, api, student, { manual = false, count = 1 } = {}) {
  const input = page.getByLabel(/Leerlingcode|Student code/);
  await input.fill(student);
  if (manual) await page.getByRole("button", { name: /Handmatig ophalen|Load manually/ }).click();
  await waitForSchedules(api, count);
}
