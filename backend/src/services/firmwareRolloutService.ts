import { sendCommandWithAck } from '../iot/commandQueueService';
import { listActiveSessions } from './dispenseSessionService';
import { getFirmwareArtifact, type FirmwareArtifactRecord } from '../db/adminDb';
import {
  createFirmwareRollout,
  advanceFirmwareRolloutState,
  recordRolloutCommandResult,
  recordRolloutDeviceRollback,
  recordDeviceFirmwareReport,
  haltFirmwareRollout,
  getRunningFirmwareRolloutIds,
  getFirmwareRollout,
  getFirmwareRollouts,
  raiseAlarmForCurrentTenant,
  type FirmwareRolloutDeviceRecord,
  type FirmwareRolloutRecord,
  type RolloutAdvance
} from '../db/tenantDb';
import { logger } from '../utils/logger';
import type { FirmwareStatusReportDTO } from '../schemas/firmwareRolloutSchema';

/**
 * IOT-306 / FW-1311 — kademeli OTA rollout orkestrasyonu (%10 → %50 → %100).
 *
 * Aşama, o aşamadaki cihazların kurulum sonucu (cihazın POST /telemetry/firmware-status bildirimi)
 * belli olmadan bitmez. Dağıtımı ilerleten üç şey: başlatma isteği, cihazın sonuç bildirimi ve
 * 30 sn'lik süpürücü (deviceJobs: zaman aşımı, ikmali biten cihaz, çöken süreç). Hepsi
 * advanceFirmwareRolloutState'i çağırır; karar ve satırlar orada kilit altında yazılır, burada
 * yalnızca komut gönderilir.
 */

export interface RolloutStageResult {
  stagePct: number;
  dispatched: number;
  /** Komutu kabul eden (ACK) — kurulum sonucu değil. */
  accepted: number;
  failed: number;
  skippedBusyDeviceIds: string[];
}

export interface StartRolloutResult {
  rollout: FirmwareRolloutRecord;
  /** İlk aşamanın gönderimi; sonraki aşamalar sonuçlar geldikçe ilerler (GET /firmware-rollouts/:id). */
  stage: RolloutStageResult;
}

async function advance(rolloutId: string): Promise<RolloutAdvance> {
  const busy = new Set((await listActiveSessions()).map((s) => s.deviceId));
  const adv = await advanceFirmwareRolloutState(rolloutId, busy);
  if (adv.step.kind === 'HALT') await onHalted(adv.rollout);
  else if (adv.step.kind === 'COMPLETE') logger.info({ rolloutId }, '✅ [IOT-306] Firmware dağıtımı tamamlandı.');
  return adv;
}

/** Dağıtım artık arka planda durduğu için operatör bunu yanıttan değil alarmdan görür. */
async function onHalted(rollout: FirmwareRolloutRecord): Promise<void> {
  logger.error({ rolloutId: rollout.id, reason: rollout.halted_reason }, '🚨 [IOT-306] Firmware dağıtımı DURDURULDU — başarısızlık eşiği aşıldı.');
  try {
    const artifact = await getFirmwareArtifact(rollout.firmware_artifact_id);
    await raiseAlarmForCurrentTenant({
      alarmKey: `FIRMWARE_ROLLOUT_HALTED:${rollout.id}`,
      category: 'FIRMWARE_ROLLOUT_HALTED',
      severity: 'CRITICAL',
      title: `Firmware dağıtımı durdu: ${artifact.version}`,
      siteName: rollout.site_name ?? undefined,
      subjectType: 'FIRMWARE_ROLLOUT',
      subjectId: rollout.id,
      detail: { version: artifact.version, hardwareRevision: artifact.hardware_revision, reason: rollout.halted_reason }
    });
  } catch (err) {
    logger.error({ err, rolloutId: rollout.id }, '🚨 [IOT-306] Durdurulan dağıtım için alarm üretilemedi.');
  }
}

/** Üstlenilen komutları PARALEL gönderir (sıralı: 100 cihaz × ~8 sn ack dakikalar sürerdi). */
async function sendCommands(artifact: FirmwareArtifactRecord, commands: RolloutAdvance['commands']): Promise<{ accepted: number; failed: number }> {
  let accepted = 0;
  await Promise.all(
    commands.map(async ({ deviceId, commandId }) => {
      const result = await sendCommandWithAck(
        deviceId,
        'OTA_UPDATE',
        {
          artifactId: artifact.id,
          version: artifact.version,
          hardwareRevision: artifact.hardware_revision,
          artifactUrl: artifact.artifact_url,
          sha256: artifact.sha256,
          signature: artifact.signature
        },
        { commandId }
      );
      if (result.status === 'ACKED') {
        accepted++;
        await recordRolloutCommandResult(commandId, { accepted: true });
      } else {
        const reason = result.status === 'NACKED' ? 'Cihaz güncellemeyi reddetti (NACK).' : 'Ack alınamadı (zaman aşımı).';
        await recordRolloutCommandResult(commandId, { accepted: false, reason });
      }
    })
  );
  return { accepted, failed: commands.length - accepted };
}

/** Gönderir; gönderilenlerden reddeden/yanıtsız kalan varsa hemen yeniden değerlendirir. */
async function sendAndReevaluate(adv: RolloutAdvance): Promise<{ accepted: number; failed: number; rollout: FirmwareRolloutRecord }> {
  const artifact = await getFirmwareArtifact(adv.rollout.firmware_artifact_id);
  const sent = await sendCommands(artifact, adv.commands);
  if (sent.failed === 0) return { ...sent, rollout: adv.rollout };
  const next = await advance(adv.rollout.id);
  sendInBackground(next);
  return { ...sent, rollout: next.rollout };
}

/** ACK beklemesi (~35 sn) çağıranı tutmaz. Süreç ölürse satır zaman aşımıyla kapanır. */
function sendInBackground(adv: RolloutAdvance): void {
  if (adv.commands.length === 0) return;
  void sendAndReevaluate(adv).catch((err) => {
    logger.error({ err, rolloutId: adv.rollout.id }, '🚨 [IOT-306] Firmware komutları gönderilemedi.');
  });
}

/** Dağıtımı bir adım ilerletir; komutlar arka planda gider. */
export async function advanceFirmwareRollout(rolloutId: string): Promise<void> {
  sendInBackground(await advance(rolloutId));
}

/** Süpürücü (kiracı bağlamında). */
export async function advanceRunningFirmwareRollouts(): Promise<void> {
  for (const id of await getRunningFirmwareRolloutIds()) await advanceFirmwareRollout(id);
}

/**
 * AC: "Cihaz grubuna kademeli dağıtım yapılabilmelidir", "İkmal sırasında güncelleme
 * başlatılmamalıdır", "Başarısızlık eşiği aşıldığında rollout otomatik durmalıdır."
 * İlk aşamanın ACK'lerini bekler (operatör hemen görsün).
 */
export async function startFirmwareRollout(firmwareArtifactId: string, siteName: string | null, startedByUserId: string): Promise<StartRolloutResult> {
  const artifact = await getFirmwareArtifact(firmwareArtifactId);
  const created = await createFirmwareRollout(
    { firmwareArtifactId, hardwareRevision: artifact.hardware_revision, version: artifact.version, siteName },
    startedByUserId
  );
  const first = await advance(created.id);
  const stage: RolloutStageResult = { stagePct: 0, dispatched: first.commands.length, accepted: 0, failed: 0, skippedBusyDeviceIds: [] };
  if (first.step.kind === 'DISPATCH' || first.step.kind === 'DEFER') {
    stage.stagePct = first.step.stagePct;
    stage.skippedBusyDeviceIds = first.step.skippedBusyDeviceIds;
  }
  if (first.commands.length === 0) return { rollout: first.rollout, stage };
  const { accepted, failed, rollout } = await sendAndReevaluate(first);
  return { rollout, stage: { ...stage, accepted, failed } };
}

export async function reportRolloutDeviceRollback(rolloutId: string, deviceId: string, reason: string): Promise<FirmwareRolloutDeviceRecord> {
  const record = await recordRolloutDeviceRollback(rolloutId, deviceId, reason);
  await advanceFirmwareRollout(rolloutId);
  return record;
}

/**
 * FW-1311 — cihazın kendi bildirdiği KESİN sonuç (kuruldu / kurulamadı / geri alındı); ACK'in yazdığını
 * ezer ve dağıtımın aşamasını ilerletir ya da durdurur.
 */
export async function reportDeviceFirmwareStatus(deviceId: string, report: FirmwareStatusReportDTO): Promise<{ rolloutUpdated: boolean }> {
  const { rolloutId } = await recordDeviceFirmwareReport(deviceId, report);
  const line = { deviceId, ...report, rolloutId };
  if (report.status === 'INSTALLED') logger.info(line, '📦 [FW-1311] Cihaz yeni firmware ile çalışıyor.');
  else logger.error(line, `🚨 [FW-1311] Cihaz güncellenemedi: ${report.status}${report.reason ? ` (${report.reason})` : ''}`);
  if (rolloutId) {
    // Sonuç yazıldı: ilerletme hatası cihaza yansımasın (yoksa aynı sonucu yeniden gönderir); süpürücü tamamlar.
    await advanceFirmwareRollout(rolloutId).catch((err) => logger.error({ err, rolloutId }, '🚨 [IOT-306] Dağıtım ilerletilemedi.'));
  }
  return { rolloutUpdated: rolloutId !== null };
}

export { getFirmwareRollout, getFirmwareRollouts, haltFirmwareRollout };
