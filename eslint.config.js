/* Lint for everything WE write in this repo. Not linted: the copy of Pricing-App (frontend/src, frontend/public and the
 * copied frontend/tests) — that code is Pricing-App's, copied byte for byte, and is changed there, not here.
 * The page's Advertising, Inventory and Reimbursement files get a check of their own: tools/check-page-code.js. */
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const node = {
  process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly', URLSearchParams: 'readonly',
  setTimeout: 'readonly', clearTimeout: 'readonly', setImmediate: 'readonly', fetch: 'readonly', Response: 'readonly',
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**', '**/dist/**',
      'frontend/src/**', 'frontend/public/**',
      'frontend/vendor/**',   // copies of ridhi-apps files (frontend/vendor/*/FROM.txt), never edited here
      'frontend/tests/**/*', '!frontend/tests/sellora-*.js',   // our own tests and their helpers ARE linted
    ],
  },
  js.configs.recommended,
  {
    files: ['backend/**/*.ts', 'tools/**/*.ts'],
    extends: [tseslint.configs.recommended],
    languageOptions: { globals: node },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    /* Modules never talk to the database directly: they use the stores in core/ (docs/providers.md). The full check, with
     * .from(<table>) / .rpc( / .storage, is backend/test/no-db-in-modules.test.ts. */
    files: ['backend/src/modules/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['@supabase/*'], message: 'Modules never import the Supabase client: use a store in core/ (docs/providers.md).' },
        { group: ['**/core/db/supabase', '**/core/db/supabase.ts'], message: 'Modules never use the database client: use a store in core/ (docs/providers.md).' },
      ] }],
    },
  },
  {
    files: ['frontend/scripts/**/*.js', 'frontend/tests/sellora-*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...node, require: 'readonly', module: 'writable', __dirname: 'readonly', __filename: 'readonly' } },
  },
  {
    files: ['frontend/config/**/*.js', 'frontend/runtime/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { window: 'writable', URL: 'readonly' } },
  },
  {
    files: ['tools/**/*.js', 'eslint.config.js'],
    languageOptions: { sourceType: 'module', globals: node },
  },
);
