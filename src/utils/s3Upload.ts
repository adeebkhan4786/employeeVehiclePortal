import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { config } from '../config';
import path from 'path';
import crypto from 'crypto';

const s3Client = new S3Client({
  region: config.s3.region,
  credentials: {
    accessKeyId: config.s3.accessKeyId,
    secretAccessKey: config.s3.secretAccessKey,
  },
});

/**
 * Allowed MIME types for employee_vehicle_portal document uploads.
 */
export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
];

/**
 * Maximum file size: 10MB
 */
export const MAX_FILE_SIZE = 10 * 1024 * 1024;

/**
 * Uploads a file buffer to S3 and returns the file location URL.
 */
export async function uploadToS3(
  file: Express.Multer.File,
  folder: string = 'employee_vehicle_portal-documents'
): Promise<string> {
  const fileExtension = path.extname(file.originalname);
  const uniqueName = `${config.env}/${folder}/${Date.now()}-${generateUniqueId()}${fileExtension}`;

  const command = new PutObjectCommand({
    Bucket: config.s3.bucketName,
    Key: uniqueName,
    Body: file.buffer,
    ContentType: file.mimetype,
  });

  await s3Client.send(command);

  const location = `${config.s3.basePath}/${uniqueName}`;
  return location;
}

/**
 * Generates an AWS S3 pre-signed GET URL for securely accessing a private S3 object.
 *
 * @param keyOrUrl - S3 object key or full S3 URL.
 * @param expiresIn - Expiration time in seconds (default: 3600 = 1 hour).
 * @returns Pre-signed S3 URL string.
 */
export async function signedS3Url(
  keyOrUrl: string,
  expiresIn: number = 3600
): Promise<string> {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') {
    return keyOrUrl || '';
  }

  const { accessKeyId, secretAccessKey, bucketName, region, basePath } = config.s3;
  if (!accessKeyId || !secretAccessKey || !bucketName) {
    return keyOrUrl;
  }

  try {
    // 1. Extract object key from URL or path
    let key = keyOrUrl.trim();

    if (key.startsWith('http://') || key.startsWith('https://')) {
      try {
        const parsedUrl = new URL(key);
        let pathname = decodeURIComponent(parsedUrl.pathname);
        if (pathname.startsWith('/')) {
          pathname = pathname.substring(1);
        }
        if (pathname.startsWith(`${bucketName}/`)) {
          pathname = pathname.substring(bucketName.length + 1);
        }
        key = pathname;
      } catch {
        if (basePath && key.startsWith(basePath)) {
          key = key.replace(new RegExp(`^${basePath}/?`), '');
        }
      }
    } else if (key.startsWith('/')) {
      key = key.substring(1);
    }

    if (!key) {
      return keyOrUrl;
    }

    // 2. Prepare timestamp and date strings
    const now = new Date();
    const datetime = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
    const date = datetime.substring(0, 8); // YYYYMMDD
    const effectiveRegion = region || 'ap-south-1';

    // 3. Determine host
    let host = `${bucketName}.s3.${effectiveRegion}.amazonaws.com`;
    if (basePath) {
      try {
        const parsedBasePath = new URL(basePath);
        host = parsedBasePath.host;
      } catch {
        // use default host
      }
    }

    // 4. Build canonical URI (URI encode each path segment)
    const canonicalUri = '/' + key
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');

    // 5. Build canonical query parameters
    const credentialScope = `${date}/${effectiveRegion}/s3/aws4_request`;
    const credentialParam = `${accessKeyId}/${credentialScope}`;

    const queryParams: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': credentialParam,
      'X-Amz-Date': datetime,
      'X-Amz-Expires': expiresIn.toString(),
      'X-Amz-SignedHeaders': 'host',
    };

    const canonicalQueryString = Object.keys(queryParams)
      .sort()
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(queryParams[k])}`)
      .join('&');

    // 6. Build Canonical Request
    const canonicalHeaders = `host:${host}\n`;
    const signedHeaders = 'host';
    const payloadHash = 'UNSIGNED-PAYLOAD';

    const canonicalRequest = [
      'GET',
      canonicalUri,
      canonicalQueryString,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    // 7. Build String to Sign
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      datetime,
      credentialScope,
      crypto.createHash('sha256').update(canonicalRequest, 'utf8').digest('hex'),
    ].join('\n');

    // 8. Calculate Signing Key & Signature
    const kDate = crypto.createHmac('sha256', `AWS4${secretAccessKey}`).update(date, 'utf8').digest();
    const kRegion = crypto.createHmac('sha256', kDate).update(effectiveRegion, 'utf8').digest();
    const kService = crypto.createHmac('sha256', kRegion).update('s3', 'utf8').digest();
    const kSigning = crypto.createHmac('sha256', kService).update('aws4_request', 'utf8').digest();

    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

    // 9. Return the full pre-signed URL
    return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
  } catch (error) {
    return keyOrUrl;
  }
}

/**
 * Alias for signedS3Url.
 */
export const getSignedS3Url = signedS3Url;

/**
 * Generates a simple unique identifier using timestamp and random string.
 */
function generateUniqueId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

