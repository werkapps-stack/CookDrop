/**
 * Creates the public bucket (if missing) and allows anonymous reads of its objects.
 *   node --env-file=.env.local scripts/storage-setup.mts
 * On Hetzner, you can also create the bucket and set it public in the console instead.
 */
import { CreateBucketCommand, HeadBucketCommand, PutBucketPolicyCommand, S3Client } from '@aws-sdk/client-s3'

const { S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_PUBLIC_BUCKET } = process.env
if (!S3_ENDPOINT || !S3_REGION || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY || !S3_PUBLIC_BUCKET) {
  throw new Error('S3_* variables are not set')
}

const s3 = new S3Client({
  endpoint: S3_ENDPOINT,
  region: S3_REGION,
  credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
})

try {
  await s3.send(new HeadBucketCommand({ Bucket: S3_PUBLIC_BUCKET }))
  console.log(`Bucket ${S3_PUBLIC_BUCKET} exists`)
} catch {
  await s3.send(new CreateBucketCommand({ Bucket: S3_PUBLIC_BUCKET }))
  console.log(`Created bucket ${S3_PUBLIC_BUCKET}`)
}

await s3.send(
  new PutBucketPolicyCommand({
    Bucket: S3_PUBLIC_BUCKET,
    Policy: JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        { Effect: 'Allow', Principal: '*', Action: ['s3:GetObject'], Resource: [`arn:aws:s3:::${S3_PUBLIC_BUCKET}/*`] },
      ],
    }),
  }),
)
console.log('Public read policy set')
