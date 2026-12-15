import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import appletConfig from '../../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  code?: string | null;
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    providerIds?: string[];
  };
}

const firebaseConfig = {
  apiKey:
    (typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_FIREBASE_API_KEY) ||
    appletConfig.apiKey,
  authDomain:
    (typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN) ||
    appletConfig.authDomain,
  projectId:
    (typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_FIREBASE_PROJECT_ID) ||
    appletConfig.projectId,
  storageBucket:
    (typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET) ||
    appletConfig.storageBucket,
  messagingSenderId:
    (typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID) ||
    appletConfig.messagingSenderId,
  appId:
    (typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_FIREBASE_APP_ID) ||
    appletConfig.appId,
};

export const firestoreDatabaseId =
  (typeof import.meta !== 'undefined' &&
    import.meta.env?.VITE_FIREBASE_DATABASE_ID) ||
  appletConfig.firestoreDatabaseId;

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.authDomain &&
    firestoreDatabaseId
);

export const firebaseApp: FirebaseApp = initializeApp(firebaseConfig);
export const auth: Auth = getAuth(firebaseApp);
export const db: Firestore = getFirestore(firebaseApp, firestoreDatabaseId);

if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn('No se pudo configurar la persistencia local de sesión:', err);
  });

  // Startup connectivity check recommended for Cloud Firestore
  (async function testConnection() {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('the client is offline')
      ) {
        console.error(
          'Error de conexión con Firestore: revisa la configuración de Firebase.'
        );
      }
    }
  })();
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : null;

  const errInfo: FirestoreErrorInfo = {
    code,
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      providerIds:
        auth.currentUser?.providerData
          ?.map((provider) => provider.providerId)
          .filter(Boolean) || [],
    },
  };
  console.error('[FinanTool Firestore Diagnostic]', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const credential = await createUserWithEmailAndPassword(
    auth,
    email.trim(),
    password
  );
  const cleanName = displayName.trim().slice(0, 100);
  if (cleanName) {
    await updateProfile(credential.user, { displayName: cleanName });
  }
  await sendEmailVerification(credential.user);
  return credential.user;
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<User> {
  const credential = await signInWithEmailAndPassword(
    auth,
    email.trim(),
    password
  );
  return credential.user;
}

export async function loginWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('No hay ninguna sesión activa.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function logoutAccount(): Promise<void> {
  await signOut(auth);
}

export function translateFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'El formato del correo electrónico no es válido.';
    case 'auth/user-disabled':
      return 'Esta cuenta ha sido deshabilitada.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Correo electrónico o contraseña incorrectos.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo electrónico.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.';
    case 'auth/operation-not-allowed':
      return 'El acceso con correo y contraseña aún no está habilitado en la consola de Firebase de este proyecto.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de acceso antes de completar el inicio de sesión.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana emergente. Permite ventanas emergentes para continuar.';
    case 'auth/unauthorized-domain':
      return 'Este dominio no está autorizado en Firebase Authentication (Authorized domains).';
    case 'auth/network-request-failed':
      return 'Error de red al conectar con Firebase. Comprueba tu conexión.';
    default: {
      if (error instanceof Error) {
        try {
          const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
          if (parsed && parsed.operationType && parsed.path) {
            return `No se pudo completar la operación en Firestore (${parsed.operationType} en ${parsed.path}).`;
          }
        } catch {
          // Not serialized JSON diagnostic
        }
        return error.message;
      }
      return 'No se pudo completar la operación de autenticación.';
    }
  }
}
