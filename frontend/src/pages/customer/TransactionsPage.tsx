import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';
import { useTransactionsQuery } from '../../hooks/useTransactionsQuery';
import { TransactionFiltersBar } from './transactions/TransactionFiltersBar';
import { TransactionsHeader } from './transactions/TransactionsHeader';
import { TransactionsTable } from './transactions/TransactionsTable';
import { useDespatchRowDetail } from './transactions/useDespatchRowDetail';
import { useTransactionExports } from './transactions/useTransactionExports';
import { useTransactionFilters } from './transactions/useTransactionFilters';

export const TransactionsPage: React.FC = () => {
  const { t } = useTranslation();
  const { selectedSiteFilter, currentCompany, drivers, tanks, isManagerMode, currentUser, showToast, fetchTransactionDespatchStatus } = useApp();

  const filterState = useTransactionFilters({ selectedSiteFilter, isManagerMode, currentUser });
  const {
    startDate,
    endDate,
    siteFilter,
    driverFilter,
    pumpStatusFilter,
    selectedType,
    tankFilter,
    currentPage,
    setCurrentPage,
    debouncedSearchTerm,
    debouncedVehicleFilter,
    filters
  } = filterState;

  // FE-812 Kapsam: "yoğunluk seçenekleri" — tablo satır yüksekliği tercihi,
  // sunucuya gitmez, yalnızca görüntüleme.
  const [isCompactDensity, setIsCompactDensity] = useState(false);

  const { expandedRowId, despatchStatus, handleToggleRowDetail } = useDespatchRowDetail({ currentUser, fetchTransactionDespatchStatus });

  const { isExportingFormat, handleExportExcel, handleExportReport } = useTransactionExports({
    startDate,
    endDate,
    siteFilter,
    debouncedVehicleFilter,
    driverFilter,
    tankFilter,
    pumpStatusFilter,
    selectedType,
    debouncedSearchTerm,
    showToast
  });

  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch } = useTransactionsQuery(filters);

  const transactions = data?.transactions ?? [];
  const totalCount = data?.totalCount ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const totalFilteredLiters = data?.totalLiters ?? 0;

  useEffect(() => {
    if (isError) {
      showToast(t('customer.transactions.fetchError', { message: error?.message }), 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isError]);

  // Bir filtre sayfa sayısını filtrelenmiş sonucu currentPage'in ötesine
  // düşürürse (ör. arama sonucu 2 sayfaya iniyor ama 5. sayfadaydık) son
  // geçerli sayfaya geri çek.
  useEffect(() => {
    if (data && currentPage > data.totalPages) {
      setCurrentPage(data.totalPages);
    }
  }, [data, currentPage]);

  return (
    <div className="space-y-6">

      {/* Page Header */}
      <TransactionsHeader
        totalFilteredLiters={totalFilteredLiters}
        handleExportExcel={handleExportExcel}
        isExportingFormat={isExportingFormat}
        totalCount={totalCount}
        handleExportReport={handleExportReport}
      />

      {/* SECTION 6.1 Yatay Filtre Çubuğu */}
      <TransactionFiltersBar
        {...filterState}
        isManagerMode={isManagerMode}
        currentCompany={currentCompany}
        currentUser={currentUser}
        selectedSiteFilter={selectedSiteFilter}
        drivers={drivers}
        tanks={tanks}
        totalCount={totalCount}
        isFetching={isFetching}
        setIsCompactDensity={setIsCompactDensity}
        isCompactDensity={isCompactDensity}
      />

      {/* SECTION 6.2 Tablo */}
      <TransactionsTable
        {...filterState}
        isPlaceholderData={isPlaceholderData}
        isCompactDensity={isCompactDensity}
        isLoading={isLoading}
        isError={isError}
        error={error}
        refetch={refetch}
        transactions={transactions}
        expandedRowId={expandedRowId}
        handleToggleRowDetail={handleToggleRowDetail}
        despatchStatus={despatchStatus}
        totalPages={totalPages}
        totalCount={totalCount}
      />

    </div>
  );
};
