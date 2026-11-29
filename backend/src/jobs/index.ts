import { startDeviceJobs } from './deviceJobs';
import { startFuelJobs } from './fuelJobs';
import { startFleetJobs } from './fleetJobs';
import { startMonitoringJobs } from './monitoringJobs';
import { startDespatchJobs } from './despatchJobs';
import { startPlatformJobs } from './platformJobs';
import { startReportJobs } from './reportJobs';
import type { StopJob } from './scheduler';

/** Tüm arka plan işlerini kurar; dönen işlev (graceful shutdown) hepsini durdurur. */
export function startBackgroundJobs(): StopJob {
  const stops = [
    ...startDeviceJobs(),
    ...startFuelJobs(),
    ...startFleetJobs(),
    ...startMonitoringJobs(),
    ...startDespatchJobs(),
    ...startPlatformJobs(),
    ...startReportJobs()
  ];
  return () => stops.forEach((stop) => stop());
}
