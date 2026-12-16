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
import {
  BillingApiError,
  EMPTY_BILLING_ACCOUNT_META,
  fetchAccountEntitlements,
  type BillingAccountMeta,
} from '../lib/billingApi';
import {
  EMPTY_FREE_ENTITLEMENTS,
  resolveUserEntitlements,
  type UserEntitlements,
} from '../utils/entitlements';

export type EntitlementsStatus = 'idle' | 'loading' | 'loaded' | 'error';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  emailVerified: boolean;
  cloudProfile: CloudUserProfile | null;
  entitlements: UserEntitlements;
  entitlementsStatus: EntitlementsStatus;
  entitlementsError: string | null;
  billingAccount: BillingAccountMeta;
  refreshAuthUser: () => Promise<User | null>;
  refreshEntitlements: (
    forceTokenRefresh?: boolean
  ) => Promise<UserEntitlements | null>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  authReady: false,
  emailVerified: false,
  cloudProfile: null,
  entitlements: EMPTY_FREE_ENTITLEMENTS,
  entitlementsStatus: 'idle',
  entitlementsError: null,
  billingAccount: EMPTY_BILLING_ACCOUNT_META,
  refreshAuthUser: async () => null,
  refreshEntitlements: async () => null,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudProfile, setCloudProfile] = useState<CloudUserProfile | null>(
    null
  );
  const [entitlements, setEntitlements] = useState<UserEntitlements>(
    EMPTY_FREE_ENTITLEMENTS
  );
  const [entitlementsStatus, setEntitlementsStatus] =
    useState<EntitlementsStatus>('idle');
  const [entitlementsError, setEntitlementsError] = useState<string | null>(
    null
  );
  const [billingAccount, setBillingAccount] = useState<BillingAccountMeta>(
    EMPTY_BILLING_ACCOUNT_META
  );
  const [, setRefreshTick] = useState(0);

  const loadServerEntitlements = useCallback(
    async (
      firebaseUser: User | null,
      forceTokenRefresh = false
    ): Promise<UserEntitlements | null> => {
      if (!firebaseUser) {
        setEntitlements(EMPTY_FREE_ENTITLEMENTS);
        setBillingAccount(EMPTY_BILLING_ACCOUNT_META);
        setEntitlementsStatus('idle');
        setEntitlementsError(null);
        return EMPTY_FREE_ENTITLEMENTS;
      }

      setEntitlementsStatus('loading');
      setEntitlementsError(null);
      try {
        const res = await fetchAccountEntitlements(firebaseUser, {
          forceTokenRefresh,
        });
        setEntitlements(res.entitlements);
        setBillingAccount(res.billing);
        setEntitlementsStatus('loaded');
        return res.entitlements;
      } catch (error) {
        const msg =
          error instanceof BillingApiError
            ? error.message
            : 'No se pudieron verificar tus permisos comerciales con el servidor.';
        console.warn('Error consultando /api/account/entitlements:', error);
        setEntitlements(resolveUserEntitlements({ source: 'error' }));
        setBillingAccount(EMPTY_BILLING_ACCOUNT_META);
        setEntitlementsStatus('error');
        setEntitlementsError(msg);
        return null;
      }
    },
    []
  );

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
        void loadServerEntitlements(firebaseUser, false);
      } else {
        setCloudProfile(null);
        setEntitlements(EMPTY_FREE_ENTITLEMENTS);
        setBillingAccount(EMPTY_BILLING_ACCOUNT_META);
        setEntitlementsStatus('idle');
        setEntitlementsError(null);
      }
    });

    return () => unsubscribe();
  }, [loadUserProfile, loadServerEntitlements]);

  const refreshEntitlements = useCallback(
    async (forceTokenRefresh = false): Promise<UserEntitlements | null> => {
      const current = auth.currentUser ?? user;
      return loadServerEntitlements(current, forceTokenRefresh);
    },
    [loadServerEntitlements, user]
  );

  const refreshAuthUser = useCallback(async (): Promise<User | null> => {
    const current = auth.currentUser;
    if (!current) return null;

    await current.reload();
    await current.getIdToken(true);
    const reloaded = auth.currentUser;
    setUser(reloaded);
    setRefreshTick((t) => t + 1);
    if (reloaded) {
      await Promise.all([
        loadUserProfile(reloaded),
        loadServerEntitlements(reloaded, true),
      ]);
    }
    return reloaded;
  }, [loadUserProfile, loadServerEntitlements]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        emailVerified: Boolean(user?.emailVerified),
        cloudProfile,
        entitlements,
        entitlementsStatus,
        entitlementsError,
        billingAccount,
        refreshAuthUser,
        refreshEntitlements,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
