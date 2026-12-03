import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { useApp } from '../../context/AppContext';
import { TenantHardwareDevice } from '../../types';
import { DeviceCalibrationModal } from '../../components/DeviceCalibrationModal';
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
  if (!dataUrl) return <div className="w-[220px] h-[220px] bg-[#0e0e0e] rounded-md animate-pulse" />;
  // Teknik Not: "QR kodu saha teknisyeninin telefonuyla okuyabileceği
  // boyutta olmalıdır" — 220px render + beyaz zemin (koyu temada taranabilirlik).
  return <img src={dataUrl} alt={t('customer.devices.claimModal.qrAlt', { code })} data-testid="device-claim-qr" className="rounded-md bg-white p-2" width={220} height={220} />;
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
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-[#1c1b1b] border border-[#514532]/25 p-6 rounded-xl">
        <div className="space-y-1">
          <span className="text-xs font-mono font-bold text-[#ffdca1] uppercase tracking-widest block">
            {t('customer.devices.eyebrow')}
          </span>
          <h1 className="text-2xl font-black text-[#e5e2e1] uppercase tracking-tight">
            {t('customer.devices.title')}
          </h1>
          <p className="text-xs text-[#d5c4ab]">
            {t('customer.devices.subtitle')}
          </p>
        </div>

        <button
          data-testid="device-claim-open"
          onClick={openClaimModal}
          className="px-5 py-3 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] hover:from-[#ffdca1] hover:to-[#ffb77f] text-[#412d00] font-black rounded-lg text-xs flex items-center space-x-2 transition-all shadow-md cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-base">qr_code_2</span>
          <span>{t('customer.devices.pairButton')}</span>
        </button>
      </div>

      {/* Devices Table */}
      <div className="bg-[#1c1b1b] border border-[#514532]/25 rounded-xl p-6 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#514532]/20 text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
              <th className="py-3.5 px-4">{t('customer.devices.table.columns.deviceId')}</th>
              <th className="py-3.5 px-4">{t('customer.devices.table.columns.name')}</th>
              <th className="py-3.5 px-4">{t('customer.devices.table.columns.site')}</th>
              <th className="py-3.5 px-4">{t('customer.devices.table.columns.status')}</th>
              <th className="py-3.5 px-4">{t('customer.devices.table.columns.lastSeen')}</th>
              <th className="py-3.5 px-4">{t('customer.devices.table.columns.firmware')}</th>
              <th className="py-3.5 px-4">{t('customer.devices.table.columns.connectedTank')}</th>
              <th className="py-3.5 px-4">{t('customer.devices.table.columns.kFactor')}</th>
              <th className="py-3.5 px-4 text-right">{t('customer.devices.table.columns.action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#514532]/15 font-mono">
            {tenantHardwareDevices.map((d) => {
              const liveOnline = deviceOnlineStatus[d.deviceId];
              const liveStatus = liveOnline === undefined ? null : (liveOnline ? 'ONLINE' : 'OFFLINE');
              return (
                <tr key={d.id} data-testid="device-row" data-device-id={d.deviceId} className="hover:bg-[#20201f] transition-colors">
                  <td className="py-3.5 px-4 font-black text-[#ffdca1]">{d.deviceId}</td>
                  <td className="py-3.5 px-4 text-[#e5e2e1] font-bold">{d.name}</td>
                  <td className="py-3.5 px-4 text-[#d5c4ab]">{d.siteName}</td>
                  <td className="py-3.5 px-4">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded mr-1.5 ${
                      d.status === 'BLOKE' ? 'bg-[#ffb4ab]/20 text-[#ffb4ab]' : 'bg-[#20201f] text-[#d5c4ab] border border-[#514532]/30'
                    }`}>
                      {t(`customer.devices.statuses.${d.status}`, { defaultValue: d.status })}
                    </span>
                    {liveStatus && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        liveStatus === 'ONLINE' ? 'bg-[#a1e8a2]/10 text-[#a1e8a2]' : 'bg-[#ffb4ab]/10 text-[#ffb4ab]'
                      }`}>
                        {t(`customer.devices.liveStatus.${liveStatus}`, { defaultValue: liveStatus })}
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-[#d5c4ab]">{formatRelativeTime(d.lastSeenAt, t('customer.devices.neverSeen'))}</td>
                  <td className="py-3.5 px-4 text-[#d5c4ab]">{d.firmwareVersion ? t('customer.devices.firmwareVersion', { version: d.firmwareVersion }) : t('customer.devices.unknown')}</td>
                  <td className="py-3.5 px-4">
                    <select
                      data-testid="device-tank-select"
                      value={d.tankName || ''}
                      onChange={(e) => assignDeviceTank(d.deviceId, e.target.value || null)}
                      className="bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
                    >
                      <option value="">{t('customer.devices.table.unassignedTank')}</option>
                      {tanks.map((tank) => (
                        <option key={tank.id} value={tank.name}>{tank.name}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3.5 px-4 text-[#d5c4ab]" data-testid="device-k-factor">{formatNumber(d.kFactor, { digits: 4 })}</td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      data-testid="device-calibration-open"
                      onClick={() => setCalibratingDevice(d)}
                      className="px-3 py-1.5 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#d5c4ab] hover:text-[#ffdca1] rounded-md text-[11px] font-bold cursor-pointer"
                    >
                      {t('customer.devices.table.calibrateButton')}
                    </button>
                  </td>
                </tr>
              );
            })}

            {tenantHardwareDevices.length === 0 && (
              <tr>
                <td colSpan={9} className="py-12 text-center text-[#d5c4ab]">
                  {t('customer.devices.table.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pending/Recent Claim Codes */}
      <div className="bg-[#1c1b1b] border border-[#514532]/25 rounded-xl p-6 overflow-x-auto">
        <h3 className="text-xs font-extrabold text-[#e5e2e1] uppercase tracking-wider mb-4">{t('customer.devices.claimCodes.title')}</h3>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#514532]/20 text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
              <th className="py-2 px-4">{t('customer.devices.claimCodes.columns.code')}</th>
              <th className="py-2 px-4">{t('customer.devices.claimCodes.columns.site')}</th>
              <th className="py-2 px-4">{t('customer.devices.claimCodes.columns.deviceName')}</th>
              <th className="py-2 px-4">{t('customer.devices.claimCodes.columns.status')}</th>
              <th className="py-2 px-4">{t('customer.devices.claimCodes.columns.expiresAt')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#514532]/15 font-mono">
            {deviceClaimCodes.map((c) => (
              <tr key={c.id} data-testid="claim-code-row">
                <td className="py-2.5 px-4 text-[#ffb77f] font-bold">{c.code}</td>
                <td className="py-2.5 px-4 text-[#d5c4ab]">{c.siteName}</td>
                <td className="py-2.5 px-4 text-[#e5e2e1]">{c.deviceName}</td>
                <td className="py-2.5 px-4">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    c.status === 'REDEEMED' ? 'bg-[#a1e8a2]/10 text-[#a1e8a2]' : c.status === 'EXPIRED' ? 'bg-[#d5c4ab]/10 text-[#d5c4ab]' : 'bg-[#ffdca1]/10 text-[#ffdca1]'
                  }`}>
                    {t(`customer.devices.claimCodes.statuses.${c.status}`, { defaultValue: c.status })}
                  </span>
                </td>
                <td className="py-2.5 px-4 text-[#d5c4ab]">{formatDateTime(c.expiresAt)}</td>
              </tr>
            ))}
            {deviceClaimCodes.length === 0 && (
              <tr><td colSpan={5} className="py-6 text-center text-[#d5c4ab]">{t('customer.devices.claimCodes.empty')}</td></tr>
            )}
          </tbody>
        </table>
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
                  {availableSites.map((s) => <option key={s} value={s}>{s}</option>)}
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
                  <option value="">{t('customer.devices.claimModal.connectLaterOption')}</option>
                  {tanks.filter((tank) => tank.siteName === claimSiteName).map((tank) => <option key={tank.id} value={tank.name}>{tank.name}</option>)}
                </select>
              </Field>
              <p className="text-[10px] text-[#d5c4ab]/70 font-mono">
                {t('customer.devices.claimModal.hint')}
              </p>
              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  data-testid="device-claim-generate"
                  disabled={isGenerating || !claimDeviceName.trim()}
                  className="px-5 py-2.5 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] text-[#412d00] rounded-md text-xs font-black cursor-pointer disabled:opacity-40"
                >
                  {isGenerating ? t('customer.devices.claimModal.generating') : t('customer.devices.claimModal.generateButton')}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4 flex flex-col items-center" data-testid="device-claim-result">
              <ClaimQrCode code={generatedCode.code} />
              <div className="text-center">
                <p className="text-[10px] text-[#d5c4ab] font-mono">{t('customer.devices.claimModal.codeLabel')}</p>
                <p data-testid="device-claim-code-text" className="text-lg font-black text-[#ffb77f] font-mono select-all">{generatedCode.code}</p>
                <p className="text-[10px] text-[#d5c4ab] font-mono mt-1">
                  {t('customer.devices.claimModal.expiresAtLabel', { date: formatDateTime(generatedCode.expiresAt) })}
                </p>
              </div>
              <button
                onClick={() => setIsClaimOpen(false)}
                className="w-full py-2.5 bg-[#20201f] hover:bg-[#282726] border border-[#514532]/30 text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer"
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
