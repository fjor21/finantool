import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import {
  createEmptyPersonalFinanceWorkspace,
  type PersonalFinanceWorkspace,
} from '../utils/personalFinanceEngine';

function getWorkspaceDocRef(uid: string) {
  return doc(db, 'users', uid, 'personalFinance', 'workspace');
}

export async function loadPersonalFinanceWorkspaceFromCloud(
  uid: string
): Promise<PersonalFinanceWorkspace | null> {
  if (!isFirebaseConfigured || !uid) return null;
  const snap = await getDoc(getWorkspaceDocRef(uid));
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, unknown>;
  const empty = createEmptyPersonalFinanceWorkspace();

  const profile =
    data.profile && typeof data.profile === 'object'
      ? { ...empty.profile, ...(data.profile as Record<string, unknown>) }
      : empty.profile;

  return {
    profile,
    transactions: Array.isArray(data.transactions)
      ? (data.transactions as PersonalFinanceWorkspace['transactions']).slice(0, 500)
      : [],
    goals: Array.isArray(data.goals)
      ? (data.goals as PersonalFinanceWorkspace['goals']).slice(0, 30)
      : [],
    snapshots: Array.isArray(data.snapshots)
      ? (data.snapshots as PersonalFinanceWorkspace['snapshots']).slice(0, 120)
      : [],
    updatedAt:
      typeof data.clientUpdatedAt === 'string'
        ? data.clientUpdatedAt
        : new Date().toISOString(),
  };
}

export async function savePersonalFinanceWorkspaceToCloud(
  uid: string,
  workspace: PersonalFinanceWorkspace
): Promise<void> {
  if (!isFirebaseConfigured || !uid) return;
  const payload = {
    uid,
    profile: workspace.profile,
    transactions: workspace.transactions.slice(0, 500),
    goals: workspace.goals.slice(0, 30),
    snapshots: workspace.snapshots.slice(0, 120),
    clientUpdatedAt: workspace.updatedAt,
    updatedAt: serverTimestamp(),
  };
  await setDoc(getWorkspaceDocRef(uid), payload, { merge: true });
}
