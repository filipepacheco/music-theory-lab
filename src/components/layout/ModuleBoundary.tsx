import { Component, type ReactNode } from 'react';
import Button from '@/components/shared/Button';

export default class ModuleBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="space-y-3">
        <p>
          Não foi possível abrir este módulo. Verifique a conexão ou escolha
          outro módulo.
        </p>
        <Button onClick={() => window.location.reload()}>
          Recarregar página
        </Button>
      </div>
    );
  }
}
