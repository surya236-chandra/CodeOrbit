import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**', '.git/**']
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.node
      }
    },
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      'no-empty': ['error', { allowEmptyCatch: false }]
    }
  },
  {
    // Architecture Boundary Guard (TC-ARCH-P0-06 & AH-05):
    // 1. Backend modules must NEVER import another module's internal repository/model directly (only index.js/ts).
    // 2. server/ must NEVER import dockerode (ADR-004 / G5).
    files: ['server/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'dockerode',
              message:
                'ADR-004 violation: server/ must never touch Docker directly. Dispatch via runner/.'
            }
          ],
          patterns: [
            {
              group: [
                '../modules/*/*',
                '!../modules/*/index.js',
                '!../modules/*/index.ts',
                '../../modules/*/*',
                '!../../modules/*/index.js',
                '!../../modules/*/index.ts',
                '../../../modules/*/*',
                '!../../../modules/*/index.js',
                '!../../../modules/*/index.ts'
              ],
              message:
                'Module boundary violation: import another backend module only through its index.ts public API.'
            },
            {
              group: ['../*/repository*', '../*/model*', '../*/controller*', '../*/routes*'],
              message:
                'Module boundary violation: cross-module imports must go through <module>/index.ts.'
            }
          ]
        }
      ]
    }
  },
  {
    // Frontend isolation guard (docs/01-architecture.md §5.2):
    // Features must not import other features directly.
    files: ['client/src/features/**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser
      }
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^\\.\\./(?!\\.\\./(shared-ui|services|hooks|lib|copy|app)/)',
              message:
                'Frontend isolation violation: features may import only from shared-ui, services, hooks, lib, copy, app/store, or @codeorbit/shared — never another feature.'
            }
          ]
        }
      ]
    }
  }
);
