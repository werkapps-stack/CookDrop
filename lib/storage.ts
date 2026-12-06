import 'server-only'
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { env } from '@/lib/env'

export const s3 = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  forcePathStyle: true,
  // Newer SDK defaults send checksums some S3-compatible stores reject.
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
})

/** Stores a public, immutable object. Keys are random, so caching forever is safe. */
export async function putPublicObject(key: string, body: Buffer, contentType: string): Promise<void> {
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_PUBLIC_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  )
}

/** Best effort: a leftover file costs cents; a failed save would cost the user's work. */
export async function deletePublicObject(key: string | null | undefined): Promise<void> {
  if (!key) return
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: env.S3_PUBLIC_BUCKET, Key: key }))
  } catch (error) {
    console.warn('[storage] delete failed', error instanceof Error ? error.name : 'unknown')
  }
}
