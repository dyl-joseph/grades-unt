import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    ignores: ["**/*.test.*", "integration/**", "src/hooks/useDebounce.ts", "src/lib/theme.ts"],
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
  {
    files: ["tools/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
