import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import {
  createInitialHomebuyerWorkspace,
  type HomebuyerWorkspaceState,
} from '../utils/homebuyerKitEngine';
import {
  ACTIVE_CLOUD_SYNC_LIMITS,
  CloudSyncBlockedError,
  validateHomebuyerWorkspaceForCloudSync,
} from './cloudSyncLimits';

function getHomebuyerDocRef(uid: string) {
  return doc(db, 'users', uid, 'homebuyerWorkspace', 'default');
}

export async function loadHomebuyerWorkspaceFromCloud(
  uid: string
): Promise<HomebuyerWorkspaceState | null> {
  if (!isFirebaseConfigured || !uid) return null;
  const snap = await getDoc(getHomebuyerDocRef(uid));
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, unknown>;
  const fallback = createInitialHomebuyerWorkspace();

  return {
    buyer:
      data.buyer && typeof data.buyer === 'object'
        ? { ...fallback.buyer, ...(data.buyer as Record<string, unknown>) }
        : fallback.buyer,
    activeProperty:
      data.activeProperty && typeof data.activeProperty === 'object'
        ? {
            ...fallback.activeProperty,
            ...(data.activeProperty as Record<string, unknown>),
          }
        : fallback.activeProperty,
    savedProperties: Array.isArray(data.savedProperties)
      ? (data.savedProperties as HomebuyerWorkspaceState['savedProperties']).slice(0, 12)
      : [],
    bankOffers: Array.isArray(data.bankOffers)
      ? (data.bankOffers as HomebuyerWorkspaceState['bankOffers']).slice(0, 8)
      : fallback.bankOffers,
    completedTaskIds: Array.isArray(data.completedTaskIds)
      ? (data.completedTaskIds as string[]).slice(0, 60)
      : [],
    stageNotes:
      data.stageNotes && typeof data.stageNotes === 'object'
        ? (data.stageNotes as Record<string, string>)
        : {},
    earlyRepaymentAmount:
      typeof data.earlyRepaymentAmount === 'number'
        ? data.earlyRepaymentAmount
        : fallback.earlyRepaymentAmount,
    earlyRepaymentAtYear:
      typeof data.earlyRepaymentAtYear === 'number'
        ? data.earlyRepaymentAtYear
        : fallback.earlyRepaymentAtYear,
    updatedAt:
      typeof data.clientUpdatedAt === 'string'
        ? data.clientUpdatedAt
        : new Date().toISOString(),
  };
}

export async function saveHomebuyerWorkspaceToCloud(
  uid: string,
  workspace: HomebuyerWorkspaceState
): Promise<void> {
  if (!isFirebaseConfigured || !uid) return;
  const validation = validateHomebuyerWorkspaceForCloudSync(
    workspace,
    ACTIVE_CLOUD_SYNC_LIMITS
  );
  if (!validation.ok) {
    throw new CloudSyncBlockedError(
      'homebuyerWorkspace',
      'default',
      validation.blockedFields
    );
  }
  await setDoc(
    getHomebuyerDocRef(uid),
    {
      uid,
      buyer: workspace.buyer,
      activeProperty: workspace.activeProperty,
      savedProperties: workspace.savedProperties.slice(0, 12),
      bankOffers: workspace.bankOffers.slice(0, 8),
      completedTaskIds: workspace.completedTaskIds.slice(0, 60),
      stageNotes: workspace.stageNotes,
      earlyRepaymentAmount: workspace.earlyRepaymentAmount,
      earlyRepaymentAtYear: workspace.earlyRepaymentAtYear,
      clientUpdatedAt: workspace.updatedAt,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
