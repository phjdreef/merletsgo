import { rm } from "node:fs/promises";

export default async function globalTeardown() {
  const home = process.env.MERLETSGO_PLAYWRIGHT_HOME;
  if (home) await rm(home, { recursive: true, force: true });
}
