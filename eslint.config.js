// Lint only new verification surfaces so we fail on new issues without mass-fixing legacy app code.
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'cause/**',
      'eisenkind/**',
      'public/**',
      'server/**',
      'views/**',
      'test-results/**',
      'playwright-report/**',
      'tests/**/*.png',
      'tests/**/__screenshots__/**'
    ]
  },
  js.configs.recommended,
  {
    files: ['tests/**/*.js', 'scripts/**/*.{js,mjs}', 'playwright.config.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        ...globals.browser
      }
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'no-console': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        ...globals.node
      }
    }
  }
];
