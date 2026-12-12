import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TenantHardwareDevice } from '../../types';
import { DeviceCalibrationModal } from '../../components/modals/DeviceCalibrationModal';
import { formatNumber, formatDateTime, formatRelative } from '../../utils/format';
import { Field, inputClass } from '../../components/ui/form';
import { Modal } from '../../components/ui/Modal';

// FE-809 Kapsam: "Cihaz eşleştirme (provisioning) akışı ve QR/claim kodu
// gösterimi" + AC: "Cihaz eşleştirme QR ile tamamlanabilmelidir." IOT-304
// (backend) BİLİNÇLİ OLARAK yalnızca kriptografik olarak güçlü bir METİN
// kodu üretir — gerçek bir QR GÖRÜNTÜSÜ üretmez (kendi yorumunda açıklanan
// gerekçe: EMQX cihaz başına kimlik/ACL altyapısı bu ticket'ın kapsamı
// dışında tutulmuştu, QR da "aynı gerekçeyle" atlanmıştı). Burada o metin
// kodundan GERÇEK bir QR (kütüphane: qrcode, yeni bağımlılık — başka bir
// şeyin yeniden üretimi DEĞİL) render edilir; backend sözleşmesi değişmedi.
function ClaimQrCode({ code }: { code: string }) {
  const { t } = useTranslation();
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(code, { width: 220, margin: 1 }).then((url) => {
      if (!cancelled) setDataUrl(url);
    });
    return () => { cancelled = true; };
  }, [code]);
  if (!dataUrl) return <div className="w-[220px] h-[220px] bg-surface-container-lowest rounded-lg animate-pulse" />;
  // Teknik Not: "QR kodu saha teknisyeninin telefonuyla okuyabileceği
  // boyutta olmalıdır" — 220px render + beyaz zemin (koyu temada taranabilirlik).
  return <img src={dataUrl} alt={t('customer.devices.claimModal.qrAlt', { code })} data-testid="device-claim-qr" className="rounded-lg bg-white p-2" width={220} height={220} />;
}

function formatRelativeTime(iso: string | null, neverSeenLabel: string): string {
  if (!iso) return neverSeenLabel;
  return formatRelative(iso);
}

export const DeviceManagementPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    tenantHardwareDevices, assignDeviceTank, deviceClaimCodes, generateDeviceClaimCode,
    tanks, sites, currentCompany, deviceOnlineStatus
  } = useApp();

  const availableSites = Array.from(new Set([...sites, ...currentCompany.sites.map((s) => s.name)])).filter(Boolean);

  const [calibratingDevice, setCalibratingDevice] = useState<TenantHardwareDevice | null>(null);

  const [isClaimOpen, setIsClaimOpen] = useState(false);
  const [claimSiteName, setClaimSiteName] = useState(availableSites[0] || '');
  const [claimDeviceName, setClaimDeviceName] = useState('');
  const [claimTankName, setClaimTankName] = useState('');
  const [generatedCode, setGeneratedCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const openClaimModal = () => {
    setClaimSiteName(availableSites[0] || '');
    setClaimDeviceName('');
    setClaimTankName('');
    setGeneratedCode(null);
    setIsClaimOpen(true);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimDeviceName.trim() || !claimSiteName) return;
    setIsGenerating(true);
    try {
      const result = await generateDeviceClaimCode(claimSiteName, claimDeviceName.trim(), claimTankName || undefined);
      if (result) setGeneratedCode({ code: result.code, expiresAt: result.expiresAt });
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-4">

      {/* Kompakt Üst Çubuk */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-base font-semibold text-on-surface tracking-tight">
            {t('customer.devices.title')}
          </h1>
          <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-full bg-slate-100 text-on-surface-variant tabular-nums">
            {t('common.counts.device', { count: tenantHardwareDevices.length })}
          </span>
        </div>

        <button
          type="button"
          data-testid="device-claim-open"
          onClick={openClaimModal}
          className="bg-primary text-on-primary-container hover:bg-primary-container font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>{t('customer.devices.pairButton')}</span>
        </button>
      </div>

      {/* Devices Table */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.table.columns.deviceId')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.table.columns.name')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.table.columns.site')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.table.columns.status')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.table.columns.lastSeen')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.table.columns.firmware')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.table.columns.connectedTank')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.table.columns.kFactor')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('customer.devices.table.columns.action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tenantHardwareDevices.map((d) => {
                const liveOnline = deviceOnlineStatus[d.deviceId];
                const liveStatus = liveOnline === undefined ? null : (liveOnline ? 'ONLINE' : 'OFFLINE');
                return (
                  <tr key={d.id} data-testid="device-row" data-device-id={d.deviceId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-primary whitespace-nowrap">{d.deviceId}</td>
                    <td className="py-3 px-4 text-on-surface font-medium">{d.name}</td>
                    <td className="py-3 px-4 text-on-surface-variant">{d.siteName}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                          d.status === 'BLOKE'
                            ? 'text-red-600'
                            : 'text-on-surface-variant'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${d.status === 'BLOKE' ? 'bg-red-500' : 'bg-slate-400'}`} />
                          {t(`customer.devices.statuses.${d.status}`, { defaultValue: d.status })}
                        </span>
                        {liveStatus && (
                          <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${
                            liveStatus === 'ONLINE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-600'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${liveStatus === 'ONLINE' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                            {t(`customer.devices.liveStatus.${liveStatus}`, { defaultValue: liveStatus })}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums">{formatRelativeTime(d.lastSeenAt, t('customer.devices.neverSeen'))}</td>
                    <td className="py-3 px-4 font-mono text-on-surface-variant">{d.firmwareVersion ? t('customer.devices.firmwareVersion', { version: d.firmwareVersion }) : t('customer.devices.unknown')}</td>
                    <td className="py-3 px-4">
                      <select
                        data-testid="device-tank-select"
                        value={d.tankName || ''}
                        onChange={(e) => assignDeviceTank(d.deviceId, e.target.value || null)}
                        className="bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                      >
                        <option value="" className="bg-white text-on-surface">{t('customer.devices.table.unassignedTank')}</option>
                        {tanks.map((tank) => (
                          <option key={tank.id} value={tank.name} className="bg-white text-on-surface">{tank.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums" data-testid="device-k-factor">{formatNumber(d.kFactor, { digits: 4 })}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        data-testid="device-calibration-open"
                        onClick={() => setCalibratingDevice(d)}
                        className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-primary rounded-lg text-xs font-medium transition-colors cursor-pointer"
                      >
                        {t('customer.devices.table.calibrateButton')}
                      </button>
                    </td>
                  </tr>
                );
              })}

              {tenantHardwareDevices.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-on-surface-variant">
                    {t('customer.devices.table.empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending/Recent Claim Codes */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-on-surface">{t('customer.devices.claimCodes.title')}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.claimCodes.columns.code')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.claimCodes.columns.site')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.claimCodes.columns.deviceName')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.claimCodes.columns.status')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.devices.claimCodes.columns.expiresAt')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deviceClaimCodes.map((c) => (
                <tr key={c.id} data-testid="claim-code-row" className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 font-mono text-secondary font-semibold">{c.code}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{c.siteName}</td>
                  <td className="py-3 px-4 text-on-surface font-medium">{c.deviceName}</td>
                  <td className="py-3 px-4">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      c.status === 'REDEEMED'
                        ? 'text-emerald-700'
                        : c.status === 'EXPIRED'
                        ? 'text-on-surface-variant'
                        : 'text-primary'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${
                        c.status === 'REDEEMED'
                          ? 'bg-emerald-500'
                          : c.status === 'EXPIRED'
                          ? 'bg-slate-400'
                          : 'bg-primary'
                      }`} />
                      {t(`customer.devices.claimCodes.statuses.${c.status}`, { defaultValue: c.status })}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums">{formatDateTime(c.expiresAt)}</td>
                </tr>
              ))}
              {deviceClaimCodes.length === 0 && (
                <tr><td colSpan={5} className="py-8 text-center text-on-surface-variant">{t('customer.devices.claimCodes.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: Device Claim / Provisioning */}
      {isClaimOpen && (
        <Modal icon="qr_code_2" title={t('customer.devices.claimModal.title')} onClose={() => setIsClaimOpen(false)} sizeClass="max-w-md w-full space-y-5">
          {!generatedCode ? (
            <form onSubmit={handleGenerate} className="space-y-4">
              <Field label={t('customer.devices.claimModal.siteLabel')}>
                <select
                  data-testid="device-claim-site-select"
                  value={claimSiteName}
                  onChange={(e) => { setClaimSiteName(e.target.value); setClaimTankName(''); }}
                  className={inputClass}
                >
                  {availableSites.map((s) => <option key={s} value={s} className="bg-surface-container-low text-on-surface">{s}</option>)}
                </select>
              </Field>
              <Field label={t('customer.devices.claimModal.deviceNameLabel')}>
                <input
                  type="text"
                  data-testid="device-claim-name-input"
                  placeholder={t('customer.devices.claimModal.deviceNamePlaceholder')}
                  value={claimDeviceName}
                  onChange={(e) => setClaimDeviceName(e.target.value)}
                  autoFocus
                  className={inputClass}
                />
              </Field>
              <Field label={t('customer.devices.claimModal.tankLabel')}>
                <select
                  data-testid="device-claim-tank-select"
                  value={claimTankName}
                  onChange={(e) => setClaimTankName(e.target.value)}
                  className={inputClass}
                >
                  <option value="" className="bg-surface-container-low text-on-surface">{t('customer.devices.claimModal.connectLaterOption')}</option>
                  {tanks.filter((tank) => tank.siteName === claimSiteName).map((tank) => <option key={tank.id} value={tank.name} className="bg-surface-container-low text-on-surface">{tank.name}</option>)}
                </select>
              </Field>
              <p className="text-xs text-on-surface-variant">
                {t('customer.devices.claimModal.hint')}
              </p>
              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  data-testid="device-claim-generate"
                  disabled={isGenerating || !claimDeviceName.trim()}
                  className="px-4 py-2 bg-primary text-on-primary-container hover:bg-primary-container rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 shadow-xs"
                >
                  {isGenerating ? t('customer.devices.claimModal.generating') : t('customer.devices.claimModal.generateButton')}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4 flex flex-col items-center" data-testid="device-claim-result">
              <ClaimQrCode code={generatedCode.code} />
              <div className="text-center">
                <p className="text-xs text-on-surface-variant">{t('customer.devices.claimModal.codeLabel')}</p>
                <p data-testid="device-claim-code-text" className="text-lg font-semibold text-secondary font-mono select-all">{generatedCode.code}</p>
                <p className="text-xs text-on-surface-variant font-mono mt-1 tabular-nums">
                  {t('customer.devices.claimModal.expiresAtLabel', { date: formatDateTime(generatedCode.expiresAt) })}
                </p>
              </div>
              <button
                onClick={() => setIsClaimOpen(false)}
                className="w-full py-2 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                {t('customer.devices.claimModal.close')}
              </button>
            </div>
          )}
        </Modal>
      )}

      {calibratingDevice && (
        <DeviceCalibrationModal device={calibratingDevice} onClose={() => setCalibratingDevice(null)} />
      )}

    </div>
  );
};
