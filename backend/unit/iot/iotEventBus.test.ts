import { describe, expect, it, vi } from 'vitest';
import { ioTEventBus } from '../../src/iot/iotEventBus';

describe('ioTEventBus', () => {
  it('telemetryData olayını abonelere senkron iletir ve dinleyici kaldırılabilir', () => {
    const handler = vi.fn();
    ioTEventBus.on('telemetryData', handler);
    try {
      const payload = { tenantId: 'comp-1', deviceId: 'ESP32-PUMP-01', flowRateLpm: 12.5 };
      ioTEventBus.emit('telemetryData', payload);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(payload);
    } finally {
      ioTEventBus.off('telemetryData', handler);
    }

    ioTEventBus.emit('telemetryData', { tenantId: 'comp-1' });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
