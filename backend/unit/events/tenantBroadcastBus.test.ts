import { afterEach, describe, expect, it, vi } from 'vitest';
import { emitTenantBroadcast, registerTenantBroadcaster } from '../../src/events/tenantBroadcastBus';

describe('tenantBroadcastBus', () => {
  afterEach(() => {
    registerTenantBroadcaster(null);
  });

  it('yayıncı kayıtlı değilken sessizce no-op olur', () => {
    expect(() => emitTenantBroadcast('comp-1', 'alarm:raised', { id: 'a1' })).not.toThrow();
  });

  it('kayıtlı yayıncıya tenantId, event ve payload iletir', () => {
    const spy = vi.fn();
    registerTenantBroadcaster(spy);

    emitTenantBroadcast('comp-1', 'rfid:unmatched', { cardUid: 'ABC' });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('comp-1', 'rfid:unmatched', { cardUid: 'ABC' });
  });

  it('null ile temizlendiğinde eski yayıncıyı artık çağırmaz', () => {
    const spy = vi.fn();
    registerTenantBroadcaster(spy);
    registerTenantBroadcaster(null);

    emitTenantBroadcast('comp-1', 'quota:exhausted', { vehiclePlate: '34ABC01' });

    expect(spy).not.toHaveBeenCalled();
  });
});
