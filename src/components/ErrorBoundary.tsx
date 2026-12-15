import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage =
      'Se ha producido un error inesperado al cargar o sincronizar los datos.';

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        displayMessage =
          'No se pudo completar la operación en Firestore. Comprueba los permisos de tu cuenta o vuelve a intentarlo.';
      }
    } catch {
      if (error.message && error.message.length < 180) {
        displayMessage = error.message;
      }
    }

    return { hasError: true, message: displayMessage };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('FinanTool ErrorBoundary:', error, info);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] text-[#0B1B32] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-8 space-y-5 shadow-xs">
            <div className="flex items-center gap-3 text-amber-700">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="font-display text-lg font-bold text-[#0B1B32]">
                Algo ha salido mal
              </h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              {this.state.message}
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Tus datos guardados localmente en el navegador permanecen intactos.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B1B32] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#162D4C] transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Recargar FinanTool
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
