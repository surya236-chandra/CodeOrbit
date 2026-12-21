import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@codeorbit/shared': path.resolve(rootDir, 'shared/src/index.ts')
    }
  },
  test: {
    globals: false,
    environment: 'node',
    include: [
      'shared/**/*.test.ts',
      'server/**/*.test.ts',
      'client/**/*.test.ts',
      'runner/**/*.test.ts',
      'terminal-service/**/*.test.ts'
    ],
    testTimeout: 30000,
    hookTimeout: 120000
  }
});
