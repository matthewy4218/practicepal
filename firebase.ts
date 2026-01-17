// firebase.ts (put this at the project root, same level as package.json)
import { getApps, initializeApp } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyAUe6Xxx1xfI1ayQYeEFg6CU8MzPrF1vbI",
  authDomain: "practice-pal-a613d.firebaseapp.com",
  projectId: "practice-pal-a613d",
  storageBucket: "practice-pal-a613d.appspot.com", // <-- important
  messagingSenderId: "555959731711",
  appId: "1:555959731711:web:00c33ac6d3556c5c9013ca",
  measurementId: "G-SVVSJDTBS5",
};

// Initialize once (hot-reloads safe)
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

// Export services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Export ensureAuth
export async function ensureAuth() {
  if (!auth.currentUser) {
    await signInAnonymously(auth);
  }
  return auth.currentUser!;
}
