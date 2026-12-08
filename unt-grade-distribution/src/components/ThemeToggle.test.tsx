import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";

test("hydrates with the system theme and resets manual toggles on live changes", async () => {
  for (const initialDark of [true, false]) {
    const { default: ThemeToggle } = await import("./ThemeToggle");
    const toggle = createElement(ThemeToggle);
    const markup = renderToString(toggle);
    const dom = new JSDOM(`<html><body><div id="root">${markup}</div></body></html>`, {
      url: "http://localhost",
    });
    const globals = {
      window: dom.window,
      document: dom.window.document,
      navigator: dom.window.navigator,
      HTMLElement: dom.window.HTMLElement,
      Node: dom.window.Node,
      MutationObserver: dom.window.MutationObserver,
      IS_REACT_ACT_ENVIRONMENT: true,
    };
    const originals = Object.fromEntries(
      Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
    );
    for (const [key, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, key, { configurable: true, value });
    }

    let dark = initialDark;
    const preference = new dom.window.EventTarget();
    Object.defineProperty(preference, "matches", { get: () => dark });
    dom.window.matchMedia = () => preference as unknown as MediaQueryList;
    dom.window.localStorage.setItem("theme", initialDark ? "light" : "dark");
    const { hydrateRoot } = await import("react-dom/client");
    const container = dom.window.document.getElementById("root")!;
    const recoverableErrors: unknown[] = [];
    let root: Root | undefined;

    try {
      assert.equal(container.querySelector("button"), null);
      const { SYSTEM_THEME_SCRIPT } = await import("@/lib/theme-script");
      dom.window.eval(SYSTEM_THEME_SCRIPT);

      act(() => {
        root = hydrateRoot(container, toggle, {
          onRecoverableError: (error) => recoverableErrors.push(error),
        });
      });
      assert.deepEqual(recoverableErrors, []);
      assert.equal(dom.window.document.documentElement.classList.contains("dark"), initialDark);
      const button = container.querySelector("button");
      assert.ok(button, "the theme toggle is ready after hydration");
      assert.equal(button.getAttribute("aria-label"), initialDark ? "Switch to light mode" : "Switch to dark mode");

      await act(async () => button.click());
      assert.equal(dom.window.document.documentElement.classList.contains("dark"), !initialDark);
      assert.equal(dom.window.localStorage.getItem("theme"), initialDark ? "light" : "dark");

      for (const next of [!initialDark, initialDark]) {
        await act(async () => {
          dark = next;
          preference.dispatchEvent(new dom.window.Event("change"));
        });
        assert.equal(dom.window.document.documentElement.classList.contains("dark"), next);
        assert.equal(button.getAttribute("aria-label"), next ? "Switch to light mode" : "Switch to dark mode");
      }

      await act(async () => root?.unmount());
      root = undefined;
      dark = !initialDark;
      preference.dispatchEvent(new dom.window.Event("change"));
      assert.equal(dom.window.document.documentElement.classList.contains("dark"), initialDark);
    } finally {
      await act(async () => root?.unmount());
      dom.window.close();
      for (const key of Object.keys(globals)) {
        const original = originals[key];
        if (original) Object.defineProperty(globalThis, key, original);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
  }
});

test("the view transition captures the toggle already re-rendered for the new theme", async () => {
  const dom = new JSDOM("<html><body><div id='root'></div></body></html>", { url: "http://localhost" });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const originals = Object.fromEntries(
    Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const preference = new dom.window.EventTarget();
  Object.defineProperty(preference, "matches", { get: () => false });
  dom.window.matchMedia = () => preference as unknown as MediaQueryList;
  const labelsWhenCaptured: (string | null)[] = [];
  Object.assign(dom.window.document, {
    startViewTransition(update: () => void) {
      update();
      labelsWhenCaptured.push(dom.window.document.querySelector("button")!.getAttribute("aria-label"));
    },
  });
  const { createRoot } = await import("react-dom/client");
  const { default: ThemeToggle } = await import("./ThemeToggle");
  const root = createRoot(dom.window.document.getElementById("root")!);

  try {
    await act(async () => root.render(createElement(ThemeToggle)));
    await act(async () => dom.window.document.querySelector("button")!.click());
    assert.deepEqual(labelsWhenCaptured, ["Switch to light mode"]);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) {
      const original = originals[key];
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
