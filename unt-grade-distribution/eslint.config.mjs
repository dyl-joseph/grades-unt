import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-syntax": ["warn", {
        selector: [
          "CallExpression[callee.type='Identifier'][callee.name='setTimeout']",
          "CallExpression[callee.property.name='setTimeout'][callee.computed=false]",
          "CallExpression[callee.property.value='setTimeout'][callee.computed=true]",
        ].join(", "),
        message: "Do you really need that setTimeout()?",
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
