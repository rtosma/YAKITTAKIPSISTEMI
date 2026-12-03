import React, { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/** Modal formlarındaki metin/seçim girişlerinin ortak görünümü (Tektonik Komuta teması). */
export const inputClass =
  'w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-sm rounded-lg p-3 outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all';

/** Sayı, plaka, kart numarası gibi eş aralıklı gösterilen girişler. */
export const monoInputClass =
  'w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface font-mono text-sm rounded-lg p-3 outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all';

export const Field: React.FC<{ label: ReactNode; children: ReactNode }> = ({ label, children }) => (
  <div className="space-y-1">
    <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">{label}</label>
    {children}
  </div>
);

interface SiteSelectProps {
  value: string;
  onChange: (siteName: string) => void;
  sites: string[];
  testId?: string;
}

/** Yönetici şantiye seçer; şantiye operatöründe kendi şantiyesine kilitlidir. */
export const SiteSelect: React.FC<SiteSelectProps> = ({ value, onChange, sites, testId }) => {
  const { isManagerMode, currentUser, selectedSiteFilter } = useApp();
  if (!isManagerMode) {
    return (
      <div className="w-full bg-surface-container-lowest border border-primary/30 text-primary text-xs rounded-lg p-3 font-bold flex items-center gap-2 select-none">
        <Lock className="w-4 h-4 shrink-0" />
        <span>{currentUser?.siteName || selectedSiteFilter}</span>
      </div>
    );
  }
  return (
    <select data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
      {sites.map(sName => (
        <option key={sName} value={sName} className="bg-surface-container-low">
          {sName}
        </option>
      ))}
    </select>
  );
};

/** Form altı: İptal + Kaydet. */
export const FormActions: React.FC<{ onCancel: () => void; submitLabel: ReactNode; testId?: string }> = ({ onCancel, submitLabel, testId }) => {
  const { t } = useTranslation();
  return (
    <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-end gap-3">
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2.5 bg-surface-container-high text-on-surface rounded-lg text-xs font-bold hover:bg-surface-bright transition-all uppercase tracking-wider cursor-pointer"
      >
        {t('components.form.cancel')}
      </button>
      <button
        type="submit"
        data-testid={testId}
        className="px-6 py-2.5 bg-primary text-on-primary-container rounded-lg text-xs font-black hover:brightness-110 transition-all uppercase tracking-widest shadow-lg shadow-primary/10 cursor-pointer"
      >
        {submitLabel}
      </button>
    </div>
  );
};
