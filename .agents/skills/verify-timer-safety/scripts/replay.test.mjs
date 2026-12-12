import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

const app = process.cwd();
const require = createRequire(resolve(app, "package.json"));
const { JSDOM } = require("jsdom");
const { act, createElement } = require("react");

async function loadAppModule(file) {
  const { default: cjs, ...esm } = await import(pathToFileURL(resolve(app, file)));
  return cjs ?? esm;
}

function installDOM(t) {
  const dom = new JSDOM("<div id='root'></div>");
  const globals = {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const originals = new Map();
  for (const [key, value] of Object.entries(globals)) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  dom.window.matchMedia = () => ({ matches: false });
  t.after(() => {
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
}

test("replacing a debounce effect cancels its obsolete publication", async (t) => {
  installDOM(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { createRoot } = require("react-dom/client");
  const { useDebounce } = await loadAppModule("src/hooks/useDebounce.ts");
  const container = document.querySelector("#root");
  const root = createRoot(container);
  function Search({ value }) {
    return createElement("output", null, useDebounce(value, 250));
  }
  try {
    await act(async () => root.render(createElement(Search, { value: "initial" })));
    await act(async () => root.render(createElement(Search, { value: "first" })));
    await act(async () => t.mock.timers.tick(100));
    await act(async () => root.render(createElement(Search, { value: "latest" })));
    await act(async () => t.mock.timers.tick(150));
    assert.equal(container.textContent, "initial");
    await act(async () => t.mock.timers.tick(100));
    assert.equal(container.textContent, "latest");
  } finally {
    await act(async () => root.unmount());
  }
});

test("an older fallback cleanup cannot end the newer switch", async (t) => {
  installDOM(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { setDarkTheme } = await loadAppModule("src/lib/theme.ts");
  const classes = document.documentElement.classList;
  setDarkTheme(true);
  t.mock.timers.tick(100);
  setDarkTheme(false);
  t.mock.timers.tick(450);
  assert.ok(classes.contains("theme-switching"));
  t.mock.timers.tick(100);
  assert.equal(classes.contains("theme-switching"), false);
});

test("a queued theme change cannot override a newer request for the current theme", async (t) => {
  installDOM(t);
  const { setDarkTheme } = await loadAppModule("src/lib/theme.ts");
  const updates = [];
  document.startViewTransition = (update) => { updates.push(update); };

  for (const initialDark of [false, true]) {
    document.documentElement.classList.toggle("dark", initialDark);
    setDarkTheme(!initialDark);
    setDarkTheme(initialDark);
    assert.ok(updates.length, "a view transition should be pending");
    for (const update of updates.splice(0)) await update();
    assert.equal(document.documentElement.classList.contains("dark"), initialDark);
  }
});
