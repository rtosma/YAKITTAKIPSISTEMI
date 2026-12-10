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
  'maintenance.run',
  'firmware.artifacts'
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
  'maintenance.run': 'Bakım işlerini çalıştır',
  'firmware.artifacts': 'Firmware dosyalarını yönet'
};