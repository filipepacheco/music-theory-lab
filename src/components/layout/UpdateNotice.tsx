import { useSyncExternalStore } from 'react';
import Button from '@/components/shared/Button';
import { appUpdate } from '@/services/appUpdate';

export default function UpdateNotice() {
  const ready = useSyncExternalStore(appUpdate.subscribe, appUpdate.isReady);
  return (
    <div role="status">
      {ready && (
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-border-default pt-2 text-small text-text-primary">
          Nova versão disponível
          <Button size="sm" variant="primary" onClick={appUpdate.apply}>
            Atualizar
          </Button>
        </div>
      )}
    </div>
  );
}
