import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';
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
  return <img src={dataUrl} alt={`Claim kodu QR: ${code}`} data-testid="device-claim-qr" className="rounded-lg bg-white p-2" width={220} height={220} />;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Hiç görülmedi';
  return formatRelative(iso);
}

export const DeviceManagementPage: React.FC = () => {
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
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-black font-mono text-primary uppercase tracking-[0.2em] block mb-1">
            SAHA DONANIMI
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            CİHAZ YÖNETİMİ
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              Kayıtlı ESP32/debimetre cihazları, tank eşleştirmeleri ve yeni cihaz provisioning akışı.
            </p>
          </div>
        </div>

        <button
          data-testid="device-claim-open"
          onClick={openClaimModal}
          className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer shrink-0"
        >
          <QrCode className="w-4 h-4" />
          <span>Yeni Cihaz Eşleştir</span>
        </button>
      </div>

      {/* Devices Table */}
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest/60 border-b border-outline-variant/10 text-[10px] font-black uppercase tracking-widest text-on-surface-variant font-mono">
                <th className="py-3.5 px-4">Cihaz ID</th>
                <th className="py-3.5 px-4">Ad</th>
                <th className="py-3.5 px-4">Şantiye</th>
                <th className="py-3.5 px-4">Durum</th>
                <th className="py-3.5 px-4">Son Görülme</th>
                <th className="py-3.5 px-4">Firmware</th>
                <th className="py-3.5 px-4">Bağlı Tank</th>
                <th className="py-3.5 px-4">K-Factor</th>
                <th className="py-3.5 px-4 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10 font-mono">
              {tenantHardwareDevices.map((d) => {
                const liveOnline = deviceOnlineStatus[d.deviceId];
                const liveStatus = liveOnline === undefined ? null : (liveOnline ? 'ONLINE' : 'OFFLINE');
                return (
                  <tr key={d.id} data-testid="device-row" data-device-id={d.deviceId} className="hover:bg-surface-container/50 transition-colors">
                    <td className="py-3.5 px-4 font-black text-primary">{d.deviceId}</td>
                    <td className="py-3.5 px-4 text-on-surface font-bold">{d.name}</td>
                    <td className="py-3.5 px-4 text-on-surface-variant">{d.siteName}</td>
                    <td className="py-3.5 px-4">
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded border mr-1.5 ${
                        d.status === 'BLOKE'
                          ? 'bg-red-500/10 text-red-600 border-red-500/20'
                          : 'bg-surface-container-high text-on-surface-variant border-outline-variant/20'
                      }`}>
                        {d.status}
                      </span>
                      {liveStatus && (
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded border ${
                          liveStatus === 'ONLINE'
                            ? 'bg-green-500/10 text-emerald-700 border-green-500/20'
                            : 'bg-red-500/10 text-red-600 border-red-500/20'
                        }`}>
                          {liveStatus}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-on-surface-variant">{formatRelativeTime(d.lastSeenAt)}</td>
                    <td className="py-3.5 px-4 text-on-surface-variant">{d.firmwareVersion ? `v${d.firmwareVersion}` : 'Bilinmiyor'}</td>
                    <td className="py-3.5 px-4">
                      <select
                        data-testid="device-tank-select"
                        value={d.tankName || ''}
                        onChange={(e) => assignDeviceTank(d.deviceId, e.target.value || null)}
                        className="bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                      >
                        <option value="" className="bg-surface-container-low text-on-surface">— Bağlı değil —</option>
                        {tanks.map((t) => (
                          <option key={t.id} value={t.name} className="bg-surface-container-low text-on-surface">{t.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3.5 px-4 text-on-surface-variant" data-testid="device-k-factor">{formatNumber(d.kFactor, { digits: 4 })}</td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        data-testid="device-calibration-open"
                        onClick={() => setCalibratingDevice(d)}
                        className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-primary rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Kalibrasyon
                      </button>
                    </td>
                  </tr>
                );
              })}

              {tenantHardwareDevices.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-on-surface-variant">
                    Kayıtlı cihaz bulunamadı. "Yeni Cihaz Eşleştir" ile ilk cihazınızı provizyonlayın.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending/Recent Claim Codes */}
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant/10">
          <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">Eşleştirme Kodları</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest/60 border-b border-outline-variant/10 text-[10px] font-black uppercase tracking-widest text-on-surface-variant font-mono">
                <th className="py-3 px-4">Kod</th>
                <th className="py-3 px-4">Şantiye</th>
                <th className="py-3 px-4">Cihaz Adı</th>
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4">Son Kullanma</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10 font-mono">
              {deviceClaimCodes.map((c) => (
                <tr key={c.id} data-testid="claim-code-row" className="hover:bg-surface-container/50 transition-colors">
                  <td className="py-3 px-4 text-secondary font-bold">{c.code}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{c.siteName}</td>
                  <td className="py-3 px-4 text-on-surface">{c.deviceName}</td>
                  <td className="py-3 px-4">
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded border ${
                      c.status === 'REDEEMED'
                        ? 'bg-green-500/10 text-emerald-700 border-green-500/20'
                        : c.status === 'EXPIRED'
                        ? 'bg-surface-container-high text-on-surface-variant border-outline-variant/20'
                        : 'bg-primary-container/10 text-primary border-primary/20'
                    }`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-on-surface-variant">{formatDateTime(c.expiresAt)}</td>
                </tr>
              ))}
              {deviceClaimCodes.length === 0 && (
                <tr><td colSpan={5} className="py-8 text-center text-on-surface-variant">Henüz üretilmiş bir eşleştirme kodu yok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: Device Claim / Provisioning */}
      {isClaimOpen && (
        <Modal icon="qr_code_2" title="Yeni Cihaz Eşleştir" onClose={() => setIsClaimOpen(false)} sizeClass="max-w-md w-full space-y-5">
          {!generatedCode ? (
            <form onSubmit={handleGenerate} className="space-y-4">
              <Field label="Şantiye">
                <select
                  data-testid="device-claim-site-select"
                  value={claimSiteName}
                  onChange={(e) => { setClaimSiteName(e.target.value); setClaimTankName(''); }}
                  className={inputClass}
                >
                  {availableSites.map((s) => <option key={s} value={s} className="bg-surface-container-low text-on-surface">{s}</option>)}
                </select>
              </Field>
              <Field label="Cihaz Adı">
                <input
                  type="text"
                  data-testid="device-claim-name-input"
                  placeholder="örn. Gebze Tank-1 Debimetresi"
                  value={claimDeviceName}
                  onChange={(e) => setClaimDeviceName(e.target.value)}
                  autoFocus
                  className={inputClass}
                />
              </Field>
              <Field label="Tank (pompa üniteleri için)">
                <select
                  data-testid="device-claim-tank-select"
                  value={claimTankName}
                  onChange={(e) => setClaimTankName(e.target.value)}
                  className={inputClass}
                >
                  <option value="" className="bg-surface-container-low text-on-surface">Sonra bağlanacak</option>
                  {tanks.filter((t) => t.siteName === claimSiteName).map((t) => <option key={t.id} value={t.name} className="bg-surface-container-low text-on-surface">{t.name}</option>)}
                </select>
              </Field>
              <p className="text-[10px] text-on-surface-variant/70 font-mono">
                Kod 15 dakika geçerlidir ve tek kullanımlıktır. Sahadaki teknisyen bu kodu cihaza (veya eşleştirme uygulamasına) girer.
              </p>
              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  data-testid="device-claim-generate"
                  disabled={isGenerating || !claimDeviceName.trim()}
                  className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer disabled:opacity-40"
                >
                  {isGenerating ? 'Üretiliyor...' : 'Kod Üret'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4 flex flex-col items-center" data-testid="device-claim-result">
              <ClaimQrCode code={generatedCode.code} />
              <div className="text-center">
                <p className="text-[10px] text-on-surface-variant font-mono">Kod</p>
                <p data-testid="device-claim-code-text" className="text-lg font-black text-secondary font-mono select-all">{generatedCode.code}</p>
                <p className="text-[10px] text-on-surface-variant font-mono mt-1">
                  Son kullanma: {formatDateTime(generatedCode.expiresAt)}
                </p>
              </div>
              <button
                onClick={() => setIsClaimOpen(false)}
                className="w-full py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
              >
                Kapat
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
