import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  signInAnonymously,
  type User,
} from 'firebase/auth';
import { connectAuthEmulator } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import type {
  BeginCheckoutInput,
  CheckoutStateResponse,
  PlaceOrderInput,
  PlaceOrderResponse,
  StartNewCheckoutInput,
} from '@roylux/shared';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-roylux-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'roylux-one-order.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'roylux-one-order',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'roylux-one-order.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '000000000000',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:000000000000:web:demo',
};

const FUNCTIONS_REGION = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';
const USE_EMULATORS = import.meta.env.VITE_USE_EMULATORS === 'true';
const API_TRANSPORT = import.meta.env.VITE_API_TRANSPORT || (USE_EMULATORS ? 'callable' : 'http');
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0]!;
export const auth = getAuth(app);
export const functions = getFunctions(app, FUNCTIONS_REGION);

let emulatorsConnected = false;
if (USE_EMULATORS && !emulatorsConnected) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  emulatorsConnected = true;
}

let authReadyPromise: Promise<User> | null = null;

export function ensureAnonymousUser(): Promise<User> {
  if (authReadyPromise) {
    return authReadyPromise;
  }
  authReadyPromise = (async () => {
    await setPersistence(auth, browserLocalPersistence);
    await auth.authStateReady();
    if (auth.currentUser) {
      return auth.currentUser;
    }
    const cred = await signInAnonymously(auth);
    return cred.user;
  })().catch((err) => {
    authReadyPromise = null;
    throw err;
  });
  return authReadyPromise;
}

export async function callWithRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const code = (err as { code?: string })?.code ?? '';
      const isTransient =
        code.includes('unavailable') ||
        code.includes('deadline-exceeded') ||
        code.includes('aborted');
      if (!isTransient || i === attempts - 1) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 200);
      await new Promise((r) => setTimeout(r, 250 * (i + 1) + jitter));
    }
  }
  throw lastError;
}

interface CallableError extends Error {
  code?: string;
}

function makeCallable<TInput, TOutput>(name: string): (data?: TInput) => Promise<{ data: TOutput }> {
  if (API_TRANSPORT === 'callable') {
    const fn = httpsCallable<TInput, TOutput>(functions, name);
    return (data?: TInput) => fn(data);
  }

  return async (data?: TInput): Promise<{ data: TOutput }> => {
    const user = await ensureAnonymousUser();
    const idToken = await user.getIdToken();

    const response = await fetch(`${API_BASE_URL}/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ data: data ?? null }),
    });

    const json = (await response.json().catch(() => null)) as
      | { data?: TOutput; error?: { code?: string; message?: string } }
      | null;

    if (!response.ok || !json || json.error) {
      const err: CallableError = new Error(
        json?.error?.message || `Request failed (${response.status})`,
      );
      err.code = json?.error?.code ? `functions/${json.error.code}` : 'functions/internal';
      throw err;
    }

    return { data: json.data as TOutput };
  };
}

export const callBeginCheckout = makeCallable<BeginCheckoutInput, CheckoutStateResponse>(
  'beginCheckout',
);

export const callPlaceOrder = makeCallable<PlaceOrderInput, PlaceOrderResponse>(
  'placeOrder',
);

export const callGetCheckout = makeCallable<{ checkoutId?: string } | undefined, CheckoutStateResponse>(
  'getCheckout',
);

export const callStartNewCheckout = makeCallable<StartNewCheckoutInput, CheckoutStateResponse>(
  'startNewCheckout',
);

export const callLabPrepareCheckout = makeCallable<undefined, CheckoutStateResponse>(
  'labPrepareCheckout',
);

export const callLabPlaceOrder = makeCallable<PlaceOrderInput, PlaceOrderResponse>(
  'labPlaceOrder',
);

export const callLabGetCheckout = makeCallable<{ checkoutId?: string } | undefined, CheckoutStateResponse>(
  'labGetCheckout',
);

export const callLabStartNewCheckout = makeCallable<{ previousConfirmedId: string }, CheckoutStateResponse>(
  'labStartNewCheckout',
);

export const callLabVerifyOrderCount = makeCallable<
  { checkoutId: string },
  { checkoutId: string; verifiedCount: number }
>('labVerifyOrderCount');
