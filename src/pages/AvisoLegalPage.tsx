import React from 'react';
import { ArrowLeft, Info } from 'lucide-react';
import { AppRoute } from '../utils/finance';

interface AvisoLegalPageProps {
  onNavigate: (route: AppRoute) => void;
}

export const AvisoLegalPage: React.FC<AvisoLegalPageProps> = ({ onNavigate }) => {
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
        <header className="space-y-2 border-b border-[#E4E7EC] pb-5">
          <p className="ft-kicker">
            Información legal · LSSI-CE y transparencia técnica
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0C192C]">
            Aviso Legal y Política de Almacenamiento Local
          </h1>
          <p className="text-xs text-[#667085]">
            Aplicación web: FinanTool (https://finantool.ai.studio)
          </p>
        </header>



        <section className="space-y-2 text-sm text-[#475467] leading-relaxed">
          <h2 className="font-display text-base font-semibold text-[#0C192C]">
            1. Datos identificativos del titular (Art. 10 LSSI-CE)
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong className="text-[#0C192C]">Nombre comercial / Producto:</strong> FinanTool
            </li>
            <li>
              <strong className="text-[#0C192C]">Dominio web:</strong> https://finantool.ai.studio
            </li>
            <li>
              <strong className="text-[#0C192C]">Titular / Razón social:</strong> —
            </li>
            <li>
              <strong className="text-[#0C192C]">NIF / CIF:</strong> —
            </li>
            <li>
              <strong className="text-[#0C192C]">Domicilio fiscal:</strong> —
            </li>
            <li>
              <strong className="text-[#0C192C]">Teléfono de soporte y contacto:</strong> +34 666 22 39 38
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm text-[#475467] leading-relaxed">
          <h2 className="font-display text-base font-semibold text-[#0C192C]">
            2. Objeto y carácter informativo de la plataforma
          </h2>
          <p>
            FinanTool es una plataforma de software de planificación financiera personal e
            inmobiliaria orientada a residentes y compradores en España. Todas las calculadoras,
            proyecciones, simulaciones fiscales y análisis generados tienen carácter estrictamente
            informativo y orientativo, y no constituyen asesoramiento financiero, jurídico, fiscal
            ni intermediación o concesión de crédito inmobiliario.
          </p>
        </section>

        <section className="space-y-2 text-sm text-[#475467] leading-relaxed">
          <h2 className="font-display text-base font-semibold text-[#0C192C]">
            3. Política de cookies y almacenamiento técnico en el navegador
          </h2>
          <p>
            FinanTool no utiliza cookies publicitarias, píxeles de seguimiento comercial ni
            analítica comportamental de terceros con fines de perfilado publicitario.
          </p>
          <p>
            Para prestar el servicio solicitado por el usuario, la aplicación emplea exclusivamente
            almacenamiento técnico estrictamente necesario (exento de consentimiento previo según
            el art. 22.2 de la LSSI-CE y las directrices de la AEPD):
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong className="text-[#0C192C]">localStorage y sessionStorage del navegador:</strong>{' '}
              guardan localmente tus simulaciones de hipoteca, gastos y ahorro, preferencias de
              interfaz (como el estado del menú lateral) y la continuidad del proceso tras verificar
              tu correo electrónico.
            </li>
            <li>
              <strong className="text-[#0C192C]">Sesión de Firebase Authentication:</strong>{' '}
              mantiene tu inicio de sesión seguro cuando eliges crear cuenta o iniciar sesión.
            </li>
            <li>
              <strong className="text-[#0C192C]">Sesión de pago de Stripe:</strong> cuando accedes
              voluntariamente a Stripe Checkout o al Portal de Facturación, Stripe aplica sus
              propias medidas técnicas de seguridad antifraude bajo su política de privacidad.
            </li>
          </ul>
          <p>
            Puedes borrar los datos locales en cualquier momento desde los ajustes de tu navegador o
            restableciendo los valores de ejemplo en cada calculadora.
          </p>
        </section>

        <section className="space-y-2 text-sm text-[#475467] leading-relaxed">
          <h2 className="font-display text-base font-semibold text-[#0C192C]">
            4. Propiedad intelectual y enlaces relacionados
          </h2>
          <p>
            El diseño, código fuente, estructura, textos e interfaces de FinanTool están protegidos
            por la normativa vigente de propiedad intelectual. Para más información sobre
            protección de datos o condiciones de contratación, consulta nuestros documentos legales:
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('privacidad')}
              className="font-semibold text-[#0C7A59] hover:underline"
            >
              Ver Política de Privacidad
            </button>
            <button
              type="button"
              onClick={() => onNavigate('terminos')}
              className="font-semibold text-[#0C7A59] hover:underline"
            >
              Ver Términos de Uso
            </button>
            <button
              type="button"
              onClick={() => onNavigate('precios')}
              className="font-semibold text-[#0C192C] hover:underline"
            >
              Ver Planes y Facturación
            </button>
          </div>
        </section>
      </article>
    </div>
  );
};
