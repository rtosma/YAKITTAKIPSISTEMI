import React, { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';

/** Modal formlarındaki metin/seçim girişlerinin ortak görünümü. */
export const inputClass =
  'w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-3 focus:outline-none focus:border-[#ffdca1]';

/** Sayı, plaka, kart numarası gibi eş aralıklı gösterilen girişler. */
export const monoInputClass =
  'w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] font-mono text-xs rounded-md p-3 focus:outline-none focus:border-[#ffdca1]';

export const Field: React.FC<{ label: ReactNode; children: ReactNode }> = ({ label, children }) => (
  <div>
    <label className="text-xs font-mono text-[#d5c4ab] block mb-1">{label}</label>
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
      <div className="w-full bg-[#0e0e0e] border border-[#a1e8a2]/30 text-[#a1e8a2] text-xs rounded-md p-3 font-bold flex items-center space-x-1.5 select-none">
        <span className="material-symbols-outlined text-sm">lock</span>
        <span>{currentUser?.siteName || selectedSiteFilter}</span>
      </div>
    );
  }
  return (
    <select data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
      {sites.map(sName => (
        <option key={sName} value={sName} className="bg-[#1c1b1b]">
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
    <div className="pt-4 border-t border-[#514532]/20 flex items-center justify-end space-x-3">
      <button type="button" onClick={onCancel} className="px-4 py-2 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold">
        {t('components.form.cancel')}
      </button>
      <button
        type="submit"
        data-testid={testId}
        className="px-5 py-2 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] text-[#412d00] rounded-md text-xs font-black"
      >
        {submitLabel}
      </button>
    </div>
  );
};
