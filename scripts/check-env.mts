/**
 * Checks the server's .env against the production rules in lib/env.ts, without building.
 * First step of the deploy script (docs/DEPLOY.md), so a missing variable is named up front.
 *   npm run env:check
 */
try {
  await import('../lib/env.ts')
  console.log('Environment OK.')
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
