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
          Condiciones generales de uso · FinanTool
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
            vivienda en España y plazos de ahorro.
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
            4. Planes gratuitos, suscripción Premium y Kit de compra
          </h2>
          <p>
            Las calculadoras básicas, el resumen financiero y el informe PDF básico son gratuitos y no
            requieren registro. La suscripción <strong>FinanTool Premium (7,99 €/mes)</strong> se
            renueva automáticamente cada mes y desbloquea el comparador de hasta 5 viviendas,
            historial, exportación CSV, informe PDF avanzado del plan de compra y sincronización en la
            nube; no incluye el Kit de compra. El{' '}
            <strong>Kit de compra de vivienda (29 € pago único)</strong> se adquiere de forma
            independiente, otorga acceso digital permanente a sus 7 módulos descargables y no concede
            acceso a la suscripción Premium.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            5. Pagos, cancelación y contenido digital
          </h2>
          <p>
            Todos los cobros se procesan de forma segura mediante Stripe Checkout. Para contratar es
            necesario disponer de una cuenta con correo electrónico verificado. Puedes cancelar la
            renovación de FinanTool Premium en cualquier momento desde el Portal de Cliente de Stripe,
            conservando el acceso hasta el final del periodo ya facturado sin penalizaciones. En el
            caso de productos y descargas digitales de ejecución inmediata, el acceso comienza tras la
            confirmación del pago conforme a la normativa europea y española de consumo (art. 103.m
            TRLGDCU).
          </p>
        </section>
      </div>
    </div>
  );
};
