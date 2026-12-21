import { execFileSync } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { resetDatabase } from '../helpers/db'
import { testEnv } from '../helpers/env'

export default async function globalSetup() {
  await resetDatabase()
  await rm('.outbox', { recursive: true, force: true })
  // Same script as production setup, pointed at the test bucket.
  execFileSync(process.execPath, ['scripts/storage-setup.mts'], {
    env: { ...process.env, ...testEnv },
    stdio: 'ignore',
  })
}
