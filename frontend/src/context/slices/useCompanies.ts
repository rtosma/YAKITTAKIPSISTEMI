import { useEffect, useState } from 'react';
// NOTE: Oturum açıldığında firma bilgisi de dahil her şey PostgreSQL backend'inden
// (apiFetch) çekiliyor: firma profili -> GET /companies/me (yalnızca giriş yapan
// tenant, SITE_MANAGER için tek şantiye). INITIAL_COMPANIES yalnızca giriş
// yapılmadan önceki ilk state ve auth'suz /admin (Süper Admin) paneli için durur.
import { INITIAL_COMPANIES } from '../../mock';
import { Company } from '../../types';
import { apiFetch } from '../../utils/api';
import { toCompanyProfile } from '../apiMappers';

export function useCompanies() {
  const [companies, setCompanies] = useState<Company[]>(INITIAL_COMPANIES);
  const [currentCompanyIndex, setCurrentCompanyIndex] = useState<number>(() => {
    const saved = localStorage.getItem('YAKIT_COMPANY_IDX');
    return saved ? parseInt(saved, 10) : 0;
  });

  useEffect(() => {
    localStorage.setItem('YAKIT_COMPANY_IDX', currentCompanyIndex.toString());
  }, [currentCompanyIndex]);

  const currentCompany = companies[currentCompanyIndex] || companies[0];

  // Firma profili — yalnızca oturum açan tenant'ın firması DB'den (/companies/me).
  // SITE_MANAGER (şantiye) girişinde backend yalnızca o şantiyeyi döndürür.
  const fetchCompanyProfile = async (): Promise<Company | null> => {
    try {
      const response = await apiFetch('/companies/me');
      if (response.success && response.data) {
        const company = toCompanyProfile(response.data);
        setCompanies([company]);
        setCurrentCompanyIndex(0);
        return company;
      }
    } catch (err: any) {
      console.error('Firma profili getirilirken hata:', err);
    }
    return null;
  };

  return { companies, setCompanies, currentCompany, fetchCompanyProfile };
}
