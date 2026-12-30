// Controles de calidad (spec 0049). Lo que hoy incumple entra como aviso; se endurece por etapas.
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["build/", "node_modules/", ".worktrees/", ".claude/", "specs/", "skills/", ".agents/"] },
  js.configs.recommended,
  { files: ["**/*.{js,mjs}"], languageOptions: { globals: globals.node }, rules: { "no-unused-vars": "warn" } },
  { files: ["**/*.ts"], extends: [tseslint.configs.recommended] },
  {
    files: ["**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "warn", "@typescript-eslint/no-unused-vars": "warn" }
  },
  {
    rules: {
      "no-useless-assignment": "warn",
      "preserve-caught-error": "warn",
      "no-useless-escape": "warn",
      "no-irregular-whitespace": "warn",
      "prefer-const": "warn"
    }
  },
  // Caracteres de control buscados a propósito al validar entradas.
  { files: ["src/**/*.ts", "tests/**/*.mjs"], rules: { "no-control-regex": "off" } }
);
