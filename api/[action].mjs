import { isValidEntityId } from '@roylux/shared';
import { HttpsError } from 'firebase-functions/v2/https';
import {
  assertUid,
  beginCheckoutCore,
  enforceLabCooldown,
  getCheckoutCore,
  placeOrderCore,
  startNewCheckoutCore,
} from '../functions/lib/checkoutCore.js';
import { getAdminServices, isFirebaseConfigured } from './_firebase.mjs';

const LAB_FIXED_SELECTION = {
  lines: [{ productId: 'roylux-hoodie-forest-green', size: 'L', quantity: 1 }],
  deliveryChoice: 'dhaka-sample',
  customerLabel: 'Lab Reviewer (Sample)',
};

const ERROR_STATUS_BY_CODE = {
  unauthenticated: 401,
  'permission-denied': 403,
  'invalid-argument': 400,
  'not-found': 404,
  'failed-precondition': 412,
  'resource-exhausted': 429,
  aborted: 409,
  unavailable: 503,
  'deadline-exceeded': 504,
  internal: 500,
};

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function getAction(req) {
  if (typeof req.query?.action === 'string' && req.query.action.length > 0) {
    return req.query.action;
  }
  const urlPath = (req.url || '').split('?')[0];
  const segments = urlPath.split('/').filter(Boolean);
  return segments[segments.length - 1] || '';
}

function parseBody(req) {
  if (req.body === undefined || req.body === null || req.body === '') {
    return undefined;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body);
  }
  if (typeof req.body === 'object') {
    return req.body;
  }
  return undefined;
}

function extractBearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export default async function handler(req, res) {
  const action = getAction(req);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (action === 'health' && req.method === 'GET') {
    const configured = isFirebaseConfigured();
    let credentialReady = false;
    let credentialError = null;
    if (configured) {
      try {
        getAdminServices();
        credentialReady = true;
      } catch (err) {
        credentialError =
          err instanceof Error ? err.message : 'Unable to initialize Firebase Admin credentials.';
      }
    }
    sendJson(res, 200, {
      ok: configured ? credentialReady : true,
      backend: 'vercel-serverless',
      configured,
      credentialReady,
      ...(credentialError ? { credentialError } : {}),
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, {
      error: {
        code: 'invalid-argument',
        message: 'Only POST requests are allowed for this endpoint.',
      },
    });
    return;
  }

  if (!isFirebaseConfigured()) {
    sendJson(res, 503, {
      error: {
        code: 'unavailable',
        message:
          'Backend is missing FIREBASE_SERVICE_ACCOUNT_JSON environment configuration on the server.',
      },
    });
    return;
  }

  let body;
  try {
    body = parseBody(req);
  } catch {
    sendJson(res, 400, {
      error: {
        code: 'invalid-argument',
        message: 'Invalid JSON request body.',
      },
    });
    return;
  }

  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new HttpsError('unauthenticated', 'Missing Firebase ID token.');
    }

    const { auth, db } = getAdminServices();
    let decoded;
    try {
      decoded = await auth.verifyIdToken(token);
    } catch {
      throw new HttpsError('unauthenticated', 'Invalid or expired Firebase ID token.');
    }

    const uid = assertUid(decoded.uid);
    const payload =
      body && typeof body === 'object' && 'data' in body ? body.data : body;

    let result;
    switch (action) {
      case 'beginCheckout':
        result = await beginCheckoutCore(db, uid, 'store', payload);
        break;
      case 'placeOrder':
        result = await placeOrderCore(db, uid, 'store', payload);
        break;
      case 'getCheckout':
        result = await getCheckoutCore(db, uid, 'store', payload);
        break;
      case 'startNewCheckout':
        result = await startNewCheckoutCore(db, uid, 'store', payload);
        break;
      case 'labPrepareCheckout': {
        const existing = await getCheckoutCore(db, uid, 'lab', null);
        if (existing.checkout && existing.checkout.status === 'READY') {
          result = existing;
          break;
        }
        await enforceLabCooldown(db, uid);
        if (existing.checkout && existing.checkout.status === 'CONFIRMED') {
          result = await startNewCheckoutCore(db, uid, 'lab', {
            previousConfirmedId: existing.checkout.checkoutId,
            ...LAB_FIXED_SELECTION,
          });
          break;
        }
        result = await beginCheckoutCore(db, uid, 'lab', LAB_FIXED_SELECTION);
        break;
      }
      case 'labPlaceOrder':
        result = await placeOrderCore(db, uid, 'lab', payload);
        break;
      case 'labGetCheckout':
        result = await getCheckoutCore(db, uid, 'lab', payload);
        break;
      case 'labStartNewCheckout': {
        if (!payload || typeof payload !== 'object' || !isValidEntityId(payload.previousConfirmedId)) {
          throw new HttpsError('invalid-argument', 'Invalid previousConfirmedId.');
        }
        await enforceLabCooldown(db, uid);
        result = await startNewCheckoutCore(db, uid, 'lab', {
          previousConfirmedId: payload.previousConfirmedId,
          ...LAB_FIXED_SELECTION,
        });
        break;
      }
      case 'labVerifyOrderCount': {
        if (!payload || typeof payload !== 'object' || !isValidEntityId(payload.checkoutId)) {
          throw new HttpsError('invalid-argument', 'Invalid checkoutId.');
        }
        const countSnap = await db
          .collection('labOrders')
          .where('uid', '==', uid)
          .where('checkoutId', '==', payload.checkoutId)
          .count()
          .get();
        result = {
          checkoutId: payload.checkoutId,
          verifiedCount: countSnap.data().count,
        };
        break;
      }
      default:
        sendJson(res, 404, {
          error: {
            code: 'not-found',
            message: `Unknown API action: ${action}`,
          },
        });
        return;
    }

    sendJson(res, 200, { data: result });
  } catch (err) {
    if (err instanceof HttpsError) {
      const status = ERROR_STATUS_BY_CODE[err.code] ?? 500;
      sendJson(res, status, {
        error: {
          code: err.code,
          message: err.message,
        },
      });
      return;
    }
    console.error('Unhandled API error in', action, err);
    sendJson(res, 500, {
      error: {
        code: 'internal',
        message: 'Unexpected server error.',
      },
    });
  }
}
