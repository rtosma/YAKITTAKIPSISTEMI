import React, { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../hooks/usePermissions';
import type { Permission } from '../../utils/permissions';

interface PermissionRouteProps {
  /** Bu rotaya girmek için gereken izin (paneller için bkz. utils/permissions.ts PANELS). */
  need: Permission;
  children: ReactNode;
}

/**
 * Rota seviyesi izin koruması.
 *
 * Yetkisiz kullanıcı menüde linki görmese bile adresi elle yazarak
 * (`/panel/modules`, `/admin/tenants` ...) sayfaya girmeye çalışırsa /403'e
 * yönlendirilir. Butonların DOM'dan kaldırılmasının rota karşılığıdır.
 * Asıl güvenlik sınırı backend'dir; bu yalnızca kullanıcının girip 403
 * yağmuruna tutulacağı bir sayfayı hiç açmamasını sağlar.
 *
 * `isAuthenticated` ve `mustChangePassword` kontrolleri de burada toplanır ki
 * her layout aynı bloğu tekrarlamak zorunda kalmasın.
 */
export const PermissionRoute: React.FC<PermissionRouteProps> = ({ need, children }) => {
  const { isAuthenticated, currentUser } = useApp();
  const { can } = usePermissions();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser?.mustChangePassword) {
    return <Navigate to="/parola-degistir" replace />;
  }
  if (!currentUser || !can(need)) {
    return <Navigate to="/403" replace />;
  }

  return <>{children}</>;
};