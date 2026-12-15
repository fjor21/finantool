import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { AppRoute } from '../utils/finance';

interface PrivacyPolicyPageProps {
  onNavigate: (route: AppRoute) => void;
}

export const PrivacyPolicyPage: React.FC<PrivacyPolicyPageProps> = ({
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
          Política de Privacidad
        </h1>
      </header>

      <div className="space-y-6 text-sm text-slate-700 leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            1. Responsable del tratamiento (datos provisionales)
          </h2>
          <p>
            FinanTool se encuentra actualmente en fase previa al lanzamiento comercial sin cobros ni
            registro de usuarios. Antes de activar cuentas de usuario o pasarelas de pago, se
            publicarán aquí la denominación social completa, NIF/CIF, domicilio social y correo
            electrónico oficial de contacto conforme al RGPD y la LOPDGDD.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            2. Datos tratados en esta versión
          </h2>
          <p>
            Actualmente FinanTool no recopila, transmite ni almacena datos personales o financieros
            en servidores propios ni de terceros. Todas las cifras que introduces (ingresos,
            ahorros, deudas, precios e impuestos estimados) se guardan exclusivamente en el
            almacenamiento local de tu navegador (<code>localStorage</code>) para tu comodidad.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            3. Informes PDF y descarga en local
          </h2>
          <p>
            Cuando generas un informe en formato PDF, el documento se construye íntegramente en tu
            dispositivo mediante código ejecutado en el navegador, sin enviar tu información a
            ningún servicio externo.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            4. Pagos futuros y terceros
          </h2>
          <p>
            FinanTool no tiene pagos activos actualmente. Cuando se habiliten los planes de pago, el
            procesamiento se realizará a través de proveedores certificados (como Stripe), cuya
            política de privacidad y condiciones se detallarán explícitamente antes de cualquier
            contratación.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-base font-semibold text-[#0B1B32]">
            5. Control y eliminación de tus datos locales
          </h2>
          <p>
            Puedes borrar todos tus datos guardados en cualquier momento pulsando «Restablecer
            ejemplo» en las calculadoras o limpiando los datos de navegación de tu navegador.
          </p>
        </section>
      </div>
    </div>
  );
};
