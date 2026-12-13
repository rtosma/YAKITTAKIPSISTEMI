/**
 * Kiracı düzeyinde gerçek zamanlı yayın köprüsü (Dependency Inversion).
 *
 * `db/tenant/` modüllerinin doğrudan `socket/socketServer.ts` (sunum/iletişim
 * katmanı) import etmesini önler. `socketServer.ts` yüklendiğinde kendi
 * `broadcastToTenant` implementasyonunu kaydeder; Socket.io başlatılmamışsa
 * (örn. izole birim testler) çağrılar güvenle no-op olarak geçer.
 */
export type TenantBroadcaster = (tenantId: string, event: string, payload: unknown) => void;

let broadcaster: TenantBroadcaster | null = null;

export function registerTenantBroadcaster(fn: TenantBroadcaster | null): void {
  broadcaster = fn;
}

export function emitTenantBroadcast(tenantId: string, event: string, payload: unknown): void {
  broadcaster?.(tenantId, event, payload);
}
