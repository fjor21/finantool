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
            Información de protección de datos · RGPD (UE) 2016/679 y LOPDGDD
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0C192C]">
            Política de Privacidad
          </h1>
        </header>

        <div className="space-y-6 text-sm text-[#475467] leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              1. Responsable del tratamiento
            </h2>
            <p>
              FinanTool trata los datos personales conforme al Reglamento (UE) 2016/679 (RGPD) y a la
              Ley Orgánica 3/2018 (LOPDGDD). Los datos fiscales completos del titular del servicio
              (razón social o titular autónomo, NIF/CIF, domicilio y correo electrónico de soporte) se
              muestran también en los comprobantes y facturas emitidos en el proceso de contratación.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              2. Datos tratados y finalidad
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-[#0C192C]">Uso sin registro (calculadoras gratuitas):</strong> los parámetros introducidos
                en las calculadoras de hipoteca, gastos y ahorro se almacenan localmente en tu
                navegador (<code>localStorage</code>) para conservar tu sesión sin enviarse a nuestros
                servidores. Los informes PDF básicos se generan en tu dispositivo.
              </li>
              <li>
                <strong className="text-[#0C192C]">Cuenta de usuario y sincronización en la nube:</strong> si creas una cuenta,
                tratamos tu correo electrónico (con verificación obligatoria), identificador de usuario
                y los escenarios, planes de compra o progreso del Kit que decidas guardar en la nube.
              </li>
              <li>
                <strong className="text-[#0C192C]">Pagos y gestión de suscripción:</strong> cuando contratas FinanTool Premium o
                el Kit de Compra, Stripe procesa de forma segura tu método de pago y datos de
                facturación. FinanTool nunca recibe ni almacena el número completo de tu tarjeta ni su
                código CVC; únicamente conservamos identificadores de cliente, estado de suscripción y
                registros de compra para activar tus permisos y cumplir obligaciones contables.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              3. Base jurídica del tratamiento
            </h2>
            <p>
              El tratamiento de los datos de cuenta, sincronización y compras se basa en la ejecución
              del contrato de prestación del servicio solicitado por el usuario (art. 6.1.b RGPD) y en
              el cumplimiento de obligaciones legales en materia fiscal y de consumo (art. 6.1.c RGPD).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              4. Proveedores y encargados del tratamiento
            </h2>
            <p>
              Para prestar el servicio utilizamos proveedores tecnológicos con garantías adecuadas de
              seguridad y cumplimiento europeo: <strong className="text-[#0C192C]">Google Cloud / Firebase</strong> (autenticación
              y base de datos Firestore) y <strong className="text-[#0C192C]">Stripe Payments Europe, Ltd.</strong> (pasarela de
              pagos, facturación y portal de cliente). No vendemos ni cedemos tus datos a bancos,
              inmobiliarias ni intermediarios financieros.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              5. Conservación y derechos del usuario
            </h2>
            <p>
              Conservamos los datos de tu cuenta mientras mantengas activo el servicio y los registros
              de facturación durante los plazos legalmente exigidos por la normativa fiscal. Puedes
              borrar tus datos locales en cualquier momento desde «Restablecer ejemplo» o limpiando el
              navegador, cancelar tu suscripción desde el Portal de Cliente de Stripe y ejercer tus
              derechos de acceso, rectificación, supresión, oposición, limitación y portabilidad, así
              como presentar una reclamación ante la Agencia Española de Protección de Datos (AEPD).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              6. Cookies y almacenamiento local técnico
            </h2>
            <p>
              FinanTool no instala cookies publicitarias ni rastreadores comerciales de terceros. Solo
              utiliza almacenamiento local técnico estrictamente necesario para guardar tus
              simulaciones en tu dispositivo, mantener tu sesión de autenticación cuando inicias
              sesión y procesar pagos de forma segura a través de Stripe. Puedes consultar el detalle
              completo en el{' '}
              <button
                type="button"
                onClick={() => onNavigate('aviso-legal')}
                className="font-semibold text-[#0C7A59] hover:underline"
              >
                Aviso Legal
              </button>
              .
            </p>
          </section>
        </div>
      </article>
    </div>
  );
};
