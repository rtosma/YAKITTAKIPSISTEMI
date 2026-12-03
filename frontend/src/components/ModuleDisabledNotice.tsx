import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Blocks } from 'lucide-react';

export const ModuleDisabledNotice: React.FC<{ moduleLabel: string }> = ({ moduleLabel }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div data-testid="module-disabled-notice" className="max-w-xl mx-auto mt-16 bg-surface-container-low border border-outline-variant/20 rounded-xl p-8 text-center space-y-4">
      <div className="w-14 h-14 rounded-2xl bg-secondary/10 border border-secondary/20 text-secondary flex items-center justify-center mx-auto">
        <Blocks className="w-7 h-7" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-black text-on-surface uppercase tracking-tight">{t('components.moduleDisabled.title', { moduleLabel })}</h2>
      <p className="text-sm text-on-surface-variant font-medium">
        {t('components.moduleDisabled.description')}
      </p>
      <button
        type="button"
        data-testid="module-disabled-go-modules"
        onClick={() => navigate('/panel/modules')}
        className="px-6 py-2.5 bg-primary text-on-primary-container rounded-lg text-xs font-black uppercase tracking-widest hover:brightness-110 transition-all cursor-pointer"
      >
        {t('components.moduleDisabled.goToModules')}
      </button>
    </div>
  );
};
