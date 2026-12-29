/**
 * Local and CI only: creates the bucket on SeaweedFS if it's missing.
 *   npm run storage:setup
 * Production needs nothing: Cookdrop uses a folder in an existing private AWS bucket and
 * never changes bucket settings or policies (DECISIONS D17).
 */
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3'

const { AWS_ENDPOINT, AWS_DEFAULT_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_BUCKET } = process.env
if (!AWS_ENDPOINT) throw new Error('AWS_ENDPOINT is not set: this script is for local SeaweedFS and CI only')
if (!AWS_DEFAULT_REGION || !AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY || !AWS_BUCKET) {
  throw new Error('AWS_* variables are not set')
}

const s3 = new S3Client({
  endpoint: AWS_ENDPOINT,
  region: AWS_DEFAULT_REGION,
  credentials: { accessKeyId: AWS_ACCESS_KEY_ID, secretAccessKey: AWS_SECRET_ACCESS_KEY },
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
})

try {
  await s3.send(new HeadBucketCommand({ Bucket: AWS_BUCKET }))
  console.log(`Bucket ${AWS_BUCKET} exists`)
} catch {
  await s3.send(new CreateBucketCommand({ Bucket: AWS_BUCKET }))
  console.log(`Created bucket ${AWS_BUCKET}`)
}
