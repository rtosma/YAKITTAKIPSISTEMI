/**
 * İzin kataloğu — sistemdeki tüm izinlerin tek kaynağı.
 * Endpoint'ler rol değil izin ister (requirePermission); roller izinleri roles.ts'te alır.
 * Yeni izin: önce buraya, sonra PERMISSION_LABELS'a (derleyici eksikse uyarır).
 */

export const PERMISSIONS = [
  'companies.view',
  'companies.create',
  'companies.update',
  'modules.manage',
  'lifecycle.manage',
  'devices.viewAll',
  'system.view',
  'jobs.run',
  'firmware.artifacts',
  'users.resetTwoFactor',
  'vehicles.manage',
  'drivers.manage',
  'driverScores.view',
  'driverScores.compute',
  'consumption.view',
  'consumption.scan',
  'maintenance.view',
  'maintenance.manage',
  'maintenance.scan',
  'meters.view',
  'meters.manage',
  'meters.remind',
  'compliance.view',
  'compliance.manage',
  'compliance.scan',
  'vehicleDocuments.view',
  'vehicleDocuments.manage',
  'fuelLimits.view',
  'fuelLimits.manage',
  'fuelLimits.approveIncrease'
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
  'companies.view': 'Firmaları görüntüle',
  'companies.create': 'Yeni müşteri ekle',
  'companies.update': 'Firma bilgisi ve lisans güncelle',
  'modules.manage': 'Paket ve modülleri yönet',
  'lifecycle.manage': 'Firma dondur, sil, dışa aktar',
  'devices.viewAll': 'Tüm firmaların cihazlarını görüntüle',
  'system.view': 'Sistem sağlığını görüntüle',
  'jobs.run': 'Sistem görevlerini çalıştır',
  'firmware.artifacts': 'Firmware dosyalarını yönet',
  'users.resetTwoFactor': 'Kullanıcının 2FA kaydını sıfırla',
  'vehicles.manage': 'Araç ekle, düzenle, sil',
  'drivers.manage': 'Şoför ekle, düzenle, sil',
  'driverScores.view': 'Şoför davranış puanlarını görüntüle',
  'driverScores.compute': 'Şoför puanlarını yeniden hesapla',
  'consumption.view': 'Yakıt tüketimi analizlerini görüntüle',
  'consumption.scan': 'Tüketim anomalisi taramasını başlat',
  'maintenance.view': 'Bakım kayıtlarını ve araç maliyetlerini görüntüle',
  'maintenance.manage': 'Bakım kaydı gir',
  'maintenance.scan': 'Bakım hatırlatma taramasını başlat',
  'meters.view': 'Kilometre/saat sayaç okumalarını görüntüle',
  'meters.manage': 'Sayaç okuması gir (tekli ve toplu)',
  'meters.remind': 'Eksik sayaç okumaları için hatırlatma gönder',
  'compliance.view': 'Muayene, sigorta ve lastik durumlarını görüntüle',
  'compliance.manage': 'Muayene/sigorta tarihi ve lastik bilgisi gir',
  'compliance.scan': 'Uyumluluk süresi taramasını başlat',
  'vehicleDocuments.view': 'Araç belgelerini görüntüle ve indir',
  'vehicleDocuments.manage': 'Araç belgesi yükle',
  'fuelLimits.view': 'Araç yakıt limitlerini görüntüle',
  'fuelLimits.manage': 'Araç yakıt limitlerini düzenle',
  'fuelLimits.approveIncrease': 'Geçici yakıt limiti artışını onayla'
};