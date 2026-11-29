/** mqttClient'ın 'telemetry' olayıyla yaydığı gövde. */
export interface TelemetryEvent {
  tenantId: string;
  siteId: string;
  deviceType: string;
  deviceId: string;
  data: Record<string, unknown>;
  timestamp: string;
}

/** İlk tanımlı, sonlu sayıyı döndürür (telemetri alan adı sürümden sürüme değişebilir). */
export function firstFiniteNumber(source: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const raw = source[key];
    const n = typeof raw === 'string' ? Number(raw) : (raw as number);
    if (typeof n === 'number' && Number.isFinite(n)) return n;
  }
  return null;
}
