import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { classifyError } from '../../utils/errorMessages';

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  testId?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({ error, onRetry, testId }) => {
  const { t } = useTranslation();
  const classified = classifyError(error);
  return (
    <div data-testid={testId ?? 'error-state'} className="border border-red-500/20 bg-red-500/10 rounded-xl p-6 flex flex-col items-center text-center gap-3">
      <AlertCircle className="w-7 h-7 text-red-500" aria-hidden="true" />
      <div className="space-y-1">
        <p className="text-sm font-black text-red-500 uppercase tracking-wider">{classified.title}</p>
        <p className="text-xs text-on-surface-variant font-medium">{classified.message}</p>
        {classified.traceId && (
          <p className="text-[10px] font-mono text-on-surface-variant/60 mt-1">
            {t('components.errorState.supportCode')} <span data-testid="error-state-trace-id">{classified.traceId}</span>
          </p>
        )}
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          data-testid={`${testId ?? 'error-state'}-retry`}
          className="px-5 py-2.5 bg-primary text-on-primary-container rounded-lg text-xs font-black uppercase tracking-widest hover:brightness-110 transition-all cursor-pointer"
        >
          {t('components.errorState.retry')}
        </button>
      )}
    </div>
  );
};
