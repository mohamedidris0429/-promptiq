import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyAAQ-gqRtRyn6QZ3OltfOWbKW7G8w2skdg',
  authDomain: 'promptiq-ai-studio.firebaseapp.com',
  projectId: 'promptiq-ai-studio',
  storageBucket: 'promptiq-ai-studio.firebasestorage.app',
  messagingSenderId: '536200460539',
  appId: '1:536200460539:web:0071aee59389ea8989985e',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);

const googleProvider = new GoogleAuthProvider();

export async function signInWithGoogle() {
  // In Capacitor WebView, use redirect flow instead of popup.
  if ((window as any).Capacitor) {
    return await signInWithRedirect(auth, googleProvider);
  }
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err: any) {
    // Popups can be blocked in some browsers and in the Android WebView.
    if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/cancelled-popup-request') {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function finishRedirectSignIn() {
  try {
    // If running in Capacitor, attempt to complete the redirect sign-in.
    if ((window as any).Capacitor) {
      return await getRedirectResult(auth);
    }
    return null;
  } catch {
    return null;
  }
}


export function signOutGoogle() {
  return signOut(auth);
}

export function onAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export type { User };
