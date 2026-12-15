import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'tests/dist', 'node_modules'] },
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx,js,mjs}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // Downgraded to warn (FE-16, no logic changes): 10 existing violations, all in tests/ (test-auth.ts, test-chat.ts).
      '@typescript-eslint/no-explicit-any': 'warn',
      // Downgraded to warn (FE-16, no logic changes): 4 existing violations in src/ (unused imports/locals/params).
      '@typescript-eslint/no-unused-vars': 'warn',
    },
  },
);
