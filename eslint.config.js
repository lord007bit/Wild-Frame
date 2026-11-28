import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // The app uses a mutable store singleton with a version counter and
      // useSyncExternalStore for reactivity, so direct mutation + notify() is
      // the intended pattern — not React state. immutability is a false fit here.
      'react-hooks/immutability': 'off',
      // Synchronous setState in effects is used for legitimate one-time init
      // (e.g. loading the save from IndexedDB); the rule is too aggressive for
      // this app's init/sync patterns.
      'react-hooks/set-state-in-effect': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      // `engine = this` registers the engine instance as a module singleton in
      // the constructor; this is intentional, not a `this`-aliasing workaround.
      '@typescript-eslint/no-this-alias': 'off',
    },
  },
  {
    // Node utility scripts run outside the browser.
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', process: 'readonly' },
    },
  },
);
