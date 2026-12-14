import { NotFoundError, BadRequestError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { logger } from '../../../utils/logger';
import { withTenant } from '../../withTenant';
import { emitTenantBroadcast } from '../../../events/tenantBroadcastBus';

// ============================================================================
// AI-507: BİRLEŞİK ALARM YAŞAM DÖNGÜSÜ (durum, atama, susturma, eskalasyon,
//         gruplama, yanlış-pozitif geri beslemesi)
// ============================================================================

export type AlarmCategory =
  | 'THEFT' | 'CONSUMPTION_ANOMALY' | 'STOCK_RECONCILIATION' | 'OFFHOURS_DISPENSE'
  | 'RAPID_REPEAT' | 'NEGATIVE_STOCK' | 'CALIBRATION_DRIFT' | 'MANUAL_ENTRY_RATIO'
  // FUEL-406 (peer session, backend/src/iot/unauthorizedFlowDetector.ts):
  // kartsız/yetkisiz akış tespiti — dispense oturumu olmadan pompa akışı.
  | 'UNAUTHORIZED_FLOW'
  // FW-1315: cihaz akışmetre arızası bildirdi (akış yok / imkânsız debi).
  | 'FLOW_METER_FAULT'
  // FW-1312: cihazın harici pilli saati (RTC) arızalı / pili bitmiş / kaymış.
  | 'DEVICE_CLOCK_FAULT'
  // FW-1313: cihaz anormal biçimde yeniden başladı (çökme / watchdog / düşük gerilim).
  | 'DEVICE_RESET'
  // IOT-306: başarısızlık eşiği aşıldı, firmware dağıtımı kendiliğinden durdu.
  | 'FIRMWARE_ROLLOUT_HALTED'
  // FLEET-1406: araç bazlı yakıt limiti 'WARN' modunda dolduğunda.
  | 'VEHICLE_LIMIT_EXCEEDED'
  // BILL-1702 (backend/src/services/licenseWarningService.ts): lisans süresi
  // 30/15/7 gün içinde dolacak firmalara proaktif uyarı.
  | 'LICENSE_EXPIRY'
  // FLEET-1407: bir aracın bakımı süre/sayaç eşiğini geçtiğinde/yaklaştığında.
  | 'MAINTENANCE_DUE'
  // FLEET-1408: muayene/egzoz/sigorta son tarihine 30/15/7 gün kala/geçince.
  | 'COMPLIANCE_DEADLINE'
  // FLEET-1408: lastik diş derinliği yasal sınırın altında VEYA km ömrü bitti.
  | 'TIRE_REPLACEMENT_DUE'
  // INV-1506: bir envanter kaleminin stoku kritik eşiğin altına/eşitine düştü.
  | 'INVENTORY_LOW_STOCK'
  // INV-1507: bir laboratuvar test sonucu şartnameye UYGUNSUZ çıktı.
  | 'LAB_NONCONFORMING_RESULT'
  // AI-506: bir şoförün davranış skoru kritik eşiğin altına düştü.
  | 'DRIVER_BEHAVIOR_SCORE_LOW'
  // Şoför Performans Skoru: yüksek rölanti yakıt israfı eşiği aşıldı.
  | 'DRIVER_IDLE_WASTE_HIGH'
  // INV-1504: bir tankın stoku eşiğin altına düştü VEYA tüketim hızına göre
  // tahmini bitiş süresi reorder_lead_days'in içinde.
  | 'TANK_LOW_STOCK_FORECAST'
  // IOT-308: bir cihazın sağlık skoru kritik eşiğin altına düştü.
  | 'DEVICE_HEALTH_SCORE_LOW'
  // NOTIF-1603 AC: "Aylık SMS limiti aşıldığında uyarı üretilmelidir."
  | 'SMS_MONTHLY_LIMIT_EXCEEDED'
  // NOTIF-1604 AC: "Sürekli hata veren webhook otomatik devre dışı bırakılmalıdır."
  | 'WEBHOOK_AUTO_DISABLED'
  // IOT-307 AC: "Kalıcı sapmalı cihazlar panelde uyarı ile listelenmelidir" — DEVICE_HEALTH_SCORE_LOW'dan
  // KASITLI olarak AYRI: o skor 5 DAKİKALIK bir eşiğin nokta-zamanlı cezasıdır (tek bir kötü ölçüm bile
  // skoru düşürebilir); bu alarm ise hardwareAuthMiddleware.ts'in AYRI bir Redis penceresinde ÜÇ AYRI
  // istekte de 5 sn'yi aşan sapma gördüğü, yani GERÇEKTEN kalıcı/RTC pil arızası şüphesi taşıyan durum.
  | 'DEVICE_CLOCK_DRIFT'
  // COMP-602.2 AC: "Devre açıldığında yönetici bildirimi ve panelde görünür
  // uyarı." Devre kesici GLOBAL (Redis) olduğu için bu alarm, o an bekleyen
  // (QUEUED) belgesi olan HER tenant'ın kendi sweep çağrısında raporlanır.
  | 'DESPATCH_INTEGRATOR_CIRCUIT_OPEN'
  // COMP-604 AC: "Takılı kalan belgeler için uyarı (örn. 24 saattir yanıt yok)."
  | 'DESPATCH_ADVICE_TRANSMISSION_STUCK'
  | 'OTHER';
export type AlarmSeverity = 'INFO' | 'WARNING' | 'CRITICAL';
export type AlarmStatus = 'OPEN' | 'ACKNOWLEDGED' | 'INVESTIGATING' | 'RESOLVED' | 'FALSE_POSITIVE';

const SEVERITY_RANK: Record<AlarmSeverity, number> = { INFO: 0, WARNING: 1, CRITICAL: 2 };
const ALARM_TERMINAL: AlarmStatus[] = ['RESOLVED', 'FALSE_POSITIVE'];

export interface AlarmEscalationStep {
  afterMinutes: number;
  notifyRole: 'SITE_MANAGER' | 'COMPANY_OWNER' | 'SUPER_ADMIN';
}
/**
 * NOTIF-1606 AC: "Olay şiddetine göre farklı zincirler ve süreler." Ticket
 * BullMQ delayed job öneriyor — YOK; AI-507'nin var olan saatlik setInterval
 * süpürücüsü (bkz. index.ts) üzerine kurulu. INFO alarmları bu map'te YOK →
 * hiç eskalasyona girmez.
 */
export const ALARM_ESCALATION_CHAINS: Record<'CRITICAL' | 'WARNING', AlarmEscalationStep[]> = {
  CRITICAL: [
    { afterMinutes: 15, notifyRole: 'SITE_MANAGER' },
    { afterMinutes: 30, notifyRole: 'COMPANY_OWNER' },
    { afterMinutes: 60, notifyRole: 'SUPER_ADMIN' }
  ],
  WARNING: [
    { afterMinutes: 120, notifyRole: 'SITE_MANAGER' },
    { afterMinutes: 240, notifyRole: 'COMPANY_OWNER' }
  ]
};

export interface AlarmSpec {
  alarmKey: string;
  category: AlarmCategory;
  severity: AlarmSeverity;
  title: string;
  siteName?: string | null;
  subjectType?: string | null;
  subjectId?: string | null;
  detail?: Record<string, unknown>;
  sourceRef?: Record<string, unknown>;
}

export interface RaiseAlarmResult {
  alarmId: string;
  isNew: boolean;
  reopened: boolean;
  suppressed: boolean;
  status: AlarmStatus;
}

/**
 * AI-507 çekirdeği — tüm alarm kaynaklarının çağırdığı TEK huni. (tenant_id,
 * alarm_key) BENZERSİZ olduğundan aynı kök nedenden doğan tekrarlar yeni satır
 * DEĞİL, mevcut alarmın event_count'unu artırır + alarm_events'e bir olay ekler
 * (Kritik Not: "50 ayrı alarm yerine 1 alarm + 50 olay"). `client` çağıranın
 * withTenant transaction'ıdır → atomik.
 */
export async function raiseAlarm(
  client: any,
  tenantId: string,
  spec: AlarmSpec
): Promise<RaiseAlarmResult> {
  const found = await client.query(
    'SELECT id, severity, status, snoozed_until FROM alarms WHERE tenant_id = $1 AND alarm_key = $2 FOR UPDATE',
    [tenantId, spec.alarmKey]
  );

  if (found.rows.length === 0) {
    const id = generateId('alarm');
    await client.query(
      `INSERT INTO alarms (id, tenant_id, alarm_key, category, severity, title, site_name, subject_type, subject_id, source_ref)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        id, tenantId, spec.alarmKey, spec.category, spec.severity, spec.title,
        spec.siteName ?? null, spec.subjectType ?? null, spec.subjectId ?? null,
        spec.sourceRef ? JSON.stringify(spec.sourceRef) : null
      ]
    );
    await client.query(
      `INSERT INTO alarm_events (id, tenant_id, alarm_id, detail) VALUES ($1,$2,$3,$4)`,
      [generateId('almev'), tenantId, id, JSON.stringify(spec.detail ?? {})]
    );
    // FE-815 AC: "Kritik alarm ekranda anlık bildirim üretmelidir." raiseAlarm
    // ÖNCEDEN hiçbir Socket.io olayı yayınlamıyordu (rfid:unmatched/quota:
    // exhausted İLE AYNI desen burada HİÇ yoktu) — bir alarm merkezi canlı
    // besleme olmadan yalnızca polling'e mahkum kalırdı. `alarm:updated`
    // (PATCH) ve `alarm:escalated` (sweep) ZATEN vardı, yeni bir OPEN alarm
    // için hiçbiri tetiklenmiyordu — bu yüzden burada eklendi.
    try {
      emitTenantBroadcast(tenantId, 'alarm:raised', {
        id, category: spec.category, severity: spec.severity, title: spec.title,
        siteName: spec.siteName ?? null, status: 'OPEN'
      });
    } catch (err) {
      logger.warn({ err }, '⚠️ [AI-507] alarm:raised Socket.io yayını başarısız.');
    }
    return { alarmId: id, isNew: true, reopened: false, suppressed: false, status: 'OPEN' };
  }

  const a = found.rows[0];
  await client.query(
    `INSERT INTO alarm_events (id, tenant_id, alarm_id, detail) VALUES ($1,$2,$3,$4)`,
    [generateId('almev'), tenantId, a.id, JSON.stringify(spec.detail ?? {})]
  );

  const snoozedActive = a.snoozed_until && new Date(a.snoozed_until).getTime() > Date.now();
  const newSeverity: AlarmSeverity =
    SEVERITY_RANK[spec.severity] > SEVERITY_RANK[a.severity as AlarmSeverity] ? spec.severity : (a.severity as AlarmSeverity);

  let newStatus: AlarmStatus = a.status;
  let reopened = false;
  if (!snoozedActive && ALARM_TERMINAL.includes(a.status)) {
    newStatus = 'OPEN'; // kapatılmış bir alarm tekrar tetiklendi → yeniden aç
    reopened = true;
  }

  await client.query(
    `UPDATE alarms SET
        event_count = event_count + 1,
        last_seen_at = CURRENT_TIMESTAMP,
        severity = $2,
        status = $3,
        title = $4,
        resolved_at = CASE WHEN $5 THEN NULL ELSE resolved_at END,
        resolved_by = CASE WHEN $5 THEN NULL ELSE resolved_by END,
        resolution_note = CASE WHEN $5 THEN NULL ELSE resolution_note END,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1`,
    [a.id, newSeverity, newStatus, spec.title, reopened]
  );
  // FE-815: kapatılmış bir alarm YENİDEN açıldığında da (örn. çözüldü
  // sayıldıktan sonra kök neden tekrar tetiklendi) ilk açılışla AYNI
  // "yeni/aktif" niteliğini taşır — susturulmuşsa (suppressed) YAYINLANMAZ.
  if (reopened && !snoozedActive) {
    try {
      emitTenantBroadcast(tenantId, 'alarm:raised', {
        id: a.id, category: spec.category, severity: newSeverity, title: spec.title,
        siteName: spec.siteName ?? null, status: newStatus
      });
    } catch (err) {
      logger.warn({ err }, '⚠️ [AI-507] alarm:raised Socket.io yayını başarısız.');
    }
  }
  return { alarmId: a.id, isNew: false, reopened, suppressed: !!snoozedActive, status: newStatus };
}

export async function raiseAlarmForCurrentTenant(spec: AlarmSpec): Promise<RaiseAlarmResult> {
  return withTenant((client, tenantId) => raiseAlarm(client, tenantId, spec));
}

export interface AlarmRecord {
  id: string;
  tenant_id: string;
  alarm_key: string;
  category: string;
  severity: string;
  title: string;
  site_name: string | null;
  subject_type: string | null;
  subject_id: string | null;
  status: string;
  assignee_id: string | null;
  event_count: number;
  first_seen_at: string;
  last_seen_at: string;
  snoozed_until: string | null;
  escalation_level: number;
  escalated_at: string | null;
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  source_ref: any;
  created_at: string;
  updated_at: string;
}

export async function getAlarms(filters: {
  status?: string;
  category?: string;
  severity?: string;
  siteName?: string;
  assigneeId?: string;
  includeSnoozed?: boolean;
  includeResolved?: boolean;
}): Promise<AlarmRecord[]> {
  return withTenant(async (client) => {
    const where: string[] = [];
    const params: any[] = [];
    if (filters.status) {
      params.push(filters.status); where.push(`status = $${params.length}`);
    } else if (!filters.includeResolved) {
      where.push(`status NOT IN ('RESOLVED', 'FALSE_POSITIVE')`);
    }
    if (!filters.includeSnoozed) where.push(`(snoozed_until IS NULL OR snoozed_until <= NOW())`);
    if (filters.category) { params.push(filters.category); where.push(`category = $${params.length}`); }
    if (filters.severity) { params.push(filters.severity); where.push(`severity = $${params.length}`); }
    if (filters.siteName) { params.push(filters.siteName); where.push(`site_name = $${params.length}`); }
    if (filters.assigneeId) { params.push(filters.assigneeId); where.push(`assignee_id = $${params.length}`); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const res = await client.query(
      `SELECT * FROM alarms ${clause}
        ORDER BY (severity = 'CRITICAL') DESC, escalation_level DESC, last_seen_at DESC`,
      params
    );
    return res.rows;
  });
}

export async function getAlarm(id: string): Promise<AlarmRecord & { events: any[] }> {
  return withTenant(async (client) => {
    const res = await client.query('SELECT * FROM alarms WHERE id = $1', [id]);
    if (res.rows.length === 0) throw new NotFoundError('Alarm bulunamadı.');
    const events = await client.query(
      'SELECT id, detail, occurred_at FROM alarm_events WHERE alarm_id = $1 ORDER BY occurred_at DESC LIMIT 100',
      [id]
    );
    return { ...res.rows[0], events: events.rows };
  });
}

export async function updateAlarm(
  id: string,
  byUserId: string,
  data: { status?: AlarmStatus; assigneeId?: string | null; resolutionNote?: string }
): Promise<AlarmRecord> {
  return withTenant(async (client) => {
    const cur = await client.query('SELECT * FROM alarms WHERE id = $1 FOR UPDATE', [id]);
    if (cur.rows.length === 0) throw new NotFoundError('Alarm bulunamadı.');
    const before = cur.rows[0] as AlarmRecord;

    const sets: string[] = ['updated_at = CURRENT_TIMESTAMP'];
    const params: any[] = [id];

    if (data.assigneeId !== undefined) {
      if (data.assigneeId) {
        const u = await client.query('SELECT 1 FROM users WHERE id = $1', [data.assigneeId]);
        if (u.rows.length === 0) throw new BadRequestError('Atanacak kullanıcı bulunamadı.', { error: 'ASSIGNEE_NOT_FOUND' });
      }
      params.push(data.assigneeId);
      sets.push(`assignee_id = $${params.length}`);
    }

    if (data.status) {
      const terminal = ALARM_TERMINAL.includes(data.status);
      if (terminal && !(data.resolutionNote && data.resolutionNote.trim().length >= 3)) {
        throw new BadRequestError('RESOLVED / FALSE_POSITIVE için resolutionNote (en az 3 karakter) zorunludur.', { error: 'RESOLUTION_NOTE_REQUIRED' });
      }
      params.push(data.status);
      sets.push(`status = $${params.length}`);
      if (terminal) {
        params.push(byUserId); sets.push(`resolved_by = $${params.length}`);
        sets.push(`resolved_at = CURRENT_TIMESTAMP`);
      } else {
        sets.push(`resolved_by = NULL`, `resolved_at = NULL`);
      }
    }
    if (data.resolutionNote !== undefined) {
      params.push(data.resolutionNote);
      sets.push(`resolution_note = $${params.length}`);
    }

    const res = await client.query(`UPDATE alarms SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params);
    await writeAuditLog(client, {
      action: 'ALARM_UPDATED',
      targetType: 'alarm',
      targetId: id,
      beforeValue: { status: before.status, assigneeId: before.assignee_id },
      afterValue: { status: res.rows[0].status, assigneeId: res.rows[0].assignee_id, by: byUserId, resolutionNote: data.resolutionNote }
    });
    return res.rows[0];
  });
}

export async function snoozeAlarm(id: string, byUserId: string, minutes: number): Promise<AlarmRecord> {
  return withTenant(async (client) => {
    const res = await client.query(
      `UPDATE alarms SET snoozed_until = NOW() + ($2 || ' minutes')::interval, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1 RETURNING *`,
      [id, String(minutes)]
    );
    if (res.rows.length === 0) throw new NotFoundError('Alarm bulunamadı.');
    await writeAuditLog(client, {
      action: 'ALARM_SNOOZED',
      targetType: 'alarm',
      targetId: id,
      afterValue: { minutes, until: res.rows[0].snoozed_until, by: byUserId }
    });
    return res.rows[0];
  });
}

/**
 * AI-507 AC: "FALSE_POSITIVE işaretlemeleri eşik kalibrasyonu için
 * toplanmalıdır." Bu uç, o toplamı kategori bazında sunar (eşik ayarını
 * elle/otomatik gözden geçirmek için).
 */
export async function getFalsePositiveFeedback(): Promise<{
  byCategory: Array<{ category: string; falsePositives: number; totalResolved: number; falsePositiveRate: number }>;
  recent: Array<{ id: string; category: string; title: string; resolution_note: string | null; resolved_at: string }>;
}> {
  return withTenant(async (client) => {
    const agg = await client.query(
      `SELECT category,
              COUNT(*) FILTER (WHERE status = 'FALSE_POSITIVE') AS fp,
              COUNT(*) FILTER (WHERE status IN ('RESOLVED', 'FALSE_POSITIVE')) AS closed
         FROM alarms GROUP BY category ORDER BY fp DESC`
    );
    const recent = await client.query(
      `SELECT id, category, title, resolution_note, resolved_at FROM alarms
        WHERE status = 'FALSE_POSITIVE' ORDER BY resolved_at DESC NULLS LAST LIMIT 50`
    );
    return {
      byCategory: agg.rows.map((r: any) => {
        const fp = Number(r.fp);
        const closed = Number(r.closed);
        return {
          category: r.category,
          falsePositives: fp,
          totalResolved: closed,
          falsePositiveRate: closed > 0 ? Math.round((fp / closed) * 10000) / 100 : 0
        };
      }),
      recent: recent.rows
    };
  });
}

export interface EscalatedAlarmResult {
  id: string;
  title: string;
  severity: AlarmSeverity;
  site_name: string | null;
  escalation_level: number;
  notify_role: 'SITE_MANAGER' | 'COMPANY_OWNER' | 'SUPER_ADMIN' | null;
  recipient_user_ids: string[];
  chain_exhausted: boolean;
}

/**
 * NOTIF-1606 AC: "Eskalasyon zinciri boşsa (kullanıcı silinmiş, telefon yok)
 * alarm sessizce kaybolur; zincir doğrulaması yapılmalıdır." SITE_MANAGER
 * alarmın `site_name`'ine göre eşleşir; COMPANY_OWNER/SUPER_ADMIN tenant
 * geneli aranır (bu kod tabanında her ikisi de tenant başına ayrı, PLATFORM
 * geneli DEĞİL — bkz. NOTIFICATION_CHANNEL_ADMIN_ROLES ile AYNI varsayım).
 */
async function getAlarmEscalationRecipients(
  client: any,
  tenantId: string,
  role: 'SITE_MANAGER' | 'COMPANY_OWNER' | 'SUPER_ADMIN',
  siteName: string | null
): Promise<string[]> {
  if (role === 'SITE_MANAGER') {
    if (!siteName) return [];
    const res = await client.query(`SELECT id FROM users WHERE tenant_id = $1 AND role = 'SITE_MANAGER' AND site_name = $2`, [tenantId, siteName]);
    return res.rows.map((r: any) => r.id);
  }
  const res = await client.query(`SELECT id FROM users WHERE tenant_id = $1 AND role = $2`, [tenantId, role]);
  return res.rows.map((r: any) => r.id);
}

/**
 * NOTIF-1606 — AI-507'nin var olan "sadece sayaç artır" süpürücüsünün
 * YERİNİ alır. Her kademe artık TANIMLI bir role karşılık gelir (bkz.
 * ALARM_ESCALATION_CHAINS) — bu fonksiyon o roldeki ALICI kullanıcı ID'lerini
 * DÖNDÜRÜR, bildirimi KENDİSİ GÖNDERMEZ (notifyEvent buradan çağrılırsa
 * notificationService.ts ↔ tenantDb.ts DAİRESEL import oluşur — gönderim
 * çağıranda yapılır, bkz. notificationService.ts notifyAlarmEscalationRecipients,
 * index.ts'teki süpürücü ve routes.ts'teki /alarms/run-escalation).
 *
 * AC: "Yanıt alındığında bekleyen eskalasyonlar iptal edilmelidir." BullMQ
 * delayed job YOK, dolayısıyla ayrıca iptal edilecek bir "job" da YOK —
 * WHERE koşulu (status='OPEN' AND assignee_id IS NULL) HER turda YENİDEN
 * değerlendirilir; alarm onaylanır/atanırsa bir DAHA hiç eşleşmez.
 *
 * AC: "Eskalasyon geçmişi alarm kaydında görünmelidir" — her kademe (ve
 * atlanan/alıcısız kademeler) alarm_events'e (append-only) yazılır, GET
 * /alarms/:id bunu zaten `events` alanında döndürüyor.
 *
 * Teknik Not: bir kademede alıcı YOKSA, o kademe BEKLEMEDEN bir SONRAKİ
 * kademeye düşülür (alarm "sessizce kaybolmaz"); zincirin TAMAMI alıcısız
 * kalırsa escalation_level chain.length'e sabitlenir VE bir hata logu +
 * `ESCALATION_CHAIN_EXHAUSTED` alarm_events satırı yazılır.
 */
export async function runAlarmEscalationForCurrentTenant(): Promise<EscalatedAlarmResult[]> {
  return withTenant(async (client, tenantId) => {
    const candidates = await client.query(
      `SELECT id, title, severity, site_name, escalation_level, escalated_at, first_seen_at
         FROM alarms
        WHERE status = 'OPEN'
          AND assignee_id IS NULL
          AND severity IN ('CRITICAL', 'WARNING')
          AND (snoozed_until IS NULL OR snoozed_until <= NOW())
        FOR UPDATE`
    );

    const results: EscalatedAlarmResult[] = [];
    for (const alarm of candidates.rows) {
      const chain = ALARM_ESCALATION_CHAINS[alarm.severity as 'CRITICAL' | 'WARNING'];
      if (!chain || alarm.escalation_level >= chain.length) continue;

      const dueStep = chain[alarm.escalation_level];
      const sinceMs = Date.now() - new Date(alarm.escalated_at ?? alarm.first_seen_at).getTime();
      if (sinceMs < dueStep.afterMinutes * 60_000) continue; // henüz sırası gelmedi

      let level = alarm.escalation_level;
      let recipients: string[] = [];
      let notifyRole: AlarmEscalationStep['notifyRole'] | null = null;
      const skippedRoles: string[] = [];
      while (level < chain.length) {
        const step = chain[level];
        recipients = await getAlarmEscalationRecipients(client, tenantId, step.notifyRole, alarm.site_name);
        if (recipients.length > 0) {
          notifyRole = step.notifyRole;
          break;
        }
        skippedRoles.push(step.notifyRole);
        level++;
      }
      const chainExhausted = recipients.length === 0;
      const newLevel = chainExhausted ? chain.length : level + 1;

      await client.query(`UPDATE alarms SET escalation_level = $2, escalated_at = NOW(), updated_at = NOW() WHERE id = $1`, [alarm.id, newLevel]);
      await client.query(
        `INSERT INTO alarm_events (id, tenant_id, alarm_id, detail) VALUES ($1, $2, $3, $4)`,
        [
          generateId('almev'),
          tenantId,
          alarm.id,
          JSON.stringify(
            chainExhausted
              ? { type: 'ESCALATION_CHAIN_EXHAUSTED', skippedRoles }
              : { type: 'ESCALATION', level: newLevel, notifyRole, skippedRoles, recipientUserIds: recipients }
          )
        ]
      );
      if (chainExhausted) {
        logger.error({ tenantId, alarmId: alarm.id, skippedRoles }, `🚨 [NOTIF-1606] Eskalasyon zinciri tükendi, HİÇBİR kademede alıcı bulunamadı: ${alarm.title}`);
      }

      results.push({
        id: alarm.id,
        title: alarm.title,
        severity: alarm.severity,
        site_name: alarm.site_name,
        escalation_level: newLevel,
        notify_role: notifyRole,
        recipient_user_ids: recipients,
        chain_exhausted: chainExhausted
      });
    }
    return results;
  });
}
