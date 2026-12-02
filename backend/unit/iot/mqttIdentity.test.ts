import { describe, expect, it } from 'vitest';
import { deriveBrokerAuthToken, deriveMqttPassword, mqttAclFor, safeEqual } from '../../src/iot/mqttIdentity';

describe('cihaz MQTT kimliği', () => {
  it('parola vektörü (firmware host testiyle aynı)', () => {
    expect(deriveMqttPassword('ornek_test_gizli_anahtar_12345', 'ESP32-PUMP-01')).toBe('8a82acb42dc1f14670b7319fafe5cecc394c793b610940b6894bfeb23be0de8d');
  });

  it('cihaza ve secret\'a bağlıdır; secret\'ın kendisi değildir', () => {
    const p = deriveMqttPassword('s1', 'D1');
    expect(p).toMatch(/^[0-9a-f]{64}$/);
    expect(deriveMqttPassword('s1', 'D2')).not.toBe(p);
    expect(deriveMqttPassword('s2', 'D1')).not.toBe(p);
  });

  it('broker belirteci entrypoint.sh ile aynı', () => {
    // printf 'yt-mqtt-auth-1:%s' gizli_t | sha256sum
    expect(deriveBrokerAuthToken('gizli_t')).toBe('4c1b0f2a8af066f5e273d163fee5f9971e3181558615c9de17522085af83ddf2');
  });

  it('karşılaştırma uzunluktan bağımsız', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
    expect(safeEqual('', 'a')).toBe(false);
  });

  it('yalnızca kendi konuları; geri kalan her şey açıkça ret', () => {
    const acl = mqttAclFor('comp-a', 'PUMP_01')!;
    expect(acl.filter((r) => r.permission === 'allow').map((r) => `${r.action} ${r.topic}`)).toEqual([
      'publish telemetry/v1/comp-a/+/+/PUMP_01/data',
      'publish telemetry/v1/comp-a/+/+/PUMP_01/status',
      'publish command/v1/PUMP_01/ack',
      'subscribe command/v1/PUMP_01'
    ]);
    expect(acl.filter((r) => r.action === 'publish').every((r) => r.retain === 'false')).toBe(true);
    expect(acl.at(-1)).toEqual({ permission: 'deny', action: 'all', topic: '#' });
  });

  it.each(['a/b', '+', '#', 'a+', '${username}', 'a b', '', 'ş', 'x'.repeat(65)])('konuya konamayacak kimlik "%s" yetki almaz', (bad) => {
    expect(mqttAclFor('comp-a', bad)).toBeNull();
    expect(mqttAclFor(bad, 'PUMP_01')).toBeNull();
  });
});
