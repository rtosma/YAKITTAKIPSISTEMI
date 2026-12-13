import { Router } from 'express';
import healthRoutes from './platform/healthRoutes';
import companyRoutes from './platform/companyRoutes';
import tenantLifecycleRoutes from './platform/tenantLifecycleRoutes';
import platformAdminRoutes from './platform/platformAdminRoutes';
import archiveRoutes from './platform/archiveRoutes';
import retentionRoutes from './platform/retentionRoutes';
import privacyRoutes from './platform/privacyRoutes';
import authRoutes from './auth/authRoutes';
import twoFactorRoutes from './auth/twoFactorRoutes';
import sessionRoutes from './auth/sessionRoutes';
import hardwareDeviceRoutes from './devices/hardwareDeviceRoutes';
import calibrationRoutes from './devices/calibrationRoutes';
import failOpenPolicyRoutes from './devices/failOpenPolicyRoutes';
import deviceHealthRoutes from './devices/deviceHealthRoutes';
import firmwareRoutes from './devices/firmwareRoutes';
import rfidCardRoutes from './devices/rfidCardRoutes';
import deviceClaimRoutes from './devices/deviceClaimRoutes';
import telemetryRoutes from './devices/telemetryRoutes';
import deviceFaultRoutes from './devices/deviceFaultRoutes';
import mqttAuthRoutes from './devices/mqttAuthRoutes';
import dispenseSessionRoutes from './devices/dispenseSessionRoutes';
import fuelCostRoutes from './fuel/fuelCostRoutes';
import tankRoutes from './fuel/tankRoutes';
import supplierRoutes from './fuel/supplierRoutes';
import fuelIntakeRoutes from './fuel/fuelIntakeRoutes';
import stockReconciliationRoutes from './fuel/stockReconciliationRoutes';
import fireRecordRoutes from './fuel/fireRecordRoutes';
import manualDispenseRoutes from './fuel/manualDispenseRoutes';
import transactionRoutes from './fuel/transactionRoutes';
import fuelBudgetRoutes from './fuel/fuelBudgetRoutes';
import crossSiteRoutes from './fuel/crossSiteRoutes';
import quotaRoutes from './fuel/quotaRoutes';
import meterReadingRoutes from './fleet/meterReadingRoutes';
import fuelConsumptionRoutes from './fleet/fuelConsumptionRoutes';
import vehicleFuelLimitRoutes from './fleet/vehicleFuelLimitRoutes';
import maintenanceRoutes from './fleet/maintenanceRoutes';
import vehicleDocumentRoutes from './fleet/vehicleDocumentRoutes';
import vehicleComplianceRoutes from './fleet/vehicleComplianceRoutes';
import driverScoreRoutes from './fleet/driverScoreRoutes';
import driverPerformanceRoutes from './fleet/driverPerformanceRoutes';
import vehicleRoutes from './fleet/vehicleRoutes';
import driverRoutes from './fleet/driverRoutes';
import despatchTransmissionRoutes from './despatch/despatchTransmissionRoutes';
import despatchDispositionRoutes from './despatch/despatchDispositionRoutes';
import despatchDocumentRoutes from './despatch/despatchDocumentRoutes';
import recipientRoutes from './despatch/recipientRoutes';
import personnelRoutes from './operations/personnelRoutes';
import inventoryRoutes from './operations/inventoryRoutes';
import labRoutes from './operations/labRoutes';
import siteEmergencyRoutes from './operations/siteEmergencyRoutes';
import siteRoutes from './operations/siteRoutes';
import anomalyRoutes from './monitoring/anomalyRoutes';
import notificationRoutes from './monitoring/notificationRoutes';
import alarmRoutes from './monitoring/alarmRoutes';
import reportRoutes from './reports/reportRoutes';
import managementReportRoutes from './reports/managementReportRoutes';
import reportScheduleRoutes from './reports/reportScheduleRoutes';

/**
 * /api/v1 altındaki TÜM uçların bağlandığı yer. Uçların kendisi alan klasörlerindedir
 * (auth, platform, devices, fleet, fuel, despatch, operations, monitoring, reports);
 * bu dosyada yalnızca bağlama yapılır — yeni uç ilgili alan dosyasına eklenir.
 *
 * Modüller arası sıra önemsizdir: farklı modüllerde aynı istekle eşleşebilecek iki yol
 * YOKTUR (sıraya duyarlı çiftler, ör. /alarms/false-positive-feedback ile /alarms/:id,
 * aynı dosyada ve doğru sırada durur).
 */
const router = Router();

// platform
router.use(healthRoutes);
router.use(companyRoutes);
router.use(tenantLifecycleRoutes);
router.use(platformAdminRoutes);
router.use(archiveRoutes);
router.use(retentionRoutes);
router.use(privacyRoutes);

// auth
router.use(authRoutes);
router.use(twoFactorRoutes);
router.use(sessionRoutes);

// devices
router.use(hardwareDeviceRoutes);
router.use(calibrationRoutes);
router.use(failOpenPolicyRoutes);
router.use(deviceHealthRoutes);
router.use(firmwareRoutes);
router.use(rfidCardRoutes);
router.use(deviceClaimRoutes);
router.use(telemetryRoutes);
router.use(deviceFaultRoutes);
router.use(mqttAuthRoutes);
router.use(dispenseSessionRoutes);

// fuel
router.use(fuelCostRoutes);
router.use(tankRoutes);
router.use(supplierRoutes);
router.use(fuelIntakeRoutes);
router.use(stockReconciliationRoutes);
router.use(fireRecordRoutes);
router.use(manualDispenseRoutes);
router.use(transactionRoutes);
router.use(fuelBudgetRoutes);
router.use(crossSiteRoutes);
router.use(quotaRoutes);

// fleet
router.use(meterReadingRoutes);
router.use(fuelConsumptionRoutes);
router.use(vehicleFuelLimitRoutes);
router.use(maintenanceRoutes);
router.use(vehicleDocumentRoutes);
router.use(vehicleComplianceRoutes);
router.use(driverScoreRoutes);
router.use(driverPerformanceRoutes);
router.use(vehicleRoutes);
router.use(driverRoutes);

// despatch
router.use(despatchTransmissionRoutes);
router.use(despatchDispositionRoutes);
router.use(despatchDocumentRoutes);
router.use(recipientRoutes);

// operations
router.use(personnelRoutes);
router.use(inventoryRoutes);
router.use(labRoutes);
router.use(siteEmergencyRoutes);
router.use(siteRoutes);

// monitoring
router.use(anomalyRoutes);
router.use(notificationRoutes);
router.use(alarmRoutes);

// reports
router.use(reportRoutes);
router.use(managementReportRoutes);
router.use(reportScheduleRoutes);

export default router;
