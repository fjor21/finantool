import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import {
  CloudUserProfile,
  ensureUserProfileDocument,
} from '../lib/firestoreSync';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  emailVerified: boolean;
  cloudProfile: CloudUserProfile | null;
  refreshAuthUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  authReady: false,
  emailVerified: false,
  cloudProfile: null,
  refreshAuthUser: async () => null,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudProfile, setCloudProfile] = useState<CloudUserProfile | null>(
    null
  );
  const [, setRefreshTick] = useState(0);

  const loadUserProfile = useCallback(async (firebaseUser: User) => {
    try {
      const profile = await ensureUserProfileDocument(firebaseUser);
      setCloudProfile(profile);
    } catch (error) {
      console.warn(
        'No se pudo inicializar o leer el perfil de usuario en Firestore:',
        error
      );
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser) {
        void loadUserProfile(firebaseUser);
      } else {
        setCloudProfile(null);
      }
    });

    return () => unsubscribe();
  }, [loadUserProfile]);

  const refreshAuthUser = useCallback(async (): Promise<User | null> => {
    const current = auth.currentUser;
    if (!current) return null;

    await current.reload();
    await current.getIdToken(true);
    const reloaded = auth.currentUser;
    setUser(reloaded);
    setRefreshTick((t) => t + 1);
    if (reloaded) {
      await loadUserProfile(reloaded);
    }
    return reloaded;
  }, [loadUserProfile]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        emailVerified: Boolean(user?.emailVerified),
        cloudProfile,
        refreshAuthUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
