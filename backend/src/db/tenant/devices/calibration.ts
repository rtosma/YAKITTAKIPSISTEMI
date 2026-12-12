import { NotFoundError, ConflictError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';

// ============================================================================
// FUEL-404.1 — K-Factor Uzaktan Kalibrasyon: Komut, Ack, Geri Alma, Geçmiş
// ============================================================================
// Route seviyesi (routes.ts) MQTT yayınını (mqttService.publishCommand)
// yapar — burası yalnızca DB durumunu yönetir. Bu ayrım FUEL-401'in
// dispenseSessionService.ts ile routes.ts arasındaki AYNI sorumluluk
// bölünmesini izliyor.

export interface CalibrationCommandRecord {
  id: string;
  device_id: string;
  previous_k_factor: number | null;
  new_k_factor: number;
  reason: string;
  reference_measurement: Record<string, unknown> | null;
  requested_by: string;
  requires_second_approval: boolean;
  approved_by: string | null;
  approved_at: string | null;
  status: string;
  sent_at: string | null;
  acked_at: string | null;
  is_rollback: boolean;
  created_at: string;
}

// AC: "±%20'den büyük değişiklikler ikinci onay istemelidir."
const CALIBRATION_SECOND_APPROVAL_THRESHOLD_RATIO = 0.20;

/**
 * AC: "Yetkisiz kullanıcı kalibrasyon değiştirememelidir" — bu fonksiyon
 * kasıtlı olarak rol kontrolü YAPMAZ (route'taki requirePermission('calibration.manage') zaten
 * SUPER_ADMIN/COMPANY_OWNER'a kilitler, tenantDb.ts katmanının sorumluluğu
 * DEĞİL, established pattern). Burada yalnızca iş kuralı: mevcut k_factor'e
 * göre %20 eşiği aşılırsa komut CİHAZA HİÇ GÖNDERİLMEDEN 'IKINCI_ONAY_BEKLIYOR'
 * durumunda oluşturulur — routes.ts bu durumu görüp MQTT yayınını ERTELER.
 */
export async function requestKFactorCalibration(data: {
  deviceId: string;
  newKFactor: number;
  reason: string;
  referenceMeasurement?: Record<string, unknown>;
  requestedByUserId: string;
}): Promise<CalibrationCommandRecord> {
  return withTenant(async (client, tenantId) => {
    const deviceRes = await client.query('SELECT k_factor FROM hardware_devices WHERE device_id = $1', [data.deviceId]);
    if (deviceRes.rows.length === 0) {
      throw new NotFoundError(`'${data.deviceId}' kimlikli bir cihaz bulunamadı.`, { error: 'DEVICE_NOT_FOUND' });
    }
    const previousKFactor = deviceRes.rows[0].k_factor !== null ? Number(deviceRes.rows[0].k_factor) : null;

    const changeRatio = previousKFactor && previousKFactor > 0
      ? Math.abs(data.newKFactor - previousKFactor) / previousKFactor
      : 0; // İlk kalibrasyon (previousKFactor NULL) — karşılaştıracak bir temel yok, ikinci onay istenmez.
    const requiresSecondApproval = changeRatio > CALIBRATION_SECOND_APPROVAL_THRESHOLD_RATIO;

    const id = generateId('calib');
    const result = await client.query(
      `INSERT INTO calibration_commands
         (id, tenant_id, device_id, previous_k_factor, new_k_factor, reason, reference_measurement, requested_by, requires_second_approval, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10) RETURNING *`,
      [
        id, tenantId, data.deviceId, previousKFactor, data.newKFactor, data.reason,
        JSON.stringify(data.referenceMeasurement ?? null), data.requestedByUserId, requiresSecondApproval,
        requiresSecondApproval ? 'IKINCI_ONAY_BEKLIYOR' : 'BEKLIYOR'
      ]
    );

    await writeAuditLog(client, {
      action: 'CALIBRATION_REQUESTED',
      targetType: 'hardware_device',
      targetId: data.deviceId,
      beforeValue: { kFactor: previousKFactor },
      afterValue: { newKFactor: data.newKFactor, reason: data.reason, requiresSecondApproval, changeRatio }
    });

    return result.rows[0];
  });
}

/**
 * İkinci onay — %20 eşiğini aşan bir isteği SUPER_ADMIN/COMPANY_OWNER
 * (aynı kişi de olabilir, ticket iki farklı kişi şartı koşmuyor) onaylar.
 * Onaydan SONRA route bu satırı MQTT'ye gönderir (status hâlâ 'BEKLIYOR'
 * olarak dönüyor — cihazın ack'i gelene kadar "uygulandı" sayılmaz).
 */
export async function approveKFactorCalibration(commandId: string, approvedByUserId: string): Promise<CalibrationCommandRecord> {
  return withTenant(async (client) => {
    const result = await client.query(
      `UPDATE calibration_commands
       SET status = 'BEKLIYOR', approved_by = $1, approved_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND status = 'IKINCI_ONAY_BEKLIYOR'
       RETURNING *`,
      [approvedByUserId, commandId]
    );
    if (result.rows.length === 0) {
      throw new NotFoundError(
        `'${commandId}' kimlikli, ikinci onay bekleyen bir kalibrasyon komutu bulunamadı.`,
        { error: 'CALIBRATION_COMMAND_NOT_FOUND' }
      );
    }

    await writeAuditLog(client, {
      action: 'CALIBRATION_SECOND_APPROVAL_GRANTED',
      targetType: 'calibration_command',
      targetId: commandId,
      afterValue: { approvedBy: approvedByUserId }
    });

    return result.rows[0];
  });
}

/** Route, approve/request sonrası MQTT yayınını yaptıktan SONRA çağırır — sent_at'i işaretler. */
export async function markCalibrationSent(commandId: string): Promise<void> {
  return withTenant(async (client) => {
    await client.query(`UPDATE calibration_commands SET sent_at = CURRENT_TIMESTAMP WHERE id = $1`, [commandId]);
  });
}

/**
 * AC: "Cihaz onayı (ack) alınmadan değişiklik 'uygulandı' gösterilmemelidir."
 * hardware_devices.k_factor YALNIZCA burada, gerçek bir ack üzerine güncellenir.
 */
export async function recordCalibrationAck(deviceId: string, commandId: string, appliedKFactor: number): Promise<CalibrationCommandRecord> {
  return withTenant(async (client) => {
    const cmdRes = await client.query(
      `UPDATE calibration_commands SET status = 'ONAYLANDI', acked_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND device_id = $2 AND status = 'BEKLIYOR' RETURNING *`,
      [commandId, deviceId]
    );
    if (cmdRes.rows.length === 0) {
      throw new NotFoundError(
        `'${commandId}' kimlikli, ack bekleyen bir kalibrasyon komutu bulunamadı.`,
        { error: 'CALIBRATION_COMMAND_NOT_FOUND' }
      );
    }

    await client.query('UPDATE hardware_devices SET k_factor = $1 WHERE device_id = $2', [appliedKFactor, deviceId]);

    await writeAuditLog(client, {
      action: 'CALIBRATION_ACKED',
      targetType: 'hardware_device',
      targetId: deviceId,
      afterValue: { commandId, appliedKFactor }
    });

    return cmdRes.rows[0];
  });
}

export async function recordCalibrationNack(deviceId: string, commandId: string, reason?: string): Promise<CalibrationCommandRecord> {
  return withTenant(async (client) => {
    const result = await client.query(
      `UPDATE calibration_commands SET status = 'REDDEDILDI'
       WHERE id = $1 AND device_id = $2 AND status = 'BEKLIYOR' RETURNING *`,
      [commandId, deviceId]
    );
    if (result.rows.length === 0) {
      throw new NotFoundError(
        `'${commandId}' kimlikli, ack bekleyen bir kalibrasyon komutu bulunamadı.`,
        { error: 'CALIBRATION_COMMAND_NOT_FOUND' }
      );
    }

    await writeAuditLog(client, {
      action: 'CALIBRATION_NACKED',
      targetType: 'hardware_device',
      targetId: deviceId,
      afterValue: { commandId, reason: reason ?? null }
    });

    return result.rows[0];
  });
}

export async function getCalibrationHistory(deviceId: string): Promise<CalibrationCommandRecord[]> {
  return withTenant(async (client) => {
    const result = await client.query(
      'SELECT * FROM calibration_commands WHERE device_id = $1 ORDER BY created_at DESC',
      [deviceId]
    );
    return result.rows;
  });
}

/**
 * AC: "Kalibrasyon geçmişi silinemez olmalıdır." Geri alma bir DELETE/UPDATE
 * değil, önceki başarılı (ONAYLANDI) değere dönen YENİ bir komuttur — normal
 * kalibrasyon isteğiyle AYNI ack akışından geçer (cihaz onaylamadan
 * "geri alındı" sayılmaz).
 */
export async function rollbackKFactorCalibration(deviceId: string, requestedByUserId: string): Promise<CalibrationCommandRecord> {
  return withTenant(async (client, tenantId) => {
    const currentRes = await client.query('SELECT k_factor FROM hardware_devices WHERE device_id = $1', [deviceId]);
    if (currentRes.rows.length === 0) {
      throw new NotFoundError(`'${deviceId}' kimlikli bir cihaz bulunamadı.`, { error: 'DEVICE_NOT_FOUND' });
    }
    const currentKFactor = currentRes.rows[0].k_factor !== null ? Number(currentRes.rows[0].k_factor) : null;

    // Şu anki değerden ÖNCEKİ son başarılı (ONAYLANDI) kalibrasyonu bul —
    // bu satırın previous_k_factor'ü, geri dönülecek hedef değerdir.
    const previousSuccessRes = await client.query(
      `SELECT previous_k_factor FROM calibration_commands
       WHERE device_id = $1 AND status = 'ONAYLANDI'
       ORDER BY acked_at DESC LIMIT 1`,
      [deviceId]
    );
    if (previousSuccessRes.rows.length === 0 || previousSuccessRes.rows[0].previous_k_factor === null) {
      throw new ConflictError(
        `'${deviceId}' cihazı için geri dönülecek önceki bir kalibrasyon kaydı yok.`,
        { error: 'NO_PREVIOUS_CALIBRATION' }
      );
    }
    const rollbackTarget = Number(previousSuccessRes.rows[0].previous_k_factor);

    const id = generateId('calib');
    const result = await client.query(
      `INSERT INTO calibration_commands
         (id, tenant_id, device_id, previous_k_factor, new_k_factor, reason, requested_by, requires_second_approval, status, is_rollback)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'BEKLIYOR',TRUE) RETURNING *`,
      [id, tenantId, deviceId, currentKFactor, rollbackTarget, 'Bir önceki onaylı kalibrasyona geri alma', requestedByUserId, false]
    );

    await writeAuditLog(client, {
      action: 'CALIBRATION_ROLLBACK_REQUESTED',
      targetType: 'hardware_device',
      targetId: deviceId,
      beforeValue: { kFactor: currentKFactor },
      afterValue: { rollbackTarget }
    });

    return result.rows[0];
  });
}

// ============================================================================
// FUEL-404.2 — Kalibrasyon Test Alımı (Referans Kap ile Sapma Hesabı)
// ============================================================================

export interface CalibrationTestIntakeRecord {
  id: string;
  device_id: string;
  tank_name: string;
  reference_volume_liters: number;
  measured_liters: number;
  ambient_temperature_celsius: number | null;
  k_factor_at_test: number;
  deviation_ratio: number;
  proposed_k_factor: number;
  verifies_calibration_command_id: string | null;
  requested_by: string;
  created_at: string;
}

/**
 * AC: "Test alımı normal ikmal olarak faturalandırılmamalı ama stoktan
 * düşmelidir." Bilerek transactions'a HİÇ yazmıyor (createTransaction/
 * finalizeDispenseSession/syncOfflineDispenseBatch'in HİÇBİRİNİ çağırmıyor)
 * — yalnızca tankın current_level_liters'ını AYNI FOR UPDATE kilitli
 * desenle düşürüyor. Bu, "raporlarda ayrı sınıflandırılması" AC'sini de
 * doğal olarak sağlıyor: transactions'ı sorgulayan hiçbir mevcut rapor bu
 * tabloyu hiç görmez.
 *
 * K-factor önerisi formülü ticket'ın kendi notu: yeni = eski × (ölçülen / gerçek).
 */
export async function recordCalibrationTestIntake(data: {
  deviceId: string;
  tankName: string;
  siteName: string;
  referenceVolumeLiters: number;
  measuredLiters: number;
  ambientTemperatureCelsius?: number;
  verifiesCalibrationCommandId?: string;
  requestedByUserId: string;
}): Promise<{ intake: CalibrationTestIntakeRecord; recommendedKFactor: number; basedOnSingleMeasurement: boolean }> {
  return withTenant(async (client, tenantId) => {
    const deviceRes = await client.query('SELECT k_factor FROM hardware_devices WHERE device_id = $1', [data.deviceId]);
    if (deviceRes.rows.length === 0) {
      throw new NotFoundError(`'${data.deviceId}' kimlikli bir cihaz bulunamadı.`, { error: 'DEVICE_NOT_FOUND' });
    }
    const kFactorAtTest = deviceRes.rows[0].k_factor !== null ? Number(deviceRes.rows[0].k_factor) : null;
    if (kFactorAtTest === null) {
      throw new ConflictError(
        `'${data.deviceId}' cihazının hiç kalibre edilmiş bir k_factor'ü yok — önce bir başlangıç kalibrasyonu (POST /devices/${data.deviceId}/calibration) uygulanmalı.`,
        { error: 'NO_BASELINE_K_FACTOR' }
      );
    }

    // Henüz cihaz tarafından ACK'lenmemiş (uygulanmamış) bir kalibrasyonun
    // "doğrulandığını" iddia etmek mantıksal olarak tutarsız olurdu —
    // verifiesCalibrationCommandId yalnızca GERÇEKTEN uygulanmış (ONAYLANDI)
    // bir komutu işaret edebilir.
    if (data.verifiesCalibrationCommandId) {
      const cmdRes = await client.query(
        `SELECT status FROM calibration_commands WHERE id = $1 AND device_id = $2`,
        [data.verifiesCalibrationCommandId, data.deviceId]
      );
      if (cmdRes.rows.length === 0) {
        throw new NotFoundError(`'${data.verifiesCalibrationCommandId}' kimlikli bir kalibrasyon komutu bulunamadı.`, { error: 'CALIBRATION_COMMAND_NOT_FOUND' });
      }
      if (cmdRes.rows[0].status !== 'ONAYLANDI') {
        throw new ConflictError(
          `'${data.verifiesCalibrationCommandId}' kimlikli komut henüz cihaz tarafından onaylanmadı (durum: ${cmdRes.rows[0].status}) — doğrulama alımı yalnızca ONAYLANDI bir komut için yapılabilir.`,
          { error: 'CALIBRATION_NOT_YET_ACKED' }
        );
      }
    }

    // Tank kilidi + düşümü — createTransaction/syncOfflineDispenseBatch'teki
    // AYNI desen, ama BİLEREK transactions'a INSERT YOK.
    const tankResult = await client.query(
      'SELECT id, capacity_liters, current_level_liters FROM tanks WHERE name = $1 AND site_name = $2 FOR UPDATE',
      [data.tankName, data.siteName]
    );
    if (tankResult.rows.length === 0) {
      throw new NotFoundError(`'${data.tankName}' tankı '${data.siteName}' şantiyesinde bulunamadı.`, { error: 'TANK_NOT_FOUND' });
    }
    const tank = tankResult.rows[0];
    const newLevel = Math.max(0, Number(tank.current_level_liters) - data.measuredLiters);
    const percentage = (newLevel / Number(tank.capacity_liters)) * 100;
    const newStatus = percentage < 20 ? 'KRİTİK' : percentage < 40 ? 'UYARI' : 'GÜVENLİ';
    await client.query('UPDATE tanks SET current_level_liters = $1, status = $2 WHERE id = $3', [newLevel, newStatus, tank.id]);

    const deviationRatio = Math.abs(data.measuredLiters - data.referenceVolumeLiters) / data.referenceVolumeLiters;
    const proposedKFactor = kFactorAtTest * (data.measuredLiters / data.referenceVolumeLiters);

    const id = generateId('testintake');
    const result = await client.query(
      `INSERT INTO calibration_test_intakes
         (id, tenant_id, device_id, tank_name, reference_volume_liters, measured_liters, ambient_temperature_celsius, k_factor_at_test, deviation_ratio, proposed_k_factor, verifies_calibration_command_id, requested_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [
        id, tenantId, data.deviceId, data.tankName, data.referenceVolumeLiters, data.measuredLiters,
        data.ambientTemperatureCelsius ?? null, kFactorAtTest, deviationRatio, proposedKFactor,
        data.verifiesCalibrationCommandId ?? null, data.requestedByUserId
      ]
    );
    const intake: CalibrationTestIntakeRecord = result.rows[0];

    // AC: "Tek ölçüm yanıltıcı olabilir; en az 2 test alımının ortalaması
    // önerilmelidir." Bu cihaz için (bu dahil) son 2 ölçümün proposed_k_factor
    // ortalaması hesaplanır; yalnızca 1 ölçüm varsa tek başına kullanılır ama
    // basedOnSingleMeasurement=true ile işaretlenip çağıran tarafa bildirilir.
    const recentRes = await client.query(
      `SELECT proposed_k_factor FROM calibration_test_intakes
       WHERE device_id = $1 ORDER BY created_at DESC LIMIT 2`,
      [data.deviceId]
    );
    const recentValues = recentRes.rows.map((r) => Number(r.proposed_k_factor));
    const recommendedKFactor = recentValues.reduce((sum, v) => sum + v, 0) / recentValues.length;

    // AC: "Doğrulama alımı sonucu kalibrasyon geçmişine yazılmalıdır."
    await writeAuditLog(client, {
      action: data.verifiesCalibrationCommandId ? 'CALIBRATION_VERIFICATION_PASS_RECORDED' : 'CALIBRATION_TEST_INTAKE_RECORDED',
      targetType: 'hardware_device',
      targetId: data.deviceId,
      afterValue: {
        referenceVolumeLiters: data.referenceVolumeLiters,
        measuredLiters: data.measuredLiters,
        deviationRatio,
        proposedKFactor,
        recommendedKFactor,
        verifiesCalibrationCommandId: data.verifiesCalibrationCommandId ?? null
      }
    });

    return { intake, recommendedKFactor, basedOnSingleMeasurement: recentValues.length < 2 };
  });
}

export async function getCalibrationTestIntakes(deviceId: string): Promise<CalibrationTestIntakeRecord[]> {
  return withTenant(async (client) => {
    const result = await client.query(
      'SELECT * FROM calibration_test_intakes WHERE device_id = $1 ORDER BY created_at DESC',
      [deviceId]
    );
    return result.rows;
  });
}
