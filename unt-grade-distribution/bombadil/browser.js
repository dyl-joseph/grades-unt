import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";
import { inspectLayout } from "./layout.ts";

export * from "./spec.ts";
export * from "./grades.ts";

const layout = extract(inspectLayout);
export const pageFitsViewport = always(() => layout.current.overflow === 0);
export const controlsReachable = always(() => layout.current.blocked.length === 0);
export const controlsFit = always(() => layout.current.clipped.length === 0);
