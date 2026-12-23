import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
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
import { refreshUserVerificationSession } from '../lib/emailVerification';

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

const FOCUS_RELOAD_THROTTLE_MS = 3_000;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  // Explicit React state so in-place Firebase User.reload() mutations always trigger re-renders
  const [emailVerified, setEmailVerified] = useState(false);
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

  const lastLoadedIdentityRef = useRef<{
    uid: string | null;
    emailVerified: boolean;
  }>({ uid: null, emailVerified: false });
  const lastFocusSyncAtRef = useRef<number>(0);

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
        if (res.emailVerified) {
          setEmailVerified(true);
        }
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

  const refreshEntitlements = useCallback(
    async (forceTokenRefresh = false): Promise<UserEntitlements | null> => {
      const current = auth.currentUser ?? user;
      return loadServerEntitlements(current, forceTokenRefresh);
    },
    [loadServerEntitlements, user]
  );

  const refreshAuthUser = useCallback(async (): Promise<User | null> => {
    const current = auth.currentUser;
    if (!current) {
      setUser(null);
      setEmailVerified(false);
      return null;
    }

    const refreshed = await refreshUserVerificationSession(
      current,
      () => auth.currentUser
    );
    const reloadedUser = refreshed.user;

    setUser(reloadedUser);
    setEmailVerified(refreshed.emailVerified);
    setRefreshTick((t) => t + 1);
    lastLoadedIdentityRef.current = {
      uid: reloadedUser?.uid ?? null,
      emailVerified: refreshed.emailVerified,
    };

    if (reloadedUser) {
      await Promise.all([
        loadUserProfile(reloadedUser),
        loadServerEntitlements(reloadedUser, true),
      ]);
    }
    return reloadedUser;
  }, [loadUserProfile, loadServerEntitlements]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onIdTokenChanged(auth, (firebaseUser) => {
      const nextUid = firebaseUser?.uid ?? null;
      const nextVerified = Boolean(firebaseUser?.emailVerified);
      const prev = lastLoadedIdentityRef.current;

      setUser(firebaseUser);
      setEmailVerified(nextVerified);
      setAuthReady(true);

      if (firebaseUser) {
        const identityChanged =
          prev.uid !== nextUid || prev.emailVerified !== nextVerified;
        if (identityChanged) {
          lastLoadedIdentityRef.current = {
            uid: nextUid,
            emailVerified: nextVerified,
          };
          void loadUserProfile(firebaseUser);
          void loadServerEntitlements(firebaseUser, nextVerified && !prev.emailVerified);
        }
      } else {
        lastLoadedIdentityRef.current = { uid: null, emailVerified: false };
        setCloudProfile(null);
        setEntitlements(EMPTY_FREE_ENTITLEMENTS);
        setBillingAccount(EMPTY_BILLING_ACCOUNT_META);
        setEntitlementsStatus('idle');
        setEntitlementsError(null);
      }
    });

    return () => unsubscribe();
  }, [loadUserProfile, loadServerEntitlements]);

  // Automatically check fresh verification status when returning to the tab while unverified
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof document === 'undefined' ||
      !isFirebaseConfigured ||
      !user ||
      emailVerified
    ) {
      return;
    }

    const syncIfVerifiedInBackground = async () => {
      const now = Date.now();
      if (now - lastFocusSyncAtRef.current < FOCUS_RELOAD_THROTTLE_MS) {
        return;
      }
      lastFocusSyncAtRef.current = now;

      const current = auth.currentUser;
      if (!current || current.emailVerified) {
        if (current?.emailVerified) {
          await refreshAuthUser();
        }
        return;
      }

      try {
        await current.reload();
        if (auth.currentUser?.emailVerified) {
          await refreshAuthUser();
        }
      } catch {
        // Ignore transient network errors during passive focus checks
      }
    };

    const handleFocus = () => {
      void syncIfVerifiedInBackground();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncIfVerifiedInBackground();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, emailVerified, refreshAuthUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        emailVerified,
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
