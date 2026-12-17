import React, { useState } from 'react';
import { type User } from 'firebase/auth';
import { ArrowRight, ChevronDown, Home } from 'lucide-react';
import {
  AppRoute,
  MortgageInputs,
  PurchaseCostsInputs,
  SavingsInputs,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  formatEUR,
  formatMonthsDuration,
  formatPercentES,
} from '../utils/finance';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { PricingSection } from '../components/PricingSection';
import { OnboardingGuide } from '../components/OnboardingGuide';
import { type StripeProductChoice } from '../lib/billingApi';

interface HomePageProps {
  state: FinanToolPersistedState;
  onNavigate: (route: AppRoute) => void;
  onUpdateMortgage: (patch: Partial<MortgageInputs>) => void;
  onUpdatePurchaseCosts: (patch: Partial<PurchaseCostsInputs>) => void;
  onUpdateSavings: (patch: Partial<SavingsInputs>) => void;
  onSetOnboarding: (patch: {
    onboardingDismissed?: boolean;
    onboardingCompleted?: boolean;
  }) => void;
  user?: User | null;
  onOpenAuth?: (mode?: 'login' | 'register', contextMessage?: string) => void;
  onRequireAuth?: (product?: StripeProductChoice) => void;
}

const HERO_IMAGE_PATH = '/src/assets/images/hero_spanish_home_1797359334278.jpg';

const FAQ_ITEMS = [
  {
    q: '¿Cuánto dinero necesito ahorrado antes de pedir una hipoteca en España?',
    a: 'Por regla general, las entidades suelen financiar hasta el 80 % del menor valor entre tasación y compraventa. Eso implica aportar un 20 % de entrada más un margen adicional para impuestos (ITP o IVA+AJD) y gastos de notaría, registro, tasación y gestoría, que suele oscilar entre el 8 % y el 12 % según la comunidad autónoma.',
  },
  {
    q: '¿Qué es el ratio de endeudamiento y por qué se suele usar el 35 %?',
    a: 'El ratio de endeudamiento mide qué porcentaje de tus ingresos netos mensuales destinas al pago de deudas (nueva cuota hipotecaria más préstamos vigentes). Muchas entidades toman entre el 30 % y el 35 % como referencia prudencial, aunque en FinanTool puedes ajustar este supuesto libremente.',
  },
  {
    q: '¿Los impuestos y gastos de compra que muestra FinanTool son oficiales?',
    a: 'No. Cada comunidad autónoma fija sus propios tipos de ITP y AJD, así como bonificaciones para menores de 35 años, vivienda habitual, familias numerosas o VPO. FinanTool te ofrece supuestos configurables para estimar tu presupuesto, pero debes verificar el tipo exacto en la agencia tributaria de tu comunidad o con una notaría.',
  },
  {
    q: '¿FinanTool concede hipotecas o muestra ofertas reales de bancos?',
    a: 'No. FinanTool es una herramienta independiente de planificación financiera personal. No somos un bróker ni intermediario bancario, no mostramos ofertas comerciales patrocinadas y no sustituimos la ficha FEIN oficial de una entidad.',
  },
  {
    q: '¿Dónde se guardan los datos que introduzco en las calculadoras?',
    a: 'Todos tus datos se procesan y guardan exclusivamente en el almacenamiento local de tu navegador (localStorage). No necesitas crear cuenta ni enviar información personal a ningún servidor.',
  },
];

export const HomePage: React.FC<HomePageProps> = ({
  state,
  onNavigate,
  onUpdateMortgage,
  onUpdatePurchaseCosts,
  onUpdateSavings,
  onSetOnboarding,
  user = null,
  onOpenAuth,
  onRequireAuth,
}) => {
  const [imageError, setImageError] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const mortgagePreview = calculateMortgageAffordability(state.mortgage);
  const costsPreview = calculatePurchaseCosts(state.purchaseCosts);
  const savingsPreview = calculateSavingsSimulation(state.savings);

  return (
    <div>
      {!state.onboardingDismissed && (
        <OnboardingGuide
          state={state}
          onUpdateMortgage={onUpdateMortgage}
          onUpdatePurchaseCosts={onUpdatePurchaseCosts}
          onUpdateSavings={onUpdateSavings}
          onDismiss={() => onSetOnboarding({ onboardingDismissed: true })}
          onComplete={() =>
            onSetOnboarding({
              onboardingCompleted: true,
              onboardingDismissed: true,
            })
          }
          onNavigate={onNavigate}
        />
      )}
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-8 py-2">
            <div className="space-y-5">
              <p className="text-xs font-medium text-[#0E7C5B]">
                Planificación financiera para primera vivienda en España
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#0B1B32] leading-[1.1] text-balance">
                Sabe exactamente cuánto puedes comprar antes de buscar piso
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Calcula tu cuota mensual, la liquidez real que necesitas entre entrada e
                impuestos y los meses que tardarás en reunirla con tus ahorros actuales.
              </p>
            </div>

            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('plan')}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E7C5B] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#0B664B] transition-colors whitespace-nowrap shrink-0"
                >
                  Crear mi plan de compra
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('hipoteca')}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-5 py-3.5 text-sm font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Calcular hipoteca
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('resumen')}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-3.5 text-sm font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Resumen
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                <span>
                  Sin registro obligatorio · Cálculo instantáneo en tu dispositivo · Datos en euros (€)
                </span>
                {onOpenAuth && (
                  <button
                    type="button"
                    onClick={() => onOpenAuth(user ? 'login' : 'register')}
                    className="font-semibold text-[#0B1B32] hover:text-[#0E7C5B] underline"
                  >
                    {user
                      ? 'Mi cuenta y sincronización'
                      : 'Crear cuenta gratis (opcional)'}
                  </button>
                )}
                {state.onboardingDismissed && (
                  <button
                    type="button"
                    onClick={() => onSetOnboarding({ onboardingDismissed: false })}
                    className="font-semibold text-[#0E7C5B] hover:underline"
                  >
                    Reabrir guía inicial de 3 pasos
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[320px] lg:min-h-[440px]">
            {!imageError ? (
              <img
                src={HERO_IMAGE_PATH}
                alt="Salón luminoso de una vivienda contemporánea en España con balcones a la calle"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="w-full h-full lg:h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600 p-8 text-center">
                <Home className="h-10 w-10 text-[#0B1B32] mb-3" />
                <p className="font-display font-semibold text-[#0B1B32]">
                  Tu primera vivienda en España
                </p>
              </div>
            )}

            {/* Scrim medido + resumen en vivo de la simulación actual del usuario */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B1B32]/90 via-[#0B1B32]/65 to-transparent p-4 sm:p-6 text-white">
              <p className="text-xs text-slate-200 mb-2">
                Ejemplo activo en tu simulador ({formatEUR(state.mortgage.propertyPrice)} vivienda)
              </p>
              <div className="grid grid-cols-3 gap-2 sm:gap-3 border-t border-white/15 pt-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-300">Cuota est.</div>
                  <div className="font-mono text-xs sm:text-base font-semibold tabular-nums">
                    {formatEUR(mortgagePreview.monthlyPayment, 0)}/mes
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-300">Efectivo inicial</div>
                  <div className="font-mono text-xs sm:text-base font-semibold tabular-nums">
                    {formatEUR(mortgagePreview.totalCashNeeded)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-300">Plazo ahorro</div>
                  <div className="font-mono text-xs sm:text-base font-semibold tabular-nums leading-tight">
                    {savingsPreview.targetAlreadyReached
                      ? 'Cubierto'
                      : savingsPreview.monthsToTarget !== null
                        ? formatMonthsDuration(savingsPreview.monthsToTarget)
                        : '—'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tira de 4 indicadores clave debajo del hero */}
        <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 pt-8">
          <div className="space-y-1">
            <div className="text-xs text-slate-500">Presupuesto máximo hoy</div>
            <div className="font-mono text-lg font-semibold text-[#0B1B32] tabular-nums">
              {formatEUR(mortgagePreview.maxAffordablePropertyOverall)}
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-slate-500">Ratio de esfuerzo límite</div>
            <div className="font-mono text-lg font-semibold text-[#0B1B32] tabular-nums">
              {formatPercentES(state.mortgage.maxDtiRatio, 0)} configurable
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-slate-500">Gastos estimados ({state.purchaseCosts.community.split(' ')[0]})</div>
            <div className="font-mono text-lg font-semibold text-[#0B1B32] tabular-nums">
              {formatEUR(costsPreview.totalPurchaseCosts)}
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-slate-500">Ahorro mensual actual</div>
            <div className="font-mono text-lg font-semibold text-[#0E7C5B] tabular-nums">
              {formatEUR(state.savings.monthlySavings)} / mes
            </div>
          </div>
        </div>
      </section>

      {/* Funcionalidades principales (Bento asimétrico con numeración editorial) */}
      <section className="border-t border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-[#0E7C5B]">
              Tres herramientas conectadas entre sí
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
              De tu nómina actual a la firma en notaría, sin hojas de cálculo frágiles
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <article className="lg:col-span-2 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <span className="text-xs font-mono text-slate-500">01. Capacidad hipotecaria</span>
                <h3 className="font-display text-xl font-bold text-[#0B1B32]">
                  Calculadora de hipoteca y liquidez real
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                  Introduce tus ingresos netos, deudas mensuales, ahorros y condiciones del
                  préstamo. Calculamos tanto tu cuota mensual como tu límite real por ratio
                  de endeudamiento y por capital inicial disponible.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
                <div className="text-xs text-slate-600">
                  Ejemplo actual:{' '}
                  <span className="font-mono font-semibold text-[#0B1B32] tabular-nums">
                    {formatEUR(mortgagePreview.monthlyPayment, 2)}/mes
                  </span>{' '}
                  · Entrada + gastos:{' '}
                  <span className="font-mono font-semibold text-[#0B1B32] tabular-nums">
                    {formatEUR(mortgagePreview.totalCashNeeded)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('hipoteca')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap"
                >
                  Abrir calculadora hipotecaria
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <span className="text-xs font-mono text-slate-500">02. Impuestos y aranceles</span>
                <h3 className="font-display text-xl font-bold text-[#0B1B32]">
                  Gastos de compraventa configurables
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Distingue entre segunda mano (ITP) y obra nueva (IVA + AJD), selecciona tu
                  comunidad autónoma y edita notaría, registro, tasación y gestoría.
                </p>
              </div>
              <div className="border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => onNavigate('gastos')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap"
                >
                  Estimar gastos de compra
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <span className="text-xs font-mono text-slate-500">03. Horizonte temporal</span>
                <h3 className="font-display text-xl font-bold text-[#0B1B32]">
                  Simulador de ahorro y fecha objetivo
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Importa el efectivo que necesitas y comprueba cuántos meses tardarás en
                  ahorrarlo o qué aportación mensual exige comprar en una fecha concreta.
                </p>
              </div>
              <div className="border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => onNavigate('ahorro')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap"
                >
                  Abrir simulador de ahorro
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>

            <article className="lg:col-span-2 rounded-2xl border border-slate-200 bg-[#0B1B32] text-white p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <span className="text-xs font-mono text-emerald-300">04. Transparencia total</span>
                <h3 className="font-display text-xl font-bold">
                  Separación estricta entre tus datos, los supuestos y el resultado
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                  Ningún cálculo oculta porcentajes mágicos. Puedes editar el ratio de
                  endeudamiento, el tipo impositivo autonómico y los honorarios notariales para
                  contrastar escenarios conservadores o favorables.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-6 text-xs text-slate-300 border-t border-white/10 pt-4">
                <span>Fórmulas estándar de amortización francesa</span>
                <span aria-hidden="true">·</span>
                <span>Sin comisiones ni enlaces bancarios patrocinados</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Explicación de los cálculos */}
      <section className="py-16 border-t border-slate-200">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-[#0E7C5B]">
              Metodología financiera
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
              Cómo calculamos cada cifra en FinanTool
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Todas las operaciones se ejecutan con fórmulas financieras auditables en tiempo real.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0B1B32]">
                Cuota hipotecaria (Sistema francés)
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Aplicamos la fórmula de cuota constante habitual en España sobre el capital
                financiado, dividiendo el tipo anual entre 12 mensualidades. En la tabla gráfica
                verás cómo al principio pesan más los intereses y progresivamente aumenta la
                amortización de capital.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0B1B32]">
                Hipoteca máxima por endeudamiento (DTI)
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Multiplicamos tus ingresos netos mensuales por tu ratio máximo configurable (por
                defecto 35 %) y restamos tus cuotas de deudas actuales. Con esa cuota máxima
                despejamos el capital máximo financiable al plazo e interés indicados.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0B1B32]">
                Impuestos y gastos de compraventa
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Calculamos los impuestos aplicando el porcentaje que configures (ITP en segunda
                mano, o IVA + AJD en obra nueva) sobre el precio de compraventa, y sumamos los
                gastos editables de notaría, registro, tasación y gestoría.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0B1B32]">
                Simulación de ahorro compuesto
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Cada mes aplicamos el interés mensual proporcional a tu rentabilidad anual esperada
                y añadimos tu aportación periódica. También resolvemos la ecuación inversa para
                indicarte el ahorro mensual exacto necesario para llegar a una fecha objetivo.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-6 space-y-2">
            <h3 className="font-display text-sm font-semibold text-[#0B1B32]">
              Limitaciones de las estimaciones
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Los cálculos asumen tipos de interés y aportaciones constantes en el tiempo, no
              incluyen revisiones futuras del Euríbor, comisiones bancarias de apertura ni productos
              vinculados, y utilizan porcentajes de impuestos configurables que debes contrastar con
              la normativa autonómica vigente antes de formalizar una compraventa.
            </p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-16 border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#0E7C5B]">Preguntas frecuentes</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32]">
              Dudas habituales al planificar tu primera vivienda
            </h2>
          </div>

          <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left py-1"
                  >
                    <span className="font-display text-sm sm:text-base font-semibold text-[#0B1B32]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed pr-6">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Precios en Home */}
      <PricingSection
        compact
        onNavigate={onNavigate}
        onOpenAuth={onOpenAuth}
        onRequireAuth={onRequireAuth}
      />
    </div>
  );
};
