import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { AppRoute } from '../utils/finance';

interface TermsOfUsePageProps {
  onNavigate: (route: AppRoute) => void;
}

export const TermsOfUsePage: React.FC<TermsOfUsePageProps> = ({
  onNavigate,
}) => {
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <button
        type="button"
        onClick={() => onNavigate('inicio')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Volver a inicio
      </button>

      <header className="border-b border-slate-200 pb-6 space-y-2">
        <p className="text-xs font-medium text-slate-500">
          Documento informativo provisional · Versión previa al lanzamiento comercial
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32]">
          Términos de Uso
        </h1>
      </header>

      <div className="space-y-6 text-sm text-slate-700 leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            1. Objeto de la herramienta
          </h2>
          <p>
            FinanTool ofrece calculadoras y simuladores de planificación financiera personal
            orientados a estimar capacidad hipotecaria, gastos orientativos de compraventa de
            vivienda en España y plazos de ahorro. Estos términos provisionales serán actualizados
            con los datos registrales completos antes del lanzamiento comercial de pago.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            2. Ausencia de asesoramiento financiero, fiscal o legal
          </h2>
          <p>
            Los resultados generados por FinanTool tienen carácter estrictamente informativo y
            educativo. No constituyen asesoramiento financiero, fiscal, jurídico ni una oferta
            vinculante de financiación. FinanTool no es una entidad de crédito, intermediario de
            crédito inmobiliario ni asesor registrado.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            3. Limitaciones de las simulaciones y verificación obligatoria
          </h2>
          <p>
            El usuario es responsable de revisar y validar los supuestos configurables (como tipos
            de ITP, IVA, AJD, aranceles notariales y registrales, ratio de endeudamiento o
            rentabilidad esperada) antes de firmar contratos de arras o préstamos hipotecarios,
            acudiendo a una notaría, gestoría, agencia tributaria autonómica o entidad bancaria.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            4. Planes y estado de los pagos
          </h2>
          <p>
            El acceso a las calculadoras básicas es gratuito. Las modalidades Premium y Kit de
            compra se muestran con carácter informativo y no permiten realizar cobros ni
            contrataciones reales hasta que se active oficialmente la pasarela de pago.
          </p>
        </section>
      </div>
    </div>
  );
};
