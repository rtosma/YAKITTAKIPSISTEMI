import crypto from 'crypto';
import { PoolClient } from 'pg';
import { BadRequestError, ConflictError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { nextRolloutStep, type RolloutDeviceStatus, type RolloutStep } from '../../../iot/firmwareRolloutPlan';
import { withTenant } from '../../withTenant';

// ============================================================================
// [IOT-306] OTA FİRMWARE DAĞITIM SERVİSİ — VERİ ERİŞİM KATMANI
// ============================================================================
// Sıradaki adımın kararı iot/firmwareRolloutPlan.ts'te (saf), komut gönderme
// services/firmwareRolloutService.ts'te. Burada karar ile cihaz satırlarının
// yazılması TEK işlemde, rollout satırı KİLİTLİYKEN yapılır: süpürücü, cihaz
// bildirimi ve birden çok backend kopyası aynı anda gelse de aynı cihaza iki kez
// komut gitmez. `firmware_artifacts` RLS'siz (app_user yalnızca okur).

/** Komut gönderilip ACK'i hiç kaydedilemedi (gönderen süreç öldü; ACK beklemesi ~35 sn). */
const ACK_TIMEOUT = '5 minutes';
/** Cihaz komutu kabul etti ama sonuç bildirmedi (yoğun pompa, kötü hat, kapalı cihaz). */
const INSTALL_TIMEOUT = '24 hours';

export interface FirmwareRolloutRecord {
  id: string;
  tenant_id: string;
  firmware_artifact_id: string;
  site_name: string | null;
  current_stage_pct: number;
  target_device_count: number;
  failure_threshold_pct: string;
  status: 'DEVAM_EDIYOR' | 'DURDURULDU' | 'TAMAMLANDI';
  halted_reason: string | null;
  halted_at: string | null;
  started_by: string;
  auto_advance: boolean;
  created_at: string;
}

export interface FirmwareRolloutDeviceRecord {
  id: string;
  tenant_id: string;
  rollout_id: string;
  device_id: string;
  stage_pct: number;
  command_id: string | null;
  status: RolloutDeviceStatus;
  failure_reason: string | null;
  dispatched_at: string;
  resolved_at: string | null;
}

async function eligibleDevices(
  client: PoolClient,
  tenantId: string,
  hardwareRevision: string,
  targetVersion: string,
  siteName: string | null,
  rolloutId: string | null
): Promise<string[]> {
  const res = await client.query(
    `SELECT device_id FROM hardware_devices
      WHERE tenant_id = $1 AND status = 'AKTİF' AND hardware_revision = $2
        AND (firmware_version IS DISTINCT FROM $3)
        AND ($4::varchar IS NULL OR site_name = $4)
        AND NOT EXISTS (SELECT 1 FROM firmware_rollout_devices d WHERE d.rollout_id = $5 AND d.device_id = hardware_devices.device_id)
      ORDER BY device_id`,
    [tenantId, hardwareRevision, targetVersion, siteName, rolloutId]
  );
  return res.rows.map((r: any) => r.device_id);
}

export async function createFirmwareRollout(
  data: { firmwareArtifactId: string; hardwareRevision: string; version: string; siteName: string | null; failureThresholdPct?: number },
  startedByUserId: string
): Promise<FirmwareRolloutRecord> {
  return withTenant(async (client, tenantId) => {
    // Aynı donanıma eşzamanlı iki dağıtım cihazlara birbirini ezen komutlar gönderir.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`fw-rollout:${tenantId}:${data.hardwareRevision}`]);
    const active = await client.query(
      `SELECT r.id FROM firmware_rollouts r JOIN firmware_artifacts a ON a.id = r.firmware_artifact_id
        WHERE r.status = 'DEVAM_EDIYOR' AND r.auto_advance AND a.hardware_revision = $1
          AND (r.site_name IS NULL OR $2::varchar IS NULL OR r.site_name = $2)
        LIMIT 1`,
      [data.hardwareRevision, data.siteName]
    );
    if (active.rows.length > 0) {
      throw new ConflictError(
        `Bu donanım için süren bir dağıtım var (${active.rows[0].id}). Bitmesini bekleyin ya da durdurun.`,
        { error: 'ROLLOUT_IN_PROGRESS', rolloutId: active.rows[0].id }
      );
    }
    const eligible = await eligibleDevices(client, tenantId, data.hardwareRevision, data.version, data.siteName, null);
    if (eligible.length === 0) {
      throw new BadRequestError('Bu firmware sürümü için güncellenmesi gereken uygun cihaz bulunamadı.', { error: 'NO_ELIGIBLE_DEVICES' });
    }
    const id = generateId('fwroll');
    const res = await client.query(
      `INSERT INTO firmware_rollouts (id, tenant_id, firmware_artifact_id, site_name, target_device_count, failure_threshold_pct, started_by, auto_advance)
       VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) RETURNING *`,
      [id, tenantId, data.firmwareArtifactId, data.siteName, eligible.length, data.failureThresholdPct ?? 20, startedByUserId]
    );
    await writeAuditLog(client, {
      action: 'FIRMWARE_ROLLOUT_STARTED',
      targetType: 'firmware_rollout',
      targetId: id,
      afterValue: { firmwareArtifactId: data.firmwareArtifactId, siteName: data.siteName, targetDeviceCount: eligible.length }
    });
    return res.rows[0];
  });
}

export interface RolloutAdvance {
  rollout: FirmwareRolloutRecord;
  /** DONE: dağıtım artık sürmüyor (bitmiş/durdurulmuş ya da eski tip). */
  step: RolloutStep | { kind: 'DONE' };
  /** Bu çağrının üstlendiği, satırı yazılmış komutlar. */
  commands: { deviceId: string; commandId: string }[];
}

/** Sıradaki adıma karar verir ve uygular (komut göndermeden). Aynı anda çağrılması güvenlidir. */
export async function advanceFirmwareRolloutState(rolloutId: string, busy: ReadonlySet<string>): Promise<RolloutAdvance> {
  return withTenant(async (client, tenantId) => {
    const locked = await client.query('SELECT * FROM firmware_rollouts WHERE id = $1 FOR UPDATE', [rolloutId]);
    if (locked.rows.length === 0) throw new NotFoundError('Rollout bulunamadı.');
    const rollout: FirmwareRolloutRecord = locked.rows[0];
    if (rollout.status !== 'DEVAM_EDIYOR' || !rollout.auto_advance) return { rollout, step: { kind: 'DONE' }, commands: [] };

    await client.query(
      `UPDATE firmware_rollout_devices
          SET status = 'BAŞARISIZ', resolved_at = CURRENT_TIMESTAMP,
              failure_reason = CASE status WHEN 'GÖNDERILDI' THEN 'Ack alınamadı (zaman aşımı).' ELSE 'Cihaz kurulum sonucunu bildirmedi (zaman aşımı).' END
        WHERE rollout_id = $1
          AND ((status = 'GÖNDERILDI' AND dispatched_at < CURRENT_TIMESTAMP - $2::interval)
            OR (status = 'KURULUYOR' AND dispatched_at < CURRENT_TIMESTAMP - $3::interval))`,
      [rolloutId, ACK_TIMEOUT, INSTALL_TIMEOUT]
    );
    const artifact = (await client.query('SELECT hardware_revision, version FROM firmware_artifacts WHERE id = $1', [rollout.firmware_artifact_id])).rows[0];
    const devices = (await client.query('SELECT stage_pct, status FROM firmware_rollout_devices WHERE rollout_id = $1', [rolloutId])).rows;
    const step = nextRolloutStep({
      targetCount: rollout.target_device_count,
      thresholdPct: Number(rollout.failure_threshold_pct),
      devices: devices.map((d: any) => ({ stagePct: d.stage_pct, status: d.status })),
      eligible: await eligibleDevices(client, tenantId, artifact.hardware_revision, artifact.version, rollout.site_name, rolloutId),
      busy
    });

    const commands: RolloutAdvance['commands'] = [];
    switch (step.kind) {
      case 'HALT':
        return {
          rollout: await updateProgress(client, rolloutId, {
            status: 'DURDURULDU',
            haltedReason: `Aşama %${step.stagePct}: başarısızlık oranı %${step.failureRatePct.toFixed(1)}, eşik %${rollout.failure_threshold_pct}.`
          }),
          step,
          commands
        };
      case 'COMPLETE':
        return { rollout: await updateProgress(client, rolloutId, { currentStagePct: 100, status: 'TAMAMLANDI' }), step, commands };
      case 'DISPATCH':
        for (const deviceId of step.deviceIds) {
          const commandId = crypto.randomUUID();
          await client.query(
            `INSERT INTO firmware_rollout_devices (id, tenant_id, rollout_id, device_id, stage_pct, command_id, status)
             VALUES ($1,$2,$3,$4,$5,$6,'GÖNDERILDI')`,
            [generateId('fwrd'), tenantId, rolloutId, deviceId, step.stagePct, commandId]
          );
          commands.push({ deviceId, commandId });
        }
        return {
          rollout: await updateProgress(client, rolloutId, { currentStagePct: step.stagePct, status: 'DEVAM_EDIYOR' }),
          step,
          commands
        };
      default:
        return { rollout, step, commands };
    }
  });
}

/** Komutun ACK/NACK/zaman aşımı sonucu. Cihaz kendi sonucunu bu arada bildirmişse (FW-1311) onu ezmez. */
export async function recordRolloutCommandResult(commandId: string, result: { accepted: true } | { accepted: false; reason: string }): Promise<void> {
  return withTenant(async (client) => {
    await client.query(
      `UPDATE firmware_rollout_devices
          SET status = $2::varchar, failure_reason = $3, resolved_at = CASE WHEN $2::varchar = 'KURULUYOR' THEN NULL ELSE CURRENT_TIMESTAMP END
        WHERE command_id = $1 AND status = 'GÖNDERILDI'`,
      [commandId, result.accepted ? 'KURULUYOR' : 'BAŞARISIZ', result.accepted ? null : result.reason]
    );
  });
}

const REPORT_STATUS = { INSTALLED: 'BAŞARILI', FAILED: 'BAŞARISIZ', ROLLED_BACK: 'GERİ_ALINDI' } as const;

/**
 * FW-1311 — cihazın bildirdiği kurulum sonucu. Dağıtım satırı yalnızca o cihaza gönderilen komutun
 * kimliğiyle bulunur; cihazın çalıştırdığı sürüm her durumda güncellenir.
 */
export async function recordDeviceFirmwareReport(
  deviceId: string,
  report: { commandId: string; status: keyof typeof REPORT_STATUS; reason?: string; version?: string; currentVersion: string }
): Promise<{ rolloutId: string | null }> {
  return withTenant(async (client) => {
    await client.query('UPDATE hardware_devices SET firmware_version = $2 WHERE device_id = $1', [deviceId, report.currentVersion]);
    const res = await client.query(
      `UPDATE firmware_rollout_devices SET status = $3, failure_reason = $4, resolved_at = CURRENT_TIMESTAMP
        WHERE command_id = $1 AND device_id = $2 RETURNING id, rollout_id`,
      [report.commandId, deviceId, REPORT_STATUS[report.status], report.status === 'INSTALLED' ? null : report.reason ?? report.status]
    );
    await writeAuditLog(client, {
      action: `FIRMWARE_${report.status}`,
      targetType: 'hardware_device',
      targetId: deviceId,
      afterValue: { ...report, rolloutId: res.rows[0]?.rollout_id ?? null }
    });
    return { rolloutId: res.rows[0]?.rollout_id ?? null };
  });
}

/** AC: "cihaz tarafı rollback sinyalinin izlenmesi" (FW-1311) — bkz. schema.sql notu. */
export async function recordRolloutDeviceRollback(rolloutId: string, deviceId: string, reason: string): Promise<FirmwareRolloutDeviceRecord> {
  return withTenant(async (client) => {
    const res = await client.query(
      `UPDATE firmware_rollout_devices SET status = 'GERİ_ALINDI', failure_reason = $3, resolved_at = CURRENT_TIMESTAMP
        WHERE rollout_id = $1 AND device_id = $2 RETURNING *`,
      [rolloutId, deviceId, reason]
    );
    if (res.rows.length === 0) throw new NotFoundError('Bu rollout için bu cihaza ait bir kayıt bulunamadı.');
    await writeAuditLog(client, {
      action: 'FIRMWARE_ROLLOUT_DEVICE_ROLLBACK',
      targetType: 'firmware_rollout_device',
      targetId: res.rows[0].id,
      afterValue: { rolloutId, deviceId, reason }
    });
    return res.rows[0];
  });
}

async function updateProgress(
  client: PoolClient,
  rolloutId: string,
  data: { currentStagePct?: number; status: 'DEVAM_EDIYOR' | 'DURDURULDU' | 'TAMAMLANDI'; haltedReason?: string }
): Promise<FirmwareRolloutRecord> {
  const res = await client.query(
    `UPDATE firmware_rollouts
        SET current_stage_pct = COALESCE($2, current_stage_pct),
            status = $3::varchar,
            halted_reason = COALESCE($4, halted_reason),
            halted_at = CASE WHEN $3::varchar = 'DURDURULDU' THEN CURRENT_TIMESTAMP ELSE halted_at END
      WHERE id = $1 RETURNING *`,
    [rolloutId, data.currentStagePct ?? null, data.status, data.haltedReason ?? null]
  );
  await writeAuditLog(client, {
    action: data.status === 'DURDURULDU' ? 'FIRMWARE_ROLLOUT_HALTED' : 'FIRMWARE_ROLLOUT_ADVANCED',
    targetType: 'firmware_rollout',
    targetId: rolloutId,
    afterValue: { status: data.status, currentStagePct: data.currentStagePct, haltedReason: data.haltedReason }
  });
  return res.rows[0];
}

/** Operatör durdurması: yeni cihaza gönderilmez (gönderilmiş komut geri alınamaz). */
export async function haltFirmwareRollout(rolloutId: string, reason: string): Promise<FirmwareRolloutRecord> {
  return withTenant(async (client) => {
    const res = await client.query('SELECT status FROM firmware_rollouts WHERE id = $1 FOR UPDATE', [rolloutId]);
    if (res.rows.length === 0) throw new NotFoundError('Rollout bulunamadı.');
    if (res.rows[0].status !== 'DEVAM_EDIYOR') {
      throw new ConflictError('Yalnızca süren bir dağıtım durdurulabilir.', { error: 'ROLLOUT_NOT_RUNNING', status: res.rows[0].status });
    }
    return updateProgress(client, rolloutId, { status: 'DURDURULDU', haltedReason: `Operatör durdurdu: ${reason}` });
  });
}

export async function getRunningFirmwareRolloutIds(): Promise<string[]> {
  return withTenant(async (client) => {
    const res = await client.query(`SELECT id FROM firmware_rollouts WHERE status = 'DEVAM_EDIYOR' AND auto_advance ORDER BY created_at`);
    return res.rows.map((r: any) => r.id);
  });
}

export async function getFirmwareRollouts(filters: { status?: string }): Promise<FirmwareRolloutRecord[]> {
  return withTenant(async (client) => {
    const where = filters.status ? `WHERE status = $1` : '';
    const params = filters.status ? [filters.status] : [];
    const res = await client.query(`SELECT * FROM firmware_rollouts ${where} ORDER BY created_at DESC`, params);
    return res.rows;
  });
}

export async function getFirmwareRollout(id: string): Promise<{ rollout: FirmwareRolloutRecord; devices: FirmwareRolloutDeviceRecord[] }> {
  return withTenant(async (client) => {
    const rolloutRes = await client.query('SELECT * FROM firmware_rollouts WHERE id = $1', [id]);
    if (rolloutRes.rows.length === 0) throw new NotFoundError('Rollout bulunamadı.');
    const devicesRes = await client.query('SELECT * FROM firmware_rollout_devices WHERE rollout_id = $1 ORDER BY stage_pct, device_id', [id]);
    return { rollout: rolloutRes.rows[0], devices: devicesRes.rows };
  });
}
