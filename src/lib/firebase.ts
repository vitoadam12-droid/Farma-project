import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

let activeCompanyIdHeader: number | null = null;
let activeRoleViewHeader: string | null = null;

export function setApiContextHeaders(companyId: number | null, roleView: string | null) {
  activeCompanyIdHeader = companyId;
  activeRoleViewHeader = roleView;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (activeCompanyIdHeader !== null) {
    headers.set('X-Farma-Company-Id', String(activeCompanyIdHeader));
  }
  if (activeRoleViewHeader) {
    headers.set('X-Farma-Role-View', activeRoleViewHeader);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
