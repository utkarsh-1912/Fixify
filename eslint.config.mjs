import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals"),
  {
    rules: {
      // Purely cosmetic (quotes in JSX text); not worth blocking CI on.
      "react/no-unescaped-entities": "off",
      // The Next preset leaves this off, which hid calls to functions that did not exist.
      "no-undef": "error",
    },
  },
];

export default eslintConfig;
