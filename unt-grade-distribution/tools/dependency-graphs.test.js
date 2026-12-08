import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";

for (const [command, filename] of [
  ["graph", "dependency-graph.html"],
  ["graph:mcp", "dependency-graph-mcp.html"],
]) {
  test(`${filename} reflects current imports`, async () => {
    const json = execSync(`npm run --silent ${command} -- --output-type json --output-to -`, {
      encoding: "utf8",
    });
    const { modules } = JSON.parse(json);
    const document = JSDOM.fragment(await readFile(filename, "utf8"));
    const nodes = new Set(Array.from(document.querySelectorAll("svg g.node > title"), (title) => title.textContent));
    const edges = new Set(Array.from(document.querySelectorAll("svg g.edge > title"), (title) => title.textContent));
    const expectedNodes = new Set(modules.map((module) => module.source));
    const expectedEdges = new Set(modules.flatMap(({ source, dependencies }) =>
      dependencies.map(({ resolved }) => `${source}->${resolved}`),
    ));
    const regenerate = `Run npm run ${command} and commit ${filename}`;

    assert.deepEqual(nodes, expectedNodes, `Graph modules differ. ${regenerate}.`);
    assert.deepEqual(edges, expectedEdges, `Graph imports differ. ${regenerate}.`);
  });
}
