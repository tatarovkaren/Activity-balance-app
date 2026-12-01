const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');

module.exports = defineConfig([
  expoConfig,
  {
    // The dashboard bundle is generated from the linted Edge Function sources.
    ignores: ['dist/**', 'supabase/dashboard/**'],
  },
  {
    files: ['scripts/**/*.{cjs,mjs}', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['supabase/functions/**/*.ts'],
    rules: {
      // Deno resolves npm: imports in Edge Functions. Keep checking local imports.
      'import/no-unresolved': ['error', { ignore: ['^npm:'] }],
    },
  },
]);
