import { FuelQuota } from '../../../types';

export const PERIOD_LABELS: Record<FuelQuota['periodType'], string> = {
  DAILY: 'Günlük',
  WEEKLY: 'Haftalık',
  MONTHLY: 'Aylık',
  ONE_TIME: 'Tek Seferlik'
};

export const CARRYOVER_LABELS: Record<FuelQuota['carryoverPolicy'], string> = {
  NONE: 'Devretmez',
  FULL: 'Tamamı Devreder',
  CAPPED: 'Sınırlı Devreder'
};
