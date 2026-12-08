import { mkdir, writeFile } from "node:fs/promises";
import { instance } from "@viz-js/viz";
import { cruise } from "dependency-cruiser";

const [focus] = process.argv.slice(2);
const { output } = await cruise(["src"], {
  outputType: "dot",
  tsConfig: { fileName: "tsconfig.json" },
  tsPreCompilationDeps: true,
  includeOnly: "^src/",
  exclude: "\\.test\\.tsx?$",
  prefix: "../",
  ...(focus && { focus: { path: focus, depth: 2 } }),
});

const graphviz = await instance();
const svg = graphviz.renderString(output, { format: "svg" });
const file = focus ? "build/dependencies-focused.svg" : "build/dependencies.svg";
await mkdir("build", { recursive: true });
await writeFile(file, svg);
console.log(file);
