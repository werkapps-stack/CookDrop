import { rm } from 'node:fs/promises'
import { resetDatabase } from '../helpers/db'

export default async function globalSetup() {
  await resetDatabase()
  await rm('.outbox', { recursive: true, force: true })
}
