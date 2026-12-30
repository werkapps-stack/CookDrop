import 'server-only'
import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { env } from '@/lib/env'

/**
 * Object storage (DECISIONS D17). Production: a folder (`STORAGE_PREFIX/`) in a private AWS
 * bucket shared with other apps, so nothing here ever reads, lists or changes anything outside
 * that folder. Locally and in CI: SeaweedFS through AWS_ENDPOINT. Paths stored in the database
 * never include the prefix: `<creator id>/<kind>/<uuid>.webp`.
 */
const s3 = new S3Client({
  region: env.AWS_DEFAULT_REGION,
  credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY },
  ...(env.AWS_ENDPOINT && { endpoint: env.AWS_ENDPOINT }),
  forcePathStyle: env.AWS_USE_PATH_STYLE_ENDPOINT,
  // Newer SDK defaults send checksums some S3-compatible stores (SeaweedFS) reject; AWS accepts both.
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
})

const key = (path: string) => `${env.STORAGE_PREFIX}/${path}`

/** Stores an immutable object. Paths are random, so it can be cached forever. */
export async function putObject(path: string, body: Buffer, contentType: string): Promise<void> {
  await s3.send(
    new PutObjectCommand({
      Bucket: env.AWS_BUCKET,
      Key: key(path),
      Body: body,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  )
}

/** Null when the object doesn't exist. */
export async function getObject(path: string) {
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: env.AWS_BUCKET, Key: key(path) }))
    if (!res.Body) return null
    return { body: res.Body.transformToWebStream(), length: res.ContentLength, etag: res.ETag }
  } catch (error) {
    if (error instanceof NoSuchKey) return null
    throw error
  }
}

/**
 * Never throws: a failed delete must not fail the user's save. Returns false on failure so the
 * caller can keep track of the file and retry later (lib/dal/uploads.ts). Deleting a file that's
 * already gone counts as success.
 */
export async function deleteObject(path: string): Promise<boolean> {
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: env.AWS_BUCKET, Key: key(path) }))
    return true
  } catch (error) {
    console.warn('[storage] delete failed', error instanceof Error ? error.name : 'unknown')
    return false
  }
}
