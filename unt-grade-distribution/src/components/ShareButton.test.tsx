import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";

test("copy feedback stays visible and reports the latest copy result", async (t) => {
  const dom = new JSDOM("<div id='root'></div>", { url: "https://example.test" });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const originals = Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  t.after(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
    dom.window.close();
  });

  const { createRoot } = await import("react-dom/client");
  const { default: ShareButton } = await import("./ShareButton");
  const root = createRoot(document.getElementById("root")!);
  const copiedUrls: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { async writeText(url: string) { copiedUrls.push(url); } },
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });

  try {
    await act(async () => root.render(createElement(ShareButton, { url: "/course/CSCE/1030" })));
    const button = document.querySelector("button")!;
    await act(async () => button.click());
    assert.equal(button.textContent, "Copied!");
    await act(async () => t.mock.timers.tick(1_900));
    await act(async () => button.click());
    assert.deepEqual(copiedUrls, Array(2).fill("https://example.test/course/CSCE/1030"));
    await act(async () => t.mock.timers.tick(100));
    assert.equal(button.textContent, "Copied!");

    Object.defineProperty(navigator, "clipboard", { value: undefined });
    document.execCommand = () => false;
    await act(async () => button.click());
    assert.equal(button.textContent, "Copy failed");
    assert.equal(document.querySelector("textarea"), null);

    document.execCommand = () => true;
    await act(async () => button.click());
    assert.equal(button.textContent, "Copied!");

    const pendingCopies: Array<{ resolve: () => void; reject: (error: Error) => void }> = [];
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => new Promise<void>((resolve, reject) => pendingCopies.push({ resolve, reject })) },
    });
    let fallbackCalls = 0;
    document.execCommand = () => { fallbackCalls++; return false; };
    await act(async () => {
      button.click();
      button.click();
    });
    await act(async () => pendingCopies[1].resolve());
    await act(async () => pendingCopies[0].reject(new Error("Copy denied")));
    assert.equal(button.textContent, "Copied!");
    assert.equal(fallbackCalls, 0);
  } finally {
    await act(async () => root.unmount());
  }
});
