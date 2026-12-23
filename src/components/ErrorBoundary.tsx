import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { BrandMark } from './ui/FinanToolUI';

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
        <div className="min-h-screen bg-[#F7F8FA] text-[#0C192C] flex items-center justify-center p-6">
          <div className="ft-card max-w-md w-full p-8 space-y-5">
            <BrandMark size="sm" showWordmark />
            <div className="flex items-center gap-2.5 text-[#B54708] pt-1">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h1 className="font-display text-lg font-bold text-[#0C192C]">
                Algo ha salido mal
              </h1>
            </div>
            <p className="text-sm text-[#475467] leading-relaxed">
              {this.state.message}
            </p>
            <p className="text-xs text-[#667085] leading-relaxed">
              Tus datos guardados localmente en el navegador permanecen intactos.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="ft-btn-primary w-full px-4 py-2.5 text-sm"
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
