/**
 * IOT-306 / FW-1311 — kademeli firmware dağıtımının bir sonraki adımı (saf karar; DB/MQTT yok).
 *
 * Bir aşama, o aşamadaki cihazların KURULUM SONUCU (cihazın kendi bildirimi) belli olmadan bitmez;
 * komutun ACK'i yalnızca "kabul edildi"dir. Başarısızlık oranı eşiği aşılır aşılmaz — kalan cihazlar
 * beklenmeden — durulur.
 */
export const STAGE_PCTS = [10, 50, 100] as const;

export type RolloutDeviceStatus = 'GÖNDERILDI' | 'KURULUYOR' | 'BAŞARILI' | 'BAŞARISIZ' | 'GERİ_ALINDI';

export interface RolloutPlanInput {
  targetCount: number;
  thresholdPct: number;
  /** Bu dağıtımda komut gönderilmiş cihazlar. */
  devices: ReadonlyArray<{ stagePct: number; status: RolloutDeviceStatus }>;
  /** Henüz gönderilmemiş uygun cihazlar (sıralı). */
  eligible: readonly string[];
  /** Şu an ikmal yapanlar. */
  busy: ReadonlySet<string>;
}

export type RolloutStep =
  | { kind: 'WAIT'; pending: number }
  | { kind: 'HALT'; stagePct: number; failureRatePct: number }
  | { kind: 'DISPATCH'; stagePct: number; deviceIds: string[]; skippedBusyDeviceIds: string[] }
  /** Sıradaki cihazların hepsi ikmal yapıyor: aşama atlanmaz, boşalmaları beklenir. */
  | { kind: 'DEFER'; stagePct: number; skippedBusyDeviceIds: string[] }
  | { kind: 'COMPLETE' };

const isFailed = (s: RolloutDeviceStatus) => s === 'BAŞARISIZ' || s === 'GERİ_ALINDI';
const isPending = (s: RolloutDeviceStatus) => s === 'GÖNDERILDI' || s === 'KURULUYOR';

export function nextRolloutStep(input: RolloutPlanInput): RolloutStep {
  const { devices, eligible, busy } = input;

  for (const stagePct of STAGE_PCTS) {
    const inStage = devices.filter((d) => d.stagePct === stagePct);
    const failed = inStage.filter((d) => isFailed(d.status)).length;
    const failureRatePct = inStage.length ? (failed / inStage.length) * 100 : 0;
    if (failureRatePct > input.thresholdPct) return { kind: 'HALT', stagePct, failureRatePct };
  }

  const pending = devices.filter((d) => isPending(d.status)).length;
  if (pending > 0) return { kind: 'WAIT', pending };

  if (eligible.length === 0) return { kind: 'COMPLETE' };

  for (const stagePct of STAGE_PCTS) {
    // %100: hedef sayısı sonradan değişmiş olabilir (yeni cihaz) — uygun olanların hepsi.
    const cumulative = stagePct === 100 ? Infinity : Math.max(1, Math.ceil((input.targetCount * stagePct) / 100));
    const slots = cumulative - devices.length;
    if (slots <= 0) continue;
    const deviceIds = eligible.filter((id) => !busy.has(id)).slice(0, slots);
    const skippedBusyDeviceIds = eligible.filter((id) => busy.has(id)).slice(0, slots);
    if (deviceIds.length === 0) return { kind: 'DEFER', stagePct, skippedBusyDeviceIds };
    return { kind: 'DISPATCH', stagePct, deviceIds, skippedBusyDeviceIds };
  }
  /* c8 ignore next */
  return { kind: 'COMPLETE' };
}
