import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import security from 'eslint-plugin-security';

export default [
  { ignores: ['dist-demo/**', 'dist-web/**', 'tools/deck/**', '**/node_modules/**', '**/dist/**', '**/.expo/**'] },
  js.configs.recommended,
  security.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    plugins: { react },
    languageOptions: {
      ecmaVersion: 2023, sourceType: 'module',
      globals: { ...globals.node, ...globals.browser, fetch: 'readonly', AbortSignal: 'readonly' },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'react/jsx-no-undef': 'error', // catches components used in JSX but never imported (the linter's plain no-undef misses these)
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
      'security/detect-object-injection': 'off',
    },
  },
];
