import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchExecutiveDashboard } from '../../../hooks/useReports';
import { ExecutiveDashboard } from '../../../types';

/** Yönetici özeti (REP-723). */
export function useDashboardTab() {
  // ── Dashboard (REP-723) ──
  const [dashboardDays, setDashboardDays] = useState(30);
  const [dashboard, setDashboard] = useState<ExecutiveDashboard | null>(null);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(true);
  const [dashboardError, setDashboardError] = useState<unknown>(null);

  const loadDashboard = useCallback((days: number) => {
    setIsLoadingDashboard(true);
    setDashboardError(null);
    fetchExecutiveDashboard(days)
      .then(setDashboard)
      .catch((err) => setDashboardError(err))
      .finally(() => setIsLoadingDashboard(false));
  }, []);

  useEffect(() => { loadDashboard(dashboardDays); }, [dashboardDays, loadDashboard]);

  const trendChartData = useMemo(() => {
    if (!dashboard) return [];
    const map = new Map<string, { date: string; Tüketim?: number; Stok?: number }>();
    dashboard.trends.dailyConsumption.forEach((r) => map.set(r.date, { date: r.date, Tüketim: r.liters }));
    dashboard.trends.stockLevel.forEach((r) => {
      const existing: { date: string; Tüketim?: number; Stok?: number } = map.get(r.date) ?? { date: r.date };
      existing.Stok = r.liters;
      map.set(r.date, existing);
    });
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [dashboard]);

  const costChartData = useMemo(
    () => dashboard?.trends.dailyCost.map((r) => ({ date: r.date, Maliyet: r.cost })) ?? [],
    [dashboard]
  );

  return {
    dashboardDays,
    setDashboardDays,
    dashboard,
    isLoadingDashboard,
    dashboardError,
    loadDashboard,
    trendChartData,
    costChartData
  };
}

export type UseDashboardTabState = ReturnType<typeof useDashboardTab>;
