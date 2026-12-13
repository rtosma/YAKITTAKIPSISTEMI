import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/** Modal formlarındaki metin/seçim girişlerinin ortak görünümü (Tektonik Komuta teması). */
export const inputClass =
  'w-full bg-slate-50 border border-slate-200 text-on-surface text-sm rounded-lg px-3 py-2.5 outline-none focus:bg-white focus:ring-2 focus:ring-primary/15 focus:border-primary transition-colors';

/** Sayı, plaka, kart numarası gibi eş aralıklı gösterilen girişler. */
export const monoInputClass =
  'w-full bg-slate-50 border border-slate-200 text-on-surface font-mono text-sm rounded-lg px-3 py-2.5 outline-none focus:bg-white focus:ring-2 focus:ring-primary/15 focus:border-primary transition-colors';

export interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: number;
  onValueChange: (value: number) => void;
}

/**
 * Kontrollü sayısal girdi: kullanıcı değeri sildiğinde zorla "0" yazmaz ve
 * "050" gibi başlangıç sıfırlarını temizler. Dışarıdan gelen değer değişimlerini
 * (form sıfırlama, başka kayıt seçme) otomatik senkronize eder.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onValueChange,
  onBlur,
  ...rest
}) => {
  const [raw, setRaw] = useState<string>(() => (Number.isFinite(value) ? String(value) : ''));
  const lastEmittedRef = useRef<number>(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      setRaw(Number.isFinite(value) ? String(value) : '');
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextRaw = e.target.value;

    if (nextRaw === '') {
      setRaw('');
      lastEmittedRef.current = 0;
      onValueChange(0);
      return;
    }

    const normalized = nextRaw.replace(/^(-?)0+(?=\d)/, '$1');
    setRaw(normalized);

    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) {
      lastEmittedRef.current = parsed;
      onValueChange(parsed);
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (raw !== '') {
      const normalized = raw.replace(/^(-?)0+(?=\d)/, '$1');
      if (normalized !== raw) {
        setRaw(normalized);
      }
    }
    onBlur?.(e);
  };

  return (
    <input
      {...rest}
      type="number"
      value={raw}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
};

export const Field: React.FC<{ label: ReactNode; children: ReactNode }> = ({ label, children }) => (
  <div className="space-y-1.5">
    <label className="text-xs font-medium text-on-surface-variant block">{label}</label>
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
    <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2 bg-slate-100 text-on-surface rounded-lg text-xs font-medium hover:bg-slate-200 transition-colors cursor-pointer"
      >
        {t('components.form.cancel')}
      </button>
      <button
        type="submit"
        data-testid={testId}
        className="px-5 py-2 bg-primary text-on-primary-container rounded-lg text-xs font-medium hover:bg-primary-container transition-colors shadow-xs cursor-pointer"
      >
        {submitLabel}
      </button>
    </div>
  );
};
