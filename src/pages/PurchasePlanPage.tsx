import React, { useEffect, useState } from 'react';
import { type AppRoute } from '../utils/finance';
import { type FinanToolPersistedState } from '../hooks/useFinanToolState';
import { useAuth } from '../contexts/AuthContext';
import { usePurchasePlansStore } from '../hooks/usePurchasePlansStore';
import {
  BillingApiError,
  downloadProtectedPurchasePlanPdf,
} from '../lib/billingApi';
import { canAccessFeature } from '../utils/entitlements';
import { PurchasePlanWizard } from '../components/purchasePlan/PurchasePlanWizard';
import { PurchasePlanDashboard } from '../components/purchasePlan/PurchasePlanDashboard';

interface PurchasePlanPageProps {
  finanToolState: FinanToolPersistedState;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode?: 'login' | 'register', contextMessage?: string) => void;
}

export const PurchasePlanPage: React.FC<PurchasePlanPageProps> = ({
  finanToolState,
  onNavigate,
  onOpenAuth,
}) => {
  const { user, authReady, emailVerified, entitlements } = useAuth();
  const isPremium = entitlements.activePlan === 'premium';

  const {
    plans,
    activePlan,
    activeSnapshots,
    syncStatus,
    syncError,
    blockedFields,
    lastSavedAt,
    setActivePlanId,
    updateActivePlan,
    savePlanNow,
    toggleTask,
    createPlanScenario,
    deletePlanScenario,
    importFromFinanToolState,
    addSavingsSnapshot,
    removeSavingsSnapshot,
  } = usePurchasePlansStore(user, authReady, isPremium);

  const [wizardOpen, setWizardOpen] = useState<boolean>(
    () => !activePlan.wizardCompleted
  );
  const manualWizardEditRef = React.useRef(false);
  const lastAccountUidRef = React.useRef<string | null>(user?.uid ?? null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    const currentUid = user?.uid ?? null;
    if (lastAccountUidRef.current !== currentUid) {
      lastAccountUidRef.current = currentUid;
      manualWizardEditRef.current = false;
      setWizardOpen(!activePlan.wizardCompleted);
      return;
    }
    if (
      !manualWizardEditRef.current &&
      (syncStatus === 'synced' ||
        syncStatus === 'blocked' ||
        syncStatus === 'rules_pending' ||
        syncStatus === 'error')
    ) {
      setWizardOpen(!activePlan.wizardCompleted);
    }
  }, [user?.uid, activePlan.id, activePlan.wizardCompleted, syncStatus]);

  const handleDownloadPdf = async () => {
    setPdfError(null);

    if (!user) {
      onOpenAuth(
        'login',
        'Inicia sesión con tu cuenta FinanTool Premium para descargar tu informe personalizado en PDF.'
      );
      return;
    }

    if (!emailVerified) {
      setPdfError(
        'Verifica tu correo electrónico en «Mi cuenta» antes de generar informes PDF protegidos.'
      );
      return;
    }

    if (!canAccessFeature(entitlements, 'purchase_plan_pdf')) {
      setPdfError(
        'La descarga del informe PDF personalizado de «Mi plan de compra» requiere FinanTool Premium (7,99 €/mes).'
      );
      return;
    }

    setPdfLoading(true);
    try {
      await downloadProtectedPurchasePlanPdf(user, activePlan, activeSnapshots);
    } catch (error) {
      if (error instanceof BillingApiError) {
        setPdfError(error.message);
      } else {
        setPdfError('No se pudo descargar el informe PDF en este momento.');
      }
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      {wizardOpen ? (
        <PurchasePlanWizard
          key={activePlan.id}
          initialPlan={activePlan}
          onChangeDraft={(patch) => updateActivePlan(patch)}
          onSaveDraftAndExit={(draft) => {
            manualWizardEditRef.current = false;
            savePlanNow({ ...draft, wizardCompleted: false });
            setWizardOpen(false);
          }}
          onCompleteWizard={(completedPlan) => {
            manualWizardEditRef.current = false;
            savePlanNow({ ...completedPlan, wizardCompleted: true });
            setWizardOpen(false);
          }}
          canCancel={activePlan.wizardCompleted}
          onCancel={() => {
            manualWizardEditRef.current = false;
            setWizardOpen(false);
          }}
        />
      ) : (
        <PurchasePlanDashboard
          plans={plans}
          activePlan={activePlan}
          activeSnapshots={activeSnapshots}
          entitlements={entitlements}
          syncStatus={syncStatus}
          syncError={syncError}
          blockedFields={blockedFields}
          lastSavedAt={lastSavedAt}
          isAuthenticated={Boolean(user)}
          emailVerified={emailVerified}
          pdfLoading={pdfLoading}
          pdfError={pdfError}
          onSelectPlan={(planId) => {
            setActivePlanId(planId);
            setPdfError(null);
          }}
          onUpdatePlan={(patch) => updateActivePlan(patch)}
          onOpenWizard={() => {
            manualWizardEditRef.current = true;
            setWizardOpen(true);
          }}
          onSyncFromCalculators={() => importFromFinanToolState(finanToolState)}
          onToggleTask={toggleTask}
          onCreateScenario={createPlanScenario}
          onDeleteScenario={deletePlanScenario}
          onAddSnapshot={addSavingsSnapshot}
          onRemoveSnapshot={removeSavingsSnapshot}
          onDownloadPdf={() => void handleDownloadPdf()}
          onNavigate={onNavigate}
          onOpenAuth={onOpenAuth}
        />
      )}

      <div className="mt-8 pt-5 border-t border-[#E6ECE9] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#64748B]">
        <span>¿Tienes dudas sobre tu plan o quieres explorar alternativas con tus cifras?</span>
        <button
          type="button"
          onClick={() => onNavigate('asistente')}
          className="font-semibold text-[#0D9468] hover:underline whitespace-nowrap self-start sm:self-auto"
        >
          Abrir Asistente IA
        </button>
      </div>
    </div>
  );
};
