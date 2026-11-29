import { Router, Response, NextFunction } from 'express';
import { createTransaction, getTenantTanks, getTenantTransactionsPaginated } from '../../db/tenantDb';
import { recordDispenseCompleted } from '../../observability/metrics';
import { streamTransactionsToExcel } from '../../services/transactionExportService';
import { validateRequest } from '../../middleware/validateMiddleware';
import {
  dispenseRequestSchema,
  transactionQuerySchema,
  transactionExportQuerySchema
} from '../../schemas/transactionSchema';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';
import { logger } from '../../utils/logger';
import { siteScopeFor } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /dispense:
 *   post:
 *     summary: İkmal Kaydı Oluştur
 *     description: >
 *       Bir yakıt ikmalini kalıcı olarak kaydeder ve ilgili tankın seviyesini
 *       atomik olarak düşürür. Önceden bu endpoint DB'ye hiçbir şey yazmayan
 *       bir stub'dı (yalnızca success:true dönerdi).
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: İkmal kaydedildi.
 */
router.post(
  '/dispense',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER', 'PUMP_OPERATOR'),
  validateRequest({ body: dispenseRequestSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const b = req.body;
      const newTransaction = await createTransaction({
        site_name: b.siteName,
        vehicle_plate: b.vehiclePlate,
        driver_name: b.driverName ?? null,
        tank_name: b.tankName ?? null,
        amount_liters: b.amountLiters,
        flow_rate_lpm: b.flowRateLpm ?? null,
        pump_status: b.pumpStatus || 'TAMAMLANTI',
        type: b.type || 'Manuel',
        rfid_auth: b.rfidAuth ?? true
      });

      recordDispenseCompleted('api'); // OPS-1107
      // FE-801: ikmal tamamlanır tamamlanmaz aynı kiracının diğer açık
      // panellerine (örn. Tank Durumu ekranı, başka bir kullanıcının
      // tarayıcısında) sayfa yenilenmeden anında yansısın diye canlı yayın.
      const tenantId = req.user?.tenantId;
      if (tenantId) {
        try {
          const freshTanks = await getTenantTanks();
          broadcastToTenant(tenantId, 'dispense:completed', { transaction: newTransaction, tanks: freshTanks });
        } catch (broadcastErr) {
          // Canlı yayın başarısız olsa bile ikmal kaydı zaten kalıcıdır —
          // bu bir best-effort bildirimdir, isteği başarısız kılmamalı.
          logger.warn({ err: broadcastErr }, '⚠️ [Socket.io] dispense:completed yayını başarısız oldu.');
        }
      }

      res.json({
        success: true,
        message: 'İkmal başarıyla kaydedildi.',
        data: newTransaction
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /transactions:
 *   get:
 *     summary: İkmal Geçmişi (FE-802 — sunucu taraflı sayfalama)
 *     description: RLS kurallarına göre oturum açmış firmanın ikmal geçmişini sayfalı ve filtreli olarak getirir.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, default: 10, maximum: 100 }
 *       - in: query
 *         name: startDate
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: endDate
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: siteName
 *         schema: { type: string }
 *       - in: query
 *         name: driverName
 *         schema: { type: string }
 *       - in: query
 *         name: pumpStatus
 *         schema: { type: string, enum: [TAMAMLANTI, DURDURULDU, ANOMALİ] }
 *       - in: query
 *         name: type
 *         schema: { type: string, enum: [Otomatik, Manuel, Çapraz Şantiye] }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: İkmal geçmişi sayfası başarıyla getirildi.
 */
router.get(
  '/transactions',
  authenticateJWT,
  validateRequest({ query: transactionQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as {
        page: number;
        pageSize: number;
        startDate?: string;
        endDate?: string;
        siteName?: string;
        vehiclePlate?: string;
        driverName?: string;
        tankName?: string;
        pumpStatus?: string;
        type?: string;
        search?: string;
        sortBy?: string;
        sortDir?: 'asc' | 'desc';
      };

      const result = await getTenantTransactionsPaginated(q, siteScopeFor(req.user!));

      res.json({
        success: true,
        data: result.data,
        pagination: {
          page: result.page,
          pageSize: result.pageSize,
          totalCount: result.totalCount,
          totalPages: result.totalPages,
          totalLiters: result.totalLiters
        }
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /transactions/export:
 *   get:
 *     summary: İkmal Geçmişi Excel Dışa Aktarımı (REP-701)
 *     description: >
 *       RLS kurallarına göre oturum açmış firmanın (ve varsa şantiye
 *       kısıtlamasının) ikmal geçmişini, aynı filtrelerle, bellek dostu
 *       stream ile .xlsx olarak indirir. Sayfalama yoktur — filtreye uyan
 *       TÜM kayıtlar tek dosyada, sonunda dinamik bir GENEL TOPLAM
 *       satırıyla birlikte döner.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: endDate
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: siteName
 *         schema: { type: string }
 *       - in: query
 *         name: vehiclePlate
 *         schema: { type: string }
 *       - in: query
 *         name: driverName
 *         schema: { type: string }
 *       - in: query
 *         name: tankName
 *         schema: { type: string }
 *       - in: query
 *         name: pumpStatus
 *         schema: { type: string, enum: [TAMAMLANTI, DURDURULDU, ANOMALİ] }
 *       - in: query
 *         name: type
 *         schema: { type: string, enum: [Otomatik, Manuel, Çapraz Şantiye, Çevrimdışı Senkron] }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: .xlsx dosyası stream olarak döner.
 */
router.get(
  '/transactions/export',
  authenticateJWT,
  validateRequest({ query: transactionExportQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as {
        startDate?: string;
        endDate?: string;
        siteName?: string;
        vehiclePlate?: string;
        driverName?: string;
        tankName?: string;
        pumpStatus?: string;
        type?: string;
        search?: string;
      };

      await streamTransactionsToExcel(res, q, siteScopeFor(req.user!));
    } catch (error: any) {
      // Header'lar zaten gönderilmişse (stream başlamışsa) Express'in
      // varsayılan hata middleware'i devreye giremez — bağlantıyı olduğu
      // gibi keserek yarım/bozuk bir .xlsx indirmeyi önlüyoruz.
      if (res.headersSent) {
        res.destroy();
        return;
      }
      next(error);
    }
  }
);

export default router;
