import { withTenant } from '../../withTenant';

// ============================================================================
// AUTH-203: DENETİM İZİ (yalnızca okuma — kayıt writeAuditLog ile yazılır)
// ============================================================================

export interface AuditLogRecord {
  id: string;
  tenant_id: string;
  user_id: string | null;
  trace_id: string | null;
  ip_address: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  before_value: Record<string, unknown> | null;
  after_value: Record<string, unknown> | null;
  created_at: string;
}

export async function getAuditLogs(limit = 100): Promise<AuditLogRecord[]> {
  return withTenant(async (client) => {
    const result = await client.query(
      'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1',
      [Math.min(Math.max(limit, 1), 500)]
    );
    return result.rows;
  });
}
