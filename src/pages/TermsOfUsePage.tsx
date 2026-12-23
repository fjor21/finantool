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
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('inicio')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C7A59] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Volver al inicio
      </button>

      <article className="ft-card p-6 sm:p-10 space-y-6">
        <header className="border-b border-[#E4E7EC] pb-5 space-y-2">
          <p className="ft-kicker">
            Condiciones generales de uso · FinanTool
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0C192C]">
            Términos de Uso
          </h1>
        </header>

        <div className="space-y-6 text-sm text-[#475467] leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              1. Objeto de la herramienta
            </h2>
            <p>
              FinanTool ofrece calculadoras y simuladores de planificación financiera personal
              orientados a estimar capacidad hipotecaria, gastos orientativos de compraventa de
              vivienda en España y plazos de ahorro.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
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
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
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
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              4. Planes gratuitos, suscripción Premium y Homebuyer Kit
            </h2>
            <p>
              Las calculadoras básicas (hipoteca, gastos de compra y simulador de ahorro), el resumen
              financiero y el informe PDF básico son gratuitos y no requieren registro. La suscripción{' '}
              <strong className="text-[#0C192C]">FinanTool Premium (7,99 €/mes)</strong> se renueva automáticamente cada mes y
              desbloquea la Suite de Finanzas Personales (presupuesto, patrimonio neto, fondo de
              emergencia), el simulador de decisiones a 1–20 años, la calculadora FIRE, el Asistente
              Financiero con IA, el comparador de hasta 5 viviendas con historial en la nube y la
              exportación CSV; no incluye el Homebuyer Kit. El{' '}
              <strong className="text-[#0C192C]">Homebuyer Kit (29 € pago único)</strong> se adquiere de forma independiente,
              otorga acceso digital permanente a su analizador integral de viabilidad inmobiliaria,
              simulador hipotecario y comparador bancario, pruebas de estrés de tipos, checklist de 9
              etapas, analizador documental con IA e Informe Final PDF de 10 secciones, y no concede
              acceso a la suscripción mensual Premium.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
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
            <p className="pt-2 text-xs text-[#667085]">
              Consulta también el{' '}
              <button
                type="button"
                onClick={() => onNavigate('aviso-legal')}
                className="font-semibold text-[#0C7A59] hover:underline"
              >
                Aviso Legal y política de cookies técnicas
              </button>{' '}
              y la{' '}
              <button
                type="button"
                onClick={() => onNavigate('privacidad')}
                className="font-semibold text-[#0C7A59] hover:underline"
              >
                Política de Privacidad
              </button>
              .
            </p>
          </section>
        </div>
      </article>
    </div>
  );
};
