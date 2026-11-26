import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Some tests play thousands of simulated games; give them room on a busy machine.
    testTimeout: 20000,
    // The Python side (ml/) has its own tests (pytest).
    exclude: ['**/node_modules/**', 'ml/**'],
  },
})
