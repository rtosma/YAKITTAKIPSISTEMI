import { useApp } from '../context/AppContext';
import { PANELS, permissionGranted, type PanelKey, type Permission } from '../utils/permissions';

/**
 * Bileşenlerin "bu butonu göster mi / bu panele girebilir mi?" kararını verdiği kanca.
 *
 *   const { can } = usePermissions();
 *   {can('sites.manage') && <button>Yeni Şantiye</button>}
 *
 * Karar HER ZAMAN currentUser.permissions üzerinden verilir: backend'in login'de
 * döndürdüğü, roles.ts'ten çözülmüş liste. İzin adı backend'deki
 * requirePermission ile aynıdır; yazım hatası derlemede yakalanır.
 * Rol adıyla yetki kararı verilmez.
 */
export function usePermissions() {
  const { currentUser } = useApp();
  const granted = currentUser?.permissions;

  return {
    /** İşlem (buton) yetkisi. */
    can: (permission: Permission): boolean => permissionGranted(granted, permission),
    /** Panel girişi (bkz. PANELS). */
    canEnter: (panel: PanelKey): boolean => permissionGranted(granted, PANELS[panel]),
  };
}