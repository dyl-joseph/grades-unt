import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement, useState } from "react";
import { buildSearchLogRow } from "../lib/search-log";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

test("changing the query cannot select suggestions from the previous query", async (t) => {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    url: "http://localhost",
  });
  const window = dom.window;
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: window },
    document: { configurable: true, value: window.document },
    navigator: { configurable: true, value: window.navigator },
    HTMLElement: { configurable: true, value: window.HTMLElement },
    Node: { configurable: true, value: window.Node },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });

  const pushes: string[] = [];
  const router: AppRouterInstance = {
    bfcacheId: "test",
    back() {},
    forward() {},
    refresh() {},
    push: (path) => pushes.push(path),
    replace() {},
    prefetch() {},
  };

  const manifest = [
    {
      id: "acct-2010.bin",
      tokens: ["ACCT 2010", "PRINCIPLES OF ACCOUNTING", "Doe,Jane"],
      preview: { prefix: "ACCT", number: "2010", title: "PRINCIPLES OF ACCOUNTING" },
    },
    {
      id: "csce-1030.bin",
      tokens: ["CSCE 1030", "COMPUTER SCIENCE I"],
      preview: { prefix: "CSCE", number: "1030", title: "COMPUTER SCIENCE I" },
    },
    {
      id: "acct-2020.bin",
      tokens: ["ACCT 2020", "JANE DOE", "Doe,Jane"],
      preview: { prefix: "ACCT", number: "2020", title: "JANE DOE" },
    },
  ];
  let resolveManifest: ((response: Response) => void) | undefined;
  const pendingManifest = new Promise<Response>((resolve) => {
    resolveManifest = resolve;
  });
  const searchLogRequests: Array<RequestInit | undefined> = [];
  const searchLogStatuses: number[] = [];
  const originalFetch = globalThis.fetch;
  let firstManifestRequest = true;
  globalThis.fetch = async (input, init) => {
    if (String(input) === "/api/search-log") {
      searchLogRequests.push(init);
      const payload = JSON.parse(String(init?.body));
      const status = buildSearchLogRow(payload) ? 204 : 400;
      searchLogStatuses.push(status);
      return new Response(null, { status });
    }
    if (firstManifestRequest) {
      firstManifestRequest = false;
      return pendingManifest;
    }
    return Response.json(manifest);
  };

  const [{ default: SearchBar }, { createRoot }] = await Promise.all([
    import("./SearchBar"),
    import("react-dom/client"),
  ]);
  const root = createRoot(document.getElementById("root")!);
  function SearchBarHarness() {
    const [pathname, setPathname] = useState("/");
    return createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(
        PathnameContext.Provider,
        { value: pathname },
        createElement("button", {
          id: "change-path",
          onClick: () =>
            setPathname(
              pathname === "/course/ACCT/2010" ? "/" : "/course/ACCT/2010"
            ),
        }),
        createElement(SearchBar, { key: pathname })
      )
    );
  }
  t.after(async () => {
    await act(async () => root.unmount());
    globalThis.fetch = originalFetch;
    dom.window.close();
  });

  await act(async () => {
    root.render(createElement(SearchBarHarness));
    await Promise.resolve();
  });

  const input = () => document.querySelector("input")!;
  const setInputValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  const changeQuery = (value: string) => {
    setInputValue.call(input(), value);
    input().dispatchEvent(new window.Event("input", { bubbles: true }));
  };

  await act(async () => {
    changeQuery("ACCT 2010");
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  assert.equal(input().getAttribute("aria-busy"), "true");
  await act(async () => document.getElementById("change-path")!.click());
  assert.equal(input().getAttribute("aria-busy"), "false");
  assert.doesNotMatch(document.body.textContent ?? "", /ACCT 2010/);
  resolveManifest!(Response.json(manifest));
  await act(async () => {
    await pendingManifest;
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  await act(async () => changeQuery("CSCE 1030"));
  await act(async () => changeQuery("ACCT 2010"));
  assert.match(document.body.textContent ?? "", /ACCT 2010/);
  assert.equal(input().getAttribute("aria-busy"), "false");

  await act(async () => changeQuery("CSCE 1030"));
  assert.doesNotMatch(document.body.textContent ?? "", /ACCT 2010/);
  await act(async () => {
    input().dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  assert.deepEqual(pushes, []);

  await act(async () => {
    changeQuery("Jane");
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  const instructorButton = Array.from(document.querySelectorAll("button")).find((button) =>
    button.textContent?.includes("Doe, Jane")
  );
  assert.ok(instructorButton);
  for (const option of document.querySelectorAll<HTMLElement>('[role="option"]')) {
    assert.equal(option.tabIndex, -1);
  }
  const suggestions = document.querySelectorAll('[role="option"]');
  assert.equal(suggestions.length, 2);
  await act(async () => {
    input().dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
  });
  assert.equal(input().getAttribute("aria-activedescendant"), suggestions[1].id);
  await act(async () => instructorButton.click());
  await act(async () => document.getElementById("change-path")!.click());

  const searchLogBody = JSON.parse(String(searchLogRequests[0]?.body));
  assert.equal(searchLogBody.searchKind, "instructor");
  assert.equal(searchLogBody.rawQuery, undefined);
  assert.doesNotMatch(JSON.stringify(searchLogBody), /Jane|Doe/);
  assert.equal(searchLogStatuses[0], 204);

  await act(async () => changeQuery("ACCT 2010"));
  const courseButton = Array.from(document.querySelectorAll("button")).find((button) =>
    button.textContent?.includes("ACCT 2010")
  );
  assert.ok(courseButton);
  assert.equal(courseButton.tabIndex, -1);
  assert.equal(input().getAttribute("role"), "combobox");
  const listbox = document.getElementById(input().getAttribute("aria-controls")!);
  assert.equal(listbox?.getAttribute("role"), "listbox");
  await act(async () => {
    input().dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  const highlightedOption = document.getElementById(input().getAttribute("aria-activedescendant")!);
  assert.equal(highlightedOption?.getAttribute("role"), "option");
  assert.equal(highlightedOption?.getAttribute("aria-selected"), "true");
  assert.ok(listbox?.contains(highlightedOption));
  await act(async () => courseButton.click());

  const courseLogBody = JSON.parse(String(searchLogRequests[1]?.body));
  assert.equal(courseLogBody.searchKind, "course");
  assert.equal(courseLogBody.rawQuery, "ACCT 2010");
  assert.doesNotMatch(JSON.stringify(courseLogBody), /Jane|Doe/);
  assert.equal(searchLogStatuses[1], 204);

  await act(async () => document.getElementById("change-path")!.click());
  await act(async () => changeQuery("Jane"));
  const mixedCourseButton = Array.from(document.querySelectorAll("button")).find((button) =>
    button.textContent?.includes("ACCT 2020")
  );
  assert.ok(mixedCourseButton);
  await act(async () => mixedCourseButton.click());

  const mixedCourseLogBody = JSON.parse(String(searchLogRequests[2]?.body));
  assert.equal(mixedCourseLogBody.searchKind, "course");
  assert.equal(mixedCourseLogBody.rawQuery, "ACCT 2020");
  assert.equal(mixedCourseLogBody.normalizedQuery, "acct 2020");
  assert.equal(mixedCourseLogBody.courseTitle, undefined);
  assert.equal(searchLogStatuses[2], 204);
  assert.equal(buildSearchLogRow(mixedCourseLogBody)?.raw_query, "ACCT 2020");
  assert.equal(buildSearchLogRow(mixedCourseLogBody)?.course_title, null);

  await act(async () => document.getElementById("change-path")!.click());
  await act(async () => {
    changeQuery("CSCE 1030");
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  await act(async () => {
    input().dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  assert.equal(pushes.at(-1), "/course/CSCE/1030");
  const keyboardLogBody = JSON.parse(String(searchLogRequests[3]?.body));
  assert.equal(keyboardLogBody.searchKind, "course");
  assert.equal(keyboardLogBody.rawQuery, "CSCE 1030");
  assert.equal(keyboardLogBody.coursePrefix, "CSCE");
  assert.equal(searchLogStatuses[3], 204);

  t.mock.timers.enable({ apis: ["setTimeout"] });
  await act(async () => {
    input().focus();
    changeQuery("PRINCIPLES");
  });
  assert.equal(input().getAttribute("aria-busy"), "true");
  await act(async () => {
    input().dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await act(async () => t.mock.timers.tick(300));
  assert.equal(input().getAttribute("aria-busy"), "false");
  assert.equal(input().getAttribute("aria-expanded"), "false", "late results must stay dismissed");
  assert.notEqual(document.activeElement, input());
  await act(async () => input().focus());
  assert.equal(input().getAttribute("aria-expanded"), "true");
  await act(async () => input().blur());
  assert.equal(input().getAttribute("aria-expanded"), "false", "leaving the field dismisses results");

  await act(async () => input().focus());
  for (const query of ["ACCT 2011", "missing"]) {
    await act(async () => changeQuery(query));
    await act(async () => t.mock.timers.tick(300));
    assert.match(document.querySelector('[role="status"]')?.textContent ?? "", /No matching courses/);
  }
  await act(async () => changeQuery("ACCT 2011"));
  await act(async () => {
    input().dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  assert.equal(pushes.at(-1), "/search?query=ACCT%202011", "use the current cached query on Enter");
});
