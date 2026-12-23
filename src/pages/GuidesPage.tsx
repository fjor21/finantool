import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  FileText,
  HelpCircle,
  PiggyBank,
  ReceiptText,
  Scale,
} from 'lucide-react';
import { AppRoute, formatEUR } from '../utils/finance';
import { PageHeader } from '../components/ui/FinanToolUI';

interface GuidesPageProps {
  onNavigate: (route: AppRoute) => void;
}

interface GuideItem {
  id: string;
  title: string;
  category: string;
  readTime: string;
  summary: string;
  targetCalculator: AppRoute;
  calculatorLabel: string;
  content: React.ReactNode;
}

export const GuidesPage: React.FC<GuidesPageProps> = ({ onNavigate }) => {
  const [activeTab, setActiveTab] = useState<string>('all');

  const guides: GuideItem[] = [
    {
      id: 'itp-comunidades',
      title: 'ITP por Comunidades Autónomas: Tipos y Bonificaciones en España',
      category: 'Impuestos',
      readTime: '6 min lectura',
      summary: 'Consulta los tipos del Impuesto de Transmisiones Patrimoniales (ITP) aplicables en cada comunidad autónoma para vivienda de segunda mano, incluyendo tipos reducidos para jóvenes y VPO.',
      targetCalculator: 'gastos',
      calculatorLabel: 'Calcular ITP y gastos de compra',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            El <strong className="text-[#0C192C]">Impuesto de Transmisiones Patrimoniales (ITP)</strong> es el tributo autonómico más relevante al comprar una vivienda de segunda mano en España. No existe un tipo único estatal: cada comunidad autónoma regula su propio porcentaje general (habitualmente entre el 6% y el 10%) y una serie de tipos reducidos para colectivos protegidos.
          </p>
          <div className="rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] p-4 space-y-2">
            <h4 className="font-semibold text-[#0C192C]">Ejemplo numérico verificable</h4>
            <p>
              Para la compra de un piso de segunda mano por <strong className="font-mono text-[#0C192C]">{formatEUR(200000)}</strong> en una comunidad con un tipo general de ITP del <strong className="font-mono text-[#0C192C]">8%</strong>, la cuota íntegra de ITP asciende a <strong className="font-mono text-[#0C7A59]">16.000 €</strong>. Si el comprador cumple los requisitos de menor de 35 años o familia numerosa y la comunidad ofrece un tipo reducido del 5%, el impuesto se reduce a <strong className="font-mono text-[#0C7A59]">10.000 €</strong> (un ahorro de 6.000 €).
            </p>
          </div>
          <p>
            <strong className="text-[#0C192C]">Base imponible:</strong> recuerda que Hacienda liquida el ITP sobre el mayor valor entre el precio escriturado y el <em>valor de referencia catastral</em> publicado por la Dirección General del Catastro.
          </p>
        </div>
      ),
    },
    {
      id: 'gastos-compra',
      title: 'Gastos de Comprar una Vivienda en España: Desglose Real',
      category: 'Gastos y Notaría',
      readTime: '5 min lectura',
      summary: 'Guía completa sobre todos los conceptos que debes abonar al comprar una casa: impuestos, honorarios notariales, inscripción registral, gestoría y tasación obligatoria.',
      targetCalculator: 'gastos',
      calculatorLabel: 'Abrir calculadora de gastos',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            Comprar un inmueble en España implica asumir una serie de costes asociados que no están incluídos en el precio de venta acordado con el propietario o promotora. De media, estos gastos representan entre el <strong className="text-[#0C192C]">8% y el 12%</strong> adicional del precio en segunda mano, y entre el <strong className="text-[#0C192C]">10% y el 14%</strong> en obra nueva.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#E4E7EC] bg-white p-3.5 space-y-1">
              <p className="font-semibold text-[#0C192C]">Vivienda de segunda mano</p>
              <p>ITP (6%-10%) + Notaría (0.4%-0.5%) + Registro (0.1%-0.2%) + Gestoría y Tasación.</p>
            </div>
            <div className="rounded-lg border border-[#E4E7EC] bg-white p-3.5 space-y-1">
              <p className="font-semibold text-[#0C192C]">Vivienda de obra nueva</p>
              <p>IVA (10% general) + AJD autonómico (0.5%-2.5%) + Notaría + Registro + Tasación.</p>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'cuanto-dinero-necesito',
      title: '¿Cuánto Dinero Necesito para Comprar un Piso en España?',
      category: 'Planificación',
      readTime: '7 min lectura',
      summary: 'Descubre la regla de oro financiera para calcular el efectivo total que debes tener ahorrado antes de firmar ante notario (entrada + 10% de gastos + colchón).',
      targetCalculator: 'hipoteca',
      calculatorLabel: 'Calcular mi capacidad y efectivo',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            La duda más frecuente al iniciar la búsqueda de vivienda es cuánto capital inicial es imprescindible. Los bancos en España aplican por regla general la restricción del <strong className="text-[#0C192C]">80% LTV</strong> (Loan-to-Value), lo que significa que el préstamo hipotecario cubre como máximo el 80% del menor valor entre compraventa y tasación.
          </p>
          <div className="rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] p-4 space-y-2">
            <h4 className="font-semibold text-[#0C192C]">Fórmula de liquidez inicial necesaria</h4>
            <p>
              Efectivo necesario = <strong className="text-[#0C192C]">20% de entrada</strong> + <strong className="text-[#0C192C]">10% de gastos e impuestos</strong> + <strong className="text-[#0C192C]">3%-5% de colchón de seguridad</strong>. Para un piso de <strong className="font-mono text-[#0C192C]">250.000 €</strong>, necesitarás reunir aproximadamente <strong className="font-mono text-[#0C7A59]">80.000 € a 85.000 €</strong> en activos líquidos.
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'como-calcular-hipoteca',
      title: 'Cómo Calcular mi Hipoteca: Cuota, Sistema Francés y Ratio DTI',
      category: 'Hipotecas',
      readTime: '6 min lectura',
      summary: 'Aprende cómo funciona el sistema de amortización francés, el cálculo de intereses mensuales y el límite prudencial de endeudamiento (DTI) exigido por la banca.',
      targetCalculator: 'hipoteca',
      calculatorLabel: 'Usar calculadora de hipoteca',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            En España, prácticamente la totalidad de las hipotecas residenciales se amortizan mediante el <strong className="text-[#0C192C]">sistema francés</strong> de cuota constante. Esto significa que cada mes pagas una cuota idéntica, pero la composición interna varía: al principio del préstamo se abonan principalmente intereses, mientras que en las cuotas finales el peso corresponde a la amortización de capital pendiente.
          </p>
          <p>
            <strong className="text-[#0C192C]">Ratio de endeudamiento (DTI):</strong> los bancos calculan el porcentaje que representan tus deudas mensuales sobre tus ingresos netos. Se recomienda rigurosamente que este ratio no supere el <strong className="text-[#0C192C]">30% o 35%</strong>.
          </p>
        </div>
      ),
    },
    {
      id: 'cuanto-ahorrar',
      title: '¿Cuánto Debería Ahorrar Antes de Comprar una Casa?',
      category: 'Ahorro',
      readTime: '5 min lectura',
      summary: 'Estrategias de disciplina financiera, capitalización compuesta y cálculo de plazos temporales para alcanzar tu objetivo de ahorro sin descuidar tu fondo de emergencia.',
      targetCalculator: 'ahorro',
      calculatorLabel: 'Simular mi plan de ahorro',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            Ahorrar para la entrada de una vivienda requiere un horizonte temporal claro y constancia. Antes de destinar tus ahorros a la compra, es fundamental mantener intacto un <strong className="text-[#0C192C]">fondo de emergencia</strong> equivalente a entre 3 y 6 meses de gastos fijos.
          </p>
          <p>
            Utilizando cuentas remuneradas o Letras del Tesoro con rentabilidades estimadas del 2% al 3.5% anual, el interés compuesto ayuda a recortar los plazos necesarios para acumular el capital objetivo.
          </p>
        </div>
      ),
    },
    {
      id: 'tin-tae',
      title: 'Diferencias entre TIN y TAE: ¿Cuál es el Coste Real de tu Hipoteca?',
      category: 'Hipotecas',
      readTime: '5 min lectura',
      summary: 'Entiende por qué el TIN es solo el tipo de interés nominal y por qué la TAE engloba comisiones, plazos y productos vinculados obligatorios.',
      targetCalculator: 'hipoteca',
      calculatorLabel: 'Comparar escenarios hipotecarios',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            Al comparar ofertas hipotecarias, fijarse únicamente en el <strong className="text-[#0C192C]">TIN (Tipo de Interés Nominal)</strong> es un error común. El TIN es el porcentaje puro que te cobra el banco por el dinero prestado.
          </p>
          <p>
            La <strong className="text-[#0C192C]">TAE (Tasa Anual Equivalente)</strong> es el indicador financiero homologado que refleja el coste global anual de la hipoteca, incluyendo el TIN, la frecuencia de los pagos, las comisiones bancarias y los costes de productos vinculados bonificadores (como seguros de hogar o vida domiciliados).
          </p>
        </div>
      ),
    },
    {
      id: 'hipoteca-fija-variable-mixta',
      title: 'Hipoteca Fija, Variable y Mixta: ¿Cuál Elegir en el Mercado Actual?',
      category: 'Hipotecas',
      readTime: '6 min lectura',
      summary: 'Análisis comparativo de estabilidad frente a fluctuación de tipos (Euríbor), ventajas de las hipotecas mixtas y criterios de decisión según tu perfil de riesgo.',
      targetCalculator: 'comparador',
      calculatorLabel: 'Comparador de opciones',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            La elección del tipo de interés determina la previsibilidad de tus finanzas durante décadas:
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li><strong className="text-[#0C192C]">Hipoteca Fija:</strong> la cuota no cambia nunca, ofreciendo total tranquilidad ante subidas del Euríbor.</li>
            <li><strong className="text-[#0C192C]">Hipoteca Variable:</strong> se compone de un diferencial fijo más el Euríbor de referencia, revisándose semestral o anualmente.</li>
            <li><strong className="text-[#0C192C]">Hipoteca Mixta:</strong> combina un tipo fijo inicial (por ejemplo, los primeros 5 o 10 años) y un tramo variable posterior.</li>
          </ul>
        </div>
      ),
    },
    {
      id: 'gastos-banco-comprador',
      title: 'Qué Gastos Paga el Banco y Cuáles el Comprador (Ley 5/2019)',
      category: 'Legal y Regulación',
      readTime: '5 min lectura',
      summary: 'Repaso detallado de la Ley Reguladora de los Contratos de Crédito Inmobiliario (LCCI) y el reparto legal de aranceles notariales, registrales e impuestos.',
      targetCalculator: 'gastos',
      calculatorLabel: 'Ver calculadora de gastos',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            La entrada en vigor de la <strong className="text-[#0C192C]">Ley 5/2019 (LCCI)</strong> supuso un cambio radical en la protección del consumidor hipotecario en España, clarificando qué costes corresponden a cada parte.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#E4E7EC] bg-white p-3.5 space-y-1">
              <p className="font-semibold text-[#0C192C]">Asume el comprador</p>
              <p>Impuestos de compraventa (ITP o IVA + AJD), notaría y registro de la compraventa, gestoría de compra y tasación del inmueble.</p>
            </div>
            <div className="rounded-lg border border-[#E4E7EC] bg-white p-3.5 space-y-1">
              <p className="font-semibold text-[#0C192C]">Asume el banco</p>
              <p>Notaría, Registro, gestoría y AJD de la escritura del préstamo hipotecario, además de asumir la prohibición de comisiones de apertura abusivas.</p>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'financiacion-90-100',
      title: 'Cómo Conseguir una Hipoteca con el 90% o 100% de Financiación',
      category: 'Hipotecas y Avales',
      readTime: '6 min lectura',
      summary: 'Alternativas reales para compradores sin grandes ahorros: líneas ICO para jóvenes y avales autonómicos, perfiles de alta solvencia y negociación bancaria.',
      targetCalculator: 'hipoteca',
      calculatorLabel: 'Simular con alta financiación',
      content: (
        <div className="space-y-4 text-xs sm:text-sm text-[#475467] leading-relaxed">
          <p>
            Aunque el estándar bancario es el 80% LTV, existen vías excepcionales y avales públicos para alcanzar porcentajes de financiación del 90% o el 100% del valor de compra:
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li><strong className="text-[#0C192C]">Avales ICO / Avales Autonómicos:</strong> líneas de garantía pública para jóvenes menores de 35 años y familias con menores a cargo, permitiendo a los bancos prestar hasta el 100%.</li>
            <li><strong className="text-[#0C192C]">Perfil de alta solvencia:</strong> funcionarios o profesionales con ingresos recurrentes elevados y estabilidad laboral demostrable.</li>
            <li><strong className="text-[#0C192C]">Garantía adicional:</strong> aportar una segunda propiedad libre de cargas como aval complementario.</li>
          </ul>
        </div>
      ),
    },
  ];

  const categories = ['all', 'Impuestos', 'Gastos y Notaría', 'Planificación', 'Hipotecas', 'Ahorro', 'Legal y Regulación'];

  const filteredGuides = activeTab === 'all'
    ? guides
    : guides.filter((g) => g.category === activeTab);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <PageHeader
        kicker="Centro de conocimiento y guías editoriales · España"
        title="Guías hipotecarias y de compra de vivienda"
        description="Artículos rigurosos, actualizados y basados en la normativa fiscal e inmobiliaria española para ayudarte a tomar decisiones financieras con total seguridad."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('resumen')}
            className="ft-btn-secondary px-4 py-2 text-xs min-h-[38px]"
          >
            Ver resumen financiero
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      />

      {/* Notice on financial neutrality */}
      <div className="ft-card px-5 py-4 flex items-start gap-3">
        <HelpCircle className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-[#475467] leading-relaxed space-y-1">
          <p>
            <strong className="font-semibold text-[#0C192C]">Nota editorial y de transparencia:</strong> la información contenida en estas guías tiene carácter exclusivamente divulgativo y educativo. No constituye asesoramiento financiero, fiscal o jurídico vinculante. Los cálculos y ejemplos se basan en la legislación española vigente (incluyendo la Ley 5/2019 LCCI y normativas autonómicas).
          </p>
        </div>
      </div>

      {/* Category filter tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAECF0] pb-4">
        <span className="text-xs font-medium text-[#667085] mr-2">Filtrar por categoría:</span>
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveTab(cat)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === cat
                ? 'bg-[#0C192C] text-white'
                : 'bg-white border border-[#D0D5DD] text-[#475467] hover:bg-[#F2F4F7]'
            }`}
          >
            {cat === 'all' ? 'Todas las guías' : cat}
          </button>
        ))}
      </div>

      {/* Guides grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filteredGuides.map((guide) => (
          <article
            key={guide.id}
            className="ft-card p-6 flex flex-col justify-between space-y-5 hover:border-[#0C7A59]/40 transition-colors"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-[#0C7A59] bg-[#ECF7F3] px-2.5 py-1 rounded-md">
                  <BookOpen className="h-3 w-3" />
                  {guide.category}
                </span>
                <span className="text-[#667085] font-mono">{guide.readTime}</span>
              </div>

              <h2 className="font-display text-base font-bold text-[#0C192C] leading-snug">
                {guide.title}
              </h2>

              <p className="text-xs text-[#667085] leading-relaxed">
                {guide.summary}
              </p>

              <div className="pt-2 border-t border-[#EAECF0]">
                {guide.content}
              </div>
            </div>

            <div className="pt-4 border-t border-[#EAECF0] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onNavigate(guide.targetCalculator)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C7A59] hover:underline"
              >
                <Calculator className="h-3.5 w-3.5" />
                {guide.calculatorLabel}
              </button>
              <span className="text-[11px] text-[#98A2B3]">Actualizado 2026</span>
            </div>
          </article>
        ))}
      </div>

      {/* Bottom CTA to main calculator */}
      <div className="ft-card-dark p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="space-y-1.5 text-left">
          <h3 className="font-display text-lg font-bold text-[#0F172A]">
            ¿Listo para calcular tu hipoteca y gastos reales?
          </h3>
          <p className="text-xs text-[#475569]">
            Utiliza nuestras herramientas interactivas gratuitas con supuestos editables en euros.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="ft-btn-accent px-4 py-2.5 text-xs min-h-[40px]"
          >
            Calcular hipoteca ahora
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
