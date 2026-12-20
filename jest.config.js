/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  clearMocks: true,
  // rateLimiter.ts starts a module-level setInterval cleanup timer that
  // never gets unref'd, which otherwise keeps the test worker alive.
  forceExit: true,
};
