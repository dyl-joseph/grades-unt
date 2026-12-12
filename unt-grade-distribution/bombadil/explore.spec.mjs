import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";

const starts = {
  home: "/",
  course: "/course/CSCE/1100",
  instructor: "/instructor/Fixture%2CAda",
  compare: "/compare?type=course&a=CSCE:1100",
  cart: "/cart",
  search: "/search?query=CSCE%201101",
  terms: "/terms",
};

for (const [name, path] of Object.entries(starts)) {
  test(`@bombadil explores ${name}`, async ({ baseURL, request }, info) => {
    await expect(await request.get(path)).toBeOK();
    const trace = info.outputPath("bombadil.bin");
    const cli = "./node_modules/.bin/bombadil";
    execFileSync(cli, [
      "browser", "test", new URL(path, baseURL).href, "spec.ts",
      "--instrument-javascript", "files", "--headless", "--exit-on-violation",
      "--time-limit", name === "home" ? "40s" : "10s",
      "--output-path", trace,
    ], { stdio: "inherit", timeout: 60_000 });
    const states = execFileSync(cli, ["trace", "--json", trace], {
      encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
    });
    expect(states.trim().split("\n").some(line => JSON.parse(line).metadata?.action?.Click),
      `No clicks recorded for ${path}`).toBe(true);
  });
}
