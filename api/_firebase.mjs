import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function parseServiceAccount() {
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) {
    const rawBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64?.trim();
    if (rawBase64) {
      raw = Buffer.from(rawBase64, 'base64').toString('utf8').trim();
    }
  }

  if (!raw) {
    return null;
  }

  // Strip accidental surrounding quotes from env-var paste (but not bare "type": ... fragments)
  if (
    (raw.startsWith("'") && raw.endsWith("'")) ||
    (raw.startsWith('"') && raw.endsWith('"') && !raw.startsWith('"{') && !raw.startsWith('"type"'))
  ) {
    raw = raw.slice(1, -1).trim();
  }

  // If the entire JSON was double-stringified (e.g. "{\"type\":...}")
  if (raw.startsWith('"{') && raw.endsWith('}"')) {
    raw = JSON.parse(raw);
    if (typeof raw === 'object' && raw !== null) {
      return raw;
    }
  }

  // If the user accidentally copied without outer braces (starts with "type":)
  if (!raw.startsWith('{') && raw.startsWith('"type"')) {
    raw = `{${raw}${raw.endsWith('}') ? '' : '}'}`;
  }

  const parsed = JSON.parse(raw);
  if (typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
}

export function isFirebaseConfigured() {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
      process.env.FIREBASE_SERVICE_ACCOUNT_BASE64?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim(),
  );
}

export function getAdminServices() {
  if (getApps().length === 0) {
    const serviceAccount = parseServiceAccount();
    if (serviceAccount) {
      initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID || 'roylux-one-order-5113e',
      });
    } else {
      initializeApp({
        projectId: process.env.FIREBASE_PROJECT_ID || 'roylux-one-order-5113e',
      });
    }
  }

  return {
    auth: getAuth(),
    db: getFirestore(),
  };
}
