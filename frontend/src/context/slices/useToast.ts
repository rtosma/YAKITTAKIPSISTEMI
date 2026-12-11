import { useCallback, useState } from 'react';
import { ShowToast, ToastState } from '../appContextTypes';

const TOAST_DURATION_MS = 3500;

export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast: ShowToast = useCallback((message, type = 'success') => {
    const id = Date.now().toString();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast(prev => (prev?.id === id ? null : prev));
    }, TOAST_DURATION_MS);
  }, []);

  return { toast, showToast };
}
