// Flat ESLint config shared by both workspaces (ARCHITECTURE §10 dependency rules).
// Workspaces run: eslint --config ../../eslint.config.mjs .
import globals from "globals";
import tseslint from "typescript-eslint";

const PLATFORM_FREE_MESSAGE =
  "packages/core must stay platform-free: no expo-*, react-native or react imports (ARCHITECTURE §10).";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/android/**",
      "**/ios/**",
      "**/dist/**",
      "**/build/**",
      "**/.expo/**",
      "**/patches/**",
      "**/*.d.ts",
      "dsh/**",
      "tools/**",
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: { ecmaVersion: 2022, sourceType: "module" },
    },
    rules: {
      // AGENTS.md §5: no undocumented any.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": [
        "warn",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      eqeqeq: ["error", "always"],
      "no-var": "error",
      "prefer-const": "error",
    },
  },
  {
    // 依赖方向铁律：core 内不许出现 expo-* / react-native / react（ARCHITECTURE §10）。
    files: ["packages/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["expo", "expo/*", "expo-*", "react", "react/*", "react-*"],
              message: PLATFORM_FREE_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.js", "**/*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    files: ["**/*.mjs"],
    languageOptions: {
      sourceType: "module",
      globals: { ...globals.node },
    },
  },
);
