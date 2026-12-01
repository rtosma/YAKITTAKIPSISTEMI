import { z } from 'zod';

/** IOT-306 — firmware artefakt kataloğu (SUPER_ADMIN) + kademeli rollout (tenant). */
export const createFirmwareArtifactSchema = z.object({
  version: z.string().min(1, 'version zorunludur.').max(32),
  hardwareRevision: z.string().min(1, 'hardwareRevision zorunludur.').max(64),
  channel: z.enum(['stable', 'beta']).default('stable'),
  artifactUrl: z.string().url('artifactUrl geçerli bir URL olmalıdır.').max(512),
  sha256: z.string().regex(/^[0-9a-f]{64}$/i, 'sha256 64 hex karakter olmalıdır.'),
  signature: z.string().min(1, 'signature zorunludur.').max(4096)
});

export const listFirmwareArtifactQuerySchema = z.object({
  hardwareRevision: z.string().min(1).max(64).optional(),
  channel: z.enum(['stable', 'beta']).optional()
});

export const startFirmwareRolloutSchema = z.object({
  firmwareArtifactId: z.string().min(1, 'firmwareArtifactId zorunludur.').max(64),
  siteName: z.string().min(1).max(128).optional()
});

export const listFirmwareRolloutQuerySchema = z.object({
  status: z.enum(['DEVAM_EDIYOR', 'DURDURULDU', 'TAMAMLANDI']).optional()
});

export const haltFirmwareRolloutSchema = z.object({
  reason: z.string().min(5, 'reason en az 5 karakter olmalıdır.').max(1000)
});

/** FW-1311 — POST /telemetry/firmware-status gövdesi (HMAC korumalı cihaz ucu). */
export const firmwareStatusReportSchema = z.object({
  commandId: z.string({ message: 'commandId zorunludur.' }).min(1).max(64),
  artifactId: z.string().min(1).max(64).optional(),
  version: z.string().min(1).max(32).optional(),
  status: z.enum(['INSTALLED', 'FAILED', 'ROLLED_BACK'], { message: 'status INSTALLED, FAILED veya ROLLED_BACK olmalıdır.' }),
  reason: z.string().max(64).optional(),
  currentVersion: z.string({ message: 'currentVersion zorunludur.' }).min(1).max(32)
});

export type FirmwareStatusReportDTO = z.infer<typeof firmwareStatusReportSchema>;

export const reportRolloutRollbackSchema = z.object({
  reason: z.string().min(5, 'reason en az 5 karakter olmalıdır.').max(1000)
});
