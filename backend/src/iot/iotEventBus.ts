import { EventEmitter } from 'events';

/**
 * Bağımsız IoT olay veri yolu (EventEmitter).
 *
 * `mqttClient.ts` içinde tanımlandığında `mqttClient ↔ commandQueueService /
 * unauthorizedFlowDetector / theftDetectionService / socketServer` arasında
 * döngüsel bağımlılık oluşuyordu. Sıfır iç bağımlılıklı bu modül hem MQTT/LoRaWAN
 * yayıncılarını hem de dinleyici motorları/Socket.io'yu tek yönlü ayırır.
 */
export const ioTEventBus = new EventEmitter();
