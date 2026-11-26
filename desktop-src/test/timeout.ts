/** Per test, shared by vitest.config.ts and the test helpers. Vitest's own 5 s is too short for the tests that
 *  mount the whole plugin when the machine is busy (module loading is real work, not fake time). */
export const TEST_TIMEOUT_MS = 30_000
/** Default bound of `until`: below the test's own timeout, so a wait that never holds fails with its own message
 *  instead of a bare test timeout. */
export const UNTIL_MS = 12_000
