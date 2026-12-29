import { initializeApp, getApps, getApp } from "firebase/app";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

// --- SAFEGUARD: Check if the config is loaded properly ---
if (typeof window !== "undefined" && !firebaseConfig.projectId) {
  console.error(
    "🔥 FIREBASE ERROR: Environment variables are missing! " +
    "Make sure your .env.local file is in the root directory and starts with NEXT_PUBLIC_"
  );
}

// Firebase is optional for client-side features. Avoid calling getApp() when
// configuration is absent, since it throws when no default app exists.
const app = firebaseConfig.projectId
  ? getApps().length
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

export const db = app ? getDatabase(app) : null;
