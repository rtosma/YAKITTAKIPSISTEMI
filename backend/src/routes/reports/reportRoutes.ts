import { Router, Response, NextFunction } from 'express';
import { getExecutiveDashboard } from '../../services/executiveDashboardService';
import { executiveDashboardQuerySchema } from '../../schemas/dashboardSchema';
import {
  listReportsForRole,
  getReportDefinition,
  assertPiiFilterAccess,
  ReportQueryParams,
  auditReportExport,
  runReport,
  assertReportQueryValid,
  streamReportToCsv,
  streamReportToXlsx,
  streamReportToPdf
} from '../../reports';
import { reportIdParamsSchema, reportRunQuerySchema, reportExportQuerySchema } from '../../schemas/reportSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { NotFoundError, ForbiddenError } from '../../utils/errors';
import { authenticateJWT, AuthenticatedRequest, authorizeRoles } from '../../middleware/authMiddleware';
import { siteScopeFor } from '../shared/accessRules';

const router = Router();

// ── REP-703: Ortak rapor çatısı ──────────────────────────────────────────
// Katalog + jenerik çalıştırma/export uçları. Her yeni rapor
// `reports/definitions/`e bir tanım eklenerek üretilir — buradaki üç rota
// TÜM raporlar için ortak ve DEĞİŞMEZ; bkz. reports/reportEngine.ts.

/**
 * @swagger
 * /reports:
 *   get:
 *     summary: Rapor Kataloğu (REP-703)
 *     description: Oturum açan kullanıcının ROLÜNE göre görebileceği raporların listesi.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Kullanıcının erişebileceği rapor tanımları.
 */
router.get('/reports', authenticateJWT, (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: listReportsForRole(req.user!.role) });
});

/**
 * @swagger
 * /reports/{reportId}:
 *   get:
 *     summary: Bir Raporu Filtre + Sayfalamayla Çalıştır (REP-703)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: reportId
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer }
 *       - in: query
 *         name: sortBy
 *         description: Raporun kolonlarından biri (geçersizse/eksikse raporun varsayılan sıralamasına düşer).
 *         schema: { type: string }
 *       - in: query
 *         name: sortDir
 *         schema: { type: string, enum: [asc, desc] }
 *     responses:
 *       200:
 *         description: Sayfalanmış rapor sonucu + toplamlar.
 *       403:
 *         description: Kullanıcının rolü bu raporu görüntüleyemez.
 *       404:
 *         description: Bilinmeyen rapor id'si.
 */
router.get(
  '/reports/:reportId',
  authenticateJWT,
  validateRequest({ params: reportIdParamsSchema, query: reportRunQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const def = getReportDefinition(req.params.reportId);
      if (!def) throw new NotFoundError('Rapor bulunamadı.', { error: 'REPORT_NOT_FOUND' });
      if (!def.allowedRoles.includes(req.user!.role)) {
        throw new ForbiddenError('Bu raporu görüntüleme yetkiniz yok.', { error: 'REPORT_FORBIDDEN' });
      }

      const viewer = { role: req.user!.role };
      // REP-722: erişimin kendisi hassas raporlarda görüntüleme de audit'lenir (veri çıkmadan önce).
      if (def.auditAccess) {
        assertPiiFilterAccess(def, req.query as ReportQueryParams, viewer);
        await auditReportExport(def, viewer, 'view', req.query as ReportQueryParams);
      }
      const result = await runReport(def, req.query as ReportQueryParams, siteScopeFor(req.user!), viewer);
      res.json({
        success: true,
        data: result.data,
        pagination: { page: result.page, pageSize: result.pageSize, totalCount: result.totalCount, totalPages: result.totalPages },
        aggregates: result.aggregates,
        sort: result.sort
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /reports/{reportId}/export:
 *   get:
 *     summary: 'Bir Raporu CSV/PDF/XLSX Olarak Dışa Aktar (REP-703, XLSX: REP-724)'
 *     description: >
 *       Sayfalama YOKTUR — filtreye uyan TÜM kayıtlar akışla indirilir.
 *       PDF, kuyruksuz bir süreçte CPU'yu bloklamamak için satır sayısı
 *       sınırlıdır (varsayılan 2000); üzerindeki raporlar 400 ile reddedilir
 *       ve CSV'ye yönlendirilir.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: reportId
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: format
 *         required: true
 *         schema: { type: string, enum: [csv, pdf, xlsx] }
 *     responses:
 *       200:
 *         description: CSV, PDF ya da XLSX dosyası stream olarak döner.
 *       400:
 *         description: PDF için satır sayısı sınırı aşıldı.
 *       403:
 *         description: Kullanıcının rolü bu raporu görüntüleyemez.
 *       404:
 *         description: Bilinmeyen rapor id'si.
 */
router.get(
  '/reports/:reportId/export',
  authenticateJWT,
  validateRequest({ params: reportIdParamsSchema, query: reportExportQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const def = getReportDefinition(req.params.reportId);
      if (!def) throw new NotFoundError('Rapor bulunamadı.', { error: 'REPORT_NOT_FOUND' });
      if (!def.allowedRoles.includes(req.user!.role)) {
        throw new ForbiddenError('Bu raporu görüntüleme yetkiniz yok.', { error: 'REPORT_FORBIDDEN' });
      }

      const { format, ...query } = req.query as unknown as ReportQueryParams & { format: 'csv' | 'pdf' | 'xlsx' };
      const viewer = { role: req.user!.role };
      // REP-720: denetimli raporlarda kayıt akıştan ÖNCE yazılır; yazılamazsa veri gönderilmez.
      assertPiiFilterAccess(def, query, viewer); // reddedilecek istek 'indirme' olarak audit'e girmesin
      assertReportQueryValid(def, query); // akış başlamadan (başlıklar gönderilmeden) → istemci 400 alır, kopmuş bağlantı değil
      if (def.auditExport) await auditReportExport(def, viewer, format, query);
      if (format === 'csv') {
        await streamReportToCsv(res, def, query, siteScopeFor(req.user!), viewer);
      } else if (format === 'xlsx') {
        await streamReportToXlsx(res, def, query, siteScopeFor(req.user!), viewer);
      } else {
        await streamReportToPdf(res, def, query, siteScopeFor(req.user!), viewer);
      }
    } catch (error: any) {
      // /transactions/export ile AYNI gerekçe: stream başladıktan sonra
      // (başlıklar gönderildikten sonra) bir hata olursa Express'in
      // varsayılan hata middleware'i devreye giremez.
      if (res.headersSent) {
        res.destroy();
        return;
      }
      next(error);
    }
  }
);

/**
 * @swagger
 * /dashboard/executive:
 *   get:
 *     summary: Yönetici Özet Dashboard'u — KPI, trend, ilk 10, tank özeti (REP-723)
 *     description: >
 *       KPI kartları (bugün/ay tüketimi, aylık maliyet, açık alarm, kritik stok, çevrimdışı cihaz), günlük tüketim/maliyet/stok
 *       trendi, ilk 10 araç ve şantiye, tank doluluk özeti. Her KPI `drilldown` ile ilgili detay raporuna bağlanır. Değerler
 *       rep-723/rep-723-tank REP-703 raporlarından üretilir (CSV/PDF export'uyla aynı veri). SITE_MANAGER yalnızca kendi şantiyesini görür.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: days
 *         description: Trend/ilk-10 penceresi (1-90, varsayılan 30).
 *         schema: { type: integer }
 */
router.get(
  '/dashboard/executive',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  validateRequest({ query: executiveDashboardQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { days } = req.query as unknown as { days: number };
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getExecutiveDashboard(siteScopeFor(req.user!), { role: req.user!.role }, days) });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
