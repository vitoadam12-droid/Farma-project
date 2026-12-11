import { Router, type Response } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ensureSeeded } from '../db/seed.ts';
import {
  alerts,
  animalBatches,
  animalRecords,
  animalTransfers,
  auditLogs,
  breedingRecords,
  breeds,
  companies,
  employees,
  farmUnits,
  farms,
  feedFormulations,
  feedTypes,
  feedingRecords,
  financialTransactions,
  healthRecords,
  inventoryItems,
  locations,
  productionRecords,
  purchaseOrders,
  rolePermissions,
  sensorDevices,
  sensorReadings,
  species,
  stockMovements,
  suppliers,
  tasks,
  users,
  weightHistory,
} from '../db/schema.ts';
import {
  getCompanyPermissions,
  getOrCreateUser,
  getOverviewData,
  getProductionAnalytics,
  getReportData,
  listLivestock,
  logAudit,
  lookupByQrCode,
} from '../db/queries.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  MODULES,
  ROLES,
  getDefaultPermissionsForRole,
  type ModuleKey,
  type PermissionAction,
  type UserRole,
} from '../lib/rbac.ts';

export type WsBroadcaster = (companyId: number, event: string, payload: unknown) => void;

export interface SimulatorController {
  isRunning: () => boolean;
  start: (companyId: number) => void;
  stop: () => void;
  stepOnce: (companyId: number) => Promise<void>;
}

export function createApiRouter(broadcast: WsBroadcaster, simulator: SimulatorController) {
  const router = Router();

  // Public health check
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'farma-api', timestamp: new Date().toISOString() });
  });

  // External Hardware / MQTT HTTP Ingestion Endpoint (Device-token or Auth protected)
  router.post('/iot/ingest', async (req, res) => {
    try {
      const deviceToken = req.headers['x-device-token'];
      const expectedToken = process.env['IOT_INGEST_TOKEN'];
      let authenticatedUid: string | null = null;

      if (expectedToken && typeof deviceToken === 'string') {
        if (deviceToken !== expectedToken) {
          res.status(401).json({ error: 'Invalid device ingestion token' });
          return;
        }
      } else {
        const authResult = await new Promise<boolean>((resolve) => {
          requireAuth(req as AuthRequest, res, () => resolve(true));
        }).catch(() => false);
        if (!authResult || res.headersSent) return;
        authenticatedUid = (req as AuthRequest).user?.uid ?? null;
      }

      const { deviceCode, temperatureC, humidityPct, ammoniaPpm, co2Ppm, lux, waterLevelPct, waterPh, waterDoMgL } =
        req.body ?? {};
      if (!deviceCode || typeof deviceCode !== 'string') {
        res.status(400).json({ error: 'deviceCode is required' });
        return;
      }

      const [device] = await db
        .select()
        .from(sensorDevices)
        .where(eq(sensorDevices.deviceCode, deviceCode.trim()))
        .limit(1);

      if (!device) {
        res.status(404).json({ error: 'Sensor device not registered' });
        return;
      }

      if (authenticatedUid) {
        const [authUser] = await db.select().from(users).where(eq(users.uid, authenticatedUid)).limit(1);
        if (
          authUser &&
          authUser.role !== 'SUPER_ADMIN' &&
          authUser.role !== 'COMPANY_OWNER' &&
          authUser.companyId !== device.companyId
        ) {
          res.status(403).json({ error: 'Access denied for target sensor company' });
          return;
        }
      }

      const [reading] = await db
        .insert(sensorReadings)
        .values({
          companyId: device.companyId,
          deviceId: device.id,
          temperatureC: temperatureC ?? null,
          humidityPct: humidityPct ?? null,
          ammoniaPpm: ammoniaPpm ?? null,
          co2Ppm: co2Ppm ?? null,
          lux: lux ?? null,
          waterLevelPct: waterLevelPct ?? null,
          waterPh: waterPh ?? null,
          waterDoMgL: waterDoMgL ?? null,
          dataSource: 'hardware_mqtt_api',
        })
        .returning();

      await db
        .update(sensorDevices)
        .set({ status: 'Online', dataSource: 'hardware_mqtt_api', lastSeenAt: new Date() })
        .where(eq(sensorDevices.id, device.id));

      await evaluateSensorThresholds(device, reading, 'hardware_mqtt_api', broadcast);
      broadcast(device.companyId, 'sensor:reading', { deviceId: device.id, reading });

      res.status(201).json({ reading, dataSource: 'hardware_mqtt_api' });
    } catch (error) {
      console.error('IoT ingest error:', error);
      res.status(500).json({ error: 'Failed to ingest sensor telemetry' });
    }
  });

  // Protected API middleware
  router.use(requireAuth);

  // Resolve tenant user, effective company, and effective RBAC role
  router.use(async (req: AuthRequest, res: Response, next) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? 'unknown@farma.id';
      const displayName = (req.user as { name?: string }).name;
      await ensureSeeded(uid, email, displayName);
      const dbUser = await getOrCreateUser(uid, email, displayName);

      const requestedCompanyHeader = req.headers['x-farma-company-id'];
      const requestedCompanyId = requestedCompanyHeader ? Number(requestedCompanyHeader) : null;

      let activeCompanyId = dbUser.companyId;
      if (
        requestedCompanyId &&
        Number.isFinite(requestedCompanyId) &&
        (dbUser.role === 'SUPER_ADMIN' || dbUser.role === 'COMPANY_OWNER')
      ) {
        const [comp] = await db.select().from(companies).where(eq(companies.id, requestedCompanyId)).limit(1);
        if (comp) activeCompanyId = comp.id;
      }

      if (!activeCompanyId) {
        const [first] = await db.select().from(companies).limit(1);
        activeCompanyId = first?.id ?? 1;
      }

      const roleViewHeader = req.headers['x-farma-role-view'];
      let effectiveRole = dbUser.role;
      if (
        typeof roleViewHeader === 'string' &&
        (ROLES as readonly string[]).includes(roleViewHeader) &&
        (dbUser.role === 'SUPER_ADMIN' || dbUser.role === 'COMPANY_OWNER')
      ) {
        effectiveRole = roleViewHeader;
      }

      req.dbUser = {
        id: dbUser.id,
        uid: dbUser.uid,
        email: dbUser.email,
        displayName: dbUser.displayName,
        role: dbUser.role,
        companyId: activeCompanyId,
        assignedFarmIds: Array.isArray(dbUser.assignedFarmIds) ? dbUser.assignedFarmIds : [],
      };
      req.effectiveRole = effectiveRole;
      next();
    } catch (error) {
      console.error('Tenant resolution error:', error);
      res.status(500).json({ error: 'Failed to initialize tenant context' });
    }
  });

  function requirePerm(module: ModuleKey, action: PermissionAction) {
    return async (req: AuthRequest, res: Response, next: () => void) => {
      try {
        const companyId = req.dbUser!.companyId!;
        const role = (req.effectiveRole || req.dbUser!.role) as UserRole;
        const dbPerms = await getCompanyPermissions(companyId, role);
        const found = dbPerms.find((p) => p.module === module);
        const allowed = found ? found[action] : getDefaultPermissionsForRole(role)[module][action];
        if (!allowed) {
          res.status(403).json({ error: `Access denied: ${role} lacks ${action} permission for ${module}.` });
          return;
        }
        next();
      } catch (error) {
        console.error('Permission check failed:', error);
        res.status(500).json({ error: 'Permission check failed' });
      }
    };
  }

  // 1. Session & Global Context
  router.get('/session', async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const role = (req.effectiveRole || req.dbUser!.role) as UserRole;

      const [allCompanies, activeCompanies, companyFarms, allSpecies, allBreeds, dbPerms] = await Promise.all([
        req.dbUser!.role === 'SUPER_ADMIN' || req.dbUser!.role === 'COMPANY_OWNER'
          ? db.select().from(companies).orderBy(companies.id)
          : db.select().from(companies).where(eq(companies.id, companyId)),
        db.select().from(companies).where(eq(companies.id, companyId)).limit(1),
        db.select().from(farms).where(eq(farms.companyId, companyId)).orderBy(farms.id),
        db.select().from(species).orderBy(species.id),
        db.select().from(breeds).orderBy(breeds.id),
        getCompanyPermissions(companyId, role),
      ]);

      const defaults = getDefaultPermissionsForRole(role);
      const permissions: Record<string, unknown> = {};
      for (const mod of MODULES) {
        const row = dbPerms.find((p) => p.module === mod);
        permissions[mod] = row ?? defaults[mod];
      }

      res.json({
        user: req.dbUser,
        effectiveRole: role,
        companies: allCompanies,
        activeCompany: activeCompanies[0],
        farms: companyFarms,
        species: allSpecies,
        breeds: allBreeds,
        permissions,
        simulatorRunning: simulator.isRunning(),
      });
    } catch (error) {
      console.error('Session error:', error);
      res.status(500).json({ error: 'Failed to load session' });
    }
  });

  // 2. Companies
  router.post('/companies', requirePerm('settings', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const { name, code, currency, timezone, isDemo } = req.body ?? {};
      if (!name || !code) {
        res.status(400).json({ error: 'Company name and code are required' });
        return;
      }
      const [created] = await db
        .insert(companies)
        .values({
          name: String(name).trim(),
          code: String(code).trim().toUpperCase(),
          currency: currency || 'IDR',
          timezone: timezone || 'Asia/Jakarta',
          isDemo: Boolean(isDemo),
        })
        .returning();

      const permRows = [];
      for (const role of ROLES) {
        const defaults = getDefaultPermissionsForRole(role);
        for (const mod of MODULES) {
          permRows.push({ companyId: created.id, ...defaults[mod], role });
        }
      }
      await db.insert(rolePermissions).values(permRows);

      res.status(201).json({ company: created });
    } catch (error) {
      console.error('Create company error:', error);
      res.status(500).json({ error: 'Failed to create company' });
    }
  });

  router.patch('/companies/:id', requirePerm('settings', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { currency, timezone, name } = req.body ?? {};
      const [updated] = await db
        .update(companies)
        .set({
          ...(currency ? { currency: String(currency) } : {}),
          ...(timezone ? { timezone: String(timezone) } : {}),
          ...(name ? { name: String(name) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(companies.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Company not found' });
        return;
      }
      await logAudit(id, req.dbUser!.email, 'UPDATE_COMPANY_SETTINGS', 'company', id, { currency, timezone }, req.dbUser!.id);
      res.json({ company: updated });
    } catch (error) {
      console.error('Update company error:', error);
      res.status(500).json({ error: 'Failed to update company settings' });
    }
  });

  // 3. Overview Dashboard
  router.get('/overview', requirePerm('overview', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const farmId = req.query.farmId ? Number(req.query.farmId) : undefined;
      const data = await getOverviewData(companyId, farmId);
      res.json(data);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load overview' });
    }
  });

  // 4. Farms, Units & Locations Hierarchy
  router.get('/farms/hierarchy', requirePerm('farms', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const [farmRows, unitRows, locRows, transferRows] = await Promise.all([
        db.select().from(farms).where(eq(farms.companyId, companyId)).orderBy(farms.id),
        db.select().from(farmUnits).where(eq(farmUnits.companyId, companyId)).orderBy(farmUnits.id),
        db.select().from(locations).where(eq(locations.companyId, companyId)).orderBy(locations.id),
        db.select().from(animalTransfers).where(eq(animalTransfers.companyId, companyId)).orderBy(desc(animalTransfers.createdAt)).limit(25),
      ]);
      res.json({ farms: farmRows, units: unitRows, locations: locRows, transfers: transferRows });
    } catch (error) {
      console.error('Farms hierarchy error:', error);
      res.status(500).json({ error: 'Failed to load farm hierarchy' });
    }
  });

  router.post('/farms', requirePerm('farms', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const { name, code, region, farmType, totalAreaHa, managerName } = req.body ?? {};
      if (!name || !code || !region) {
        res.status(400).json({ error: 'Farm name, code, and region are required' });
        return;
      }
      const [created] = await db
        .insert(farms)
        .values({
          companyId,
          name: String(name),
          code: String(code).toUpperCase(),
          region: String(region),
          farmType: String(farmType || 'Multi-Species'),
          totalAreaHa: Number(totalAreaHa || 0),
          managerName: String(managerName || req.dbUser!.displayName),
        })
        .returning();
      await logAudit(companyId, req.dbUser!.email, 'CREATE_FARM', 'farm', created.id, { name }, req.dbUser!.id);
      res.status(201).json({ farm: created });
    } catch (error) {
      console.error('Create farm error:', error);
      res.status(500).json({ error: 'Failed to create farm' });
    }
  });

  router.post('/farm-units', requirePerm('farms', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const { farmId, name, unitType, supervisorName, capacity } = req.body ?? {};
      if (!farmId || !name) {
        res.status(400).json({ error: 'Farm ID and unit name are required' });
        return;
      }
      const [created] = await db
        .insert(farmUnits)
        .values({
          companyId,
          farmId: Number(farmId),
          name: String(name),
          unitType: String(unitType || 'Production Sector'),
          supervisorName: String(supervisorName || 'Assigned Supervisor'),
          capacity: Number(capacity || 100),
        })
        .returning();
      res.status(201).json({ unit: created });
    } catch (error) {
      console.error('Create farm unit error:', error);
      res.status(500).json({ error: 'Failed to create farm unit' });
    }
  });

  router.post('/locations', requirePerm('farms', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const { farmId, farmUnitId, name, code, locationType, speciesFocus, capacity } = req.body ?? {};
      if (!farmId || !farmUnitId || !name || !code) {
        res.status(400).json({ error: 'Farm, unit, name, and code are required' });
        return;
      }
      const [created] = await db
        .insert(locations)
        .values({
          companyId,
          farmId: Number(farmId),
          farmUnitId: Number(farmUnitId),
          name: String(name),
          code: String(code).toUpperCase(),
          locationType: String(locationType || 'Barn'),
          speciesFocus: String(speciesFocus || 'General'),
          capacity: Number(capacity || 100),
        })
        .returning();
      res.status(201).json({ location: created });
    } catch (error) {
      console.error('Create location error:', error);
      res.status(500).json({ error: 'Failed to create location' });
    }
  });

  // 5. Livestock & Species
  router.get('/livestock', requirePerm('livestock', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const mode = req.query.mode === 'batch' ? 'batch' : 'individual';
      const farmId = req.query.farmId ? Number(req.query.farmId) : undefined;
      const speciesId = req.query.speciesId ? Number(req.query.speciesId) : undefined;
      const healthStatus = req.query.healthStatus ? String(req.query.healthStatus) : undefined;
      const search = req.query.search ? String(req.query.search) : undefined;
      const page = req.query.page ? Number(req.query.page) : 1;
      const pageSize = req.query.pageSize ? Number(req.query.pageSize) : 25;
      const result = await listLivestock(companyId, { mode, farmId, speciesId, healthStatus, search, page, pageSize });
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to list livestock' });
    }
  });

  router.get('/livestock/qr/:code', requirePerm('livestock', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const found = await lookupByQrCode(companyId, req.params.code);
      if (!found) {
        res.status(404).json({ error: 'No individual animal or batch matched this QR/Tag code.' });
        return;
      }
      res.json(found);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'QR lookup failed' });
    }
  });

  router.post('/livestock/individual', requirePerm('livestock', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const body = req.body ?? {};
      if (!body.farmId || !body.locationId || !body.speciesId || !body.tagCode || !body.name) {
        res.status(400).json({ error: 'farmId, locationId, speciesId, tagCode, and name are required' });
        return;
      }
      const tag = String(body.tagCode).trim().toUpperCase();
      const qrCode = body.qrCode ? String(body.qrCode) : `FARMA-IND-${tag}`;
      const [created] = await db
        .insert(animalRecords)
        .values({
          companyId,
          farmId: Number(body.farmId),
          locationId: Number(body.locationId),
          speciesId: Number(body.speciesId),
          breedId: body.breedId ? Number(body.breedId) : null,
          tagCode: tag,
          qrCode,
          rfidCode: body.rfidCode || null,
          name: String(body.name).trim(),
          gender: String(body.gender || 'Female'),
          dateOfBirth: String(body.dateOfBirth || new Date().toISOString().slice(0, 10)),
          origin: String(body.origin || 'Bred On-Farm'),
          acquisitionDate: String(body.acquisitionDate || new Date().toISOString().slice(0, 10)),
          initialWeightKg: Number(body.initialWeightKg || 0),
          currentWeightKg: Number(body.currentWeightKg || body.initialWeightKg || 0),
          healthStatus: String(body.healthStatus || 'Healthy'),
          reproductiveStatus: String(body.reproductiveStatus || 'Open'),
          productionStatus: String(body.productionStatus || 'Active'),
          ownershipStatus: String(body.ownershipStatus || 'Company Owned'),
          speciesAttributes: body.speciesAttributes || {},
          notes: String(body.notes || ''),
          createdBy: req.dbUser!.email,
        })
        .returning();

      await db
        .update(locations)
        .set({ currentOccupancy: sql`${locations.currentOccupancy} + 1` })
        .where(eq(locations.id, Number(body.locationId)));

      if (Number(body.currentWeightKg || body.initialWeightKg) > 0) {
        await db.insert(weightHistory).values({
          companyId,
          animalId: created.id,
          weightKg: Number(body.currentWeightKg || body.initialWeightKg),
          recordedDate: new Date().toISOString().slice(0, 10),
          recordedBy: req.dbUser!.displayName,
          notes: 'Initial registration weight',
        });
      }

      await logAudit(companyId, req.dbUser!.email, 'REGISTER_ANIMAL', 'animal_record', created.id, { tagCode: tag }, req.dbUser!.id);
      res.status(201).json({ animal: created });
    } catch (error) {
      console.error('Create individual animal error:', error);
      res.status(500).json({ error: 'Failed to register animal' });
    }
  });

  router.post('/livestock/bulk-individual', requirePerm('livestock', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const { farmId, locationId, speciesId, breedId, prefix, count: qty, gender, startWeightKg } = req.body ?? {};
      const num = Math.min(50, Math.max(1, Number(qty || 1)));
      if (!farmId || !locationId || !speciesId || !prefix) {
        res.status(400).json({ error: 'farmId, locationId, speciesId, and prefix are required' });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const rows = [];
      for (let i = 1; i <= num; i++) {
        const suffix = `${Date.now().toString().slice(-4)}-${String(i).padStart(2, '0')}`;
        const tag = `${String(prefix).toUpperCase()}-${suffix}`;
        rows.push({
          companyId,
          farmId: Number(farmId),
          locationId: Number(locationId),
          speciesId: Number(speciesId),
          breedId: breedId ? Number(breedId) : null,
          tagCode: tag,
          qrCode: `FARMA-IND-${tag}`,
          name: `${prefix} #${i}`,
          gender: String(gender || 'Female'),
          dateOfBirth: today,
          origin: 'Bulk Acquisition',
          acquisitionDate: today,
          initialWeightKg: Number(startWeightKg || 0),
          currentWeightKg: Number(startWeightKg || 0),
          healthStatus: 'Healthy',
          createdBy: req.dbUser!.email,
        });
      }

      const created = await db.insert(animalRecords).values(rows).returning();
      await db
        .update(locations)
        .set({ currentOccupancy: sql`${locations.currentOccupancy} + ${num}` })
        .where(eq(locations.id, Number(locationId)));

      await logAudit(companyId, req.dbUser!.email, 'BULK_REGISTER_ANIMALS', 'animal_record', created[0].id, { count: num }, req.dbUser!.id);
      res.status(201).json({ animals: created, count: created.length });
    } catch (error) {
      console.error('Bulk register error:', error);
      res.status(500).json({ error: 'Bulk registration failed' });
    }
  });

  router.post('/livestock/batch', requirePerm('livestock', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const body = req.body ?? {};
      if (!body.farmId || !body.locationId || !body.speciesId || !body.batchCode || !body.name) {
        res.status(400).json({ error: 'farmId, locationId, speciesId, batchCode, and name are required' });
        return;
      }
      const code = String(body.batchCode).trim().toUpperCase();
      const pop = Number(body.initialPopulation || 100);
      const [created] = await db
        .insert(animalBatches)
        .values({
          companyId,
          farmId: Number(body.farmId),
          locationId: Number(body.locationId),
          speciesId: Number(body.speciesId),
          breedId: body.breedId ? Number(body.breedId) : null,
          batchCode: code,
          qrCode: `FARMA-BAT-${code}`,
          name: String(body.name).trim(),
          arrivalDate: String(body.arrivalDate || new Date().toISOString().slice(0, 10)),
          initialPopulation: pop,
          currentPopulation: pop,
          averageWeightKg: Number(body.averageWeightKg || 0.05),
          productionCycle: String(body.productionCycle || 'Cycle 1'),
          cycleStage: String(body.cycleStage || 'Starter'),
          speciesAttributes: body.speciesAttributes || {},
          createdBy: req.dbUser!.email,
        })
        .returning();

      await db
        .update(locations)
        .set({ currentOccupancy: sql`${locations.currentOccupancy} + ${pop}` })
        .where(eq(locations.id, Number(body.locationId)));

      await logAudit(companyId, req.dbUser!.email, 'REGISTER_BATCH', 'animal_batch', created.id, { batchCode: code, pop }, req.dbUser!.id);
      res.status(201).json({ batch: created });
    } catch (error) {
      console.error('Create batch error:', error);
      res.status(500).json({ error: 'Failed to create batch' });
    }
  });

  router.post('/livestock/transfer', requirePerm('livestock', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const { animalId, batchId, toFarmId, toLocationId, reason } = req.body ?? {};
      if ((!animalId && !batchId) || !toFarmId || !toLocationId || !reason) {
        res.status(400).json({ error: 'Target farm, location, reason, and animal/batch ID are required' });
        return;
      }

      if (animalId) {
        const [animal] = await db
          .select()
          .from(animalRecords)
          .where(and(eq(animalRecords.id, Number(animalId)), eq(animalRecords.companyId, companyId)))
          .limit(1);
        if (!animal) {
          res.status(404).json({ error: 'Animal not found' });
          return;
        }
        await db
          .update(animalRecords)
          .set({ farmId: Number(toFarmId), locationId: Number(toLocationId), updatedAt: new Date() })
          .where(eq(animalRecords.id, animal.id));

        await db.insert(animalTransfers).values({
          companyId,
          animalId: animal.id,
          fromFarmId: animal.farmId,
          fromLocationId: animal.locationId,
          toFarmId: Number(toFarmId),
          toLocationId: Number(toLocationId),
          quantity: 1,
          reason: String(reason),
          transferredBy: req.dbUser!.displayName,
          transferDate: new Date().toISOString().slice(0, 10),
        });
        await logAudit(companyId, req.dbUser!.email, 'TRANSFER_ANIMAL', 'animal_record', animal.id, { toFarmId, toLocationId }, req.dbUser!.id);
      } else {
        const [batch] = await db
          .select()
          .from(animalBatches)
          .where(and(eq(animalBatches.id, Number(batchId)), eq(animalBatches.companyId, companyId)))
          .limit(1);
        if (!batch) {
          res.status(404).json({ error: 'Batch not found' });
          return;
        }
        await db
          .update(animalBatches)
          .set({ farmId: Number(toFarmId), locationId: Number(toLocationId), updatedAt: new Date() })
          .where(eq(animalBatches.id, batch.id));

        await db.insert(animalTransfers).values({
          companyId,
          batchId: batch.id,
          fromFarmId: batch.farmId,
          fromLocationId: batch.locationId,
          toFarmId: Number(toFarmId),
          toLocationId: Number(toLocationId),
          quantity: batch.currentPopulation,
          reason: String(reason),
          transferredBy: req.dbUser!.displayName,
          transferDate: new Date().toISOString().slice(0, 10),
        });
        await logAudit(companyId, req.dbUser!.email, 'TRANSFER_BATCH', 'animal_batch', batch.id, { toFarmId, toLocationId }, req.dbUser!.id);
      }

      res.json({ success: true });
    } catch (error) {
      console.error('Transfer error:', error);
      res.status(500).json({ error: 'Transfer failed' });
    }
  });

  router.post('/livestock/weight', requirePerm('livestock', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const { animalId, batchId, weightKg, notes } = req.body ?? {};
      if ((!animalId && !batchId) || !weightKg) {
        res.status(400).json({ error: 'Animal or batch ID and weightKg are required' });
        return;
      }
      const w = Number(weightKg);
      const today = new Date().toISOString().slice(0, 10);
      await db.insert(weightHistory).values({
        companyId,
        animalId: animalId ? Number(animalId) : null,
        batchId: batchId ? Number(batchId) : null,
        weightKg: w,
        recordedDate: today,
        recordedBy: req.dbUser!.displayName,
        notes: String(notes || ''),
      });
      if (animalId) {
        await db.update(animalRecords).set({ currentWeightKg: w, updatedAt: new Date() }).where(eq(animalRecords.id, Number(animalId)));
      } else {
        await db.update(animalBatches).set({ averageWeightKg: w, updatedAt: new Date() }).where(eq(animalBatches.id, Number(batchId)));
      }
      res.status(201).json({ success: true });
    } catch (error) {
      console.error('Weight log error:', error);
      res.status(500).json({ error: 'Failed to log weight' });
    }
  });

  router.post('/species', requirePerm('settings', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const { name, categoryGroup, managementMode, fields } = req.body ?? {};
      if (!name || !managementMode) {
        res.status(400).json({ error: 'Species name and managementMode are required' });
        return;
      }
      const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const [created] = await db
        .insert(species)
        .values({
          slug: `${slug}_${Date.now().toString().slice(-3)}`,
          name: String(name),
          categoryGroup: String(categoryGroup || 'Custom'),
          managementMode: managementMode === 'Group' ? 'Group' : 'Individual',
          moduleConfig: { fields: Array.isArray(fields) ? fields : [] },
          isCustom: true,
        })
        .returning();
      res.status(201).json({ species: created });
    } catch (error) {
      console.error('Create custom species error:', error);
      res.status(500).json({ error: 'Failed to add custom livestock category' });
    }
  });

  // 6. Health & Veterinary
  router.get('/health-records', requirePerm('health', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const farmId = req.query.farmId ? Number(req.query.farmId) : undefined;
      const cond = farmId
        ? and(eq(healthRecords.companyId, companyId), eq(healthRecords.farmId, farmId))
        : eq(healthRecords.companyId, companyId);

      const [records, animals, batches] = await Promise.all([
        db.select().from(healthRecords).where(cond).orderBy(desc(healthRecords.recordedDate)),
        db.select().from(animalRecords).where(eq(animalRecords.companyId, companyId)),
        db.select().from(animalBatches).where(eq(animalBatches.companyId, companyId)),
      ]);
      res.json({ records, animals, batches });
    } catch (error) {
      console.error('Health records error:', error);
      res.status(500).json({ error: 'Failed to load health records' });
    }
  });

  router.post('/health-records', requirePerm('health', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.recordType || !b.observationNotes) {
        res.status(400).json({ error: 'farmId, recordType, and observationNotes are required' });
        return;
      }

      const wDays = Number(b.withdrawalDays || 0);
      const recDate = String(b.recordedDate || new Date().toISOString().slice(0, 10));
      let withdrawalEndDate: string | null = null;
      if (wDays > 0) {
        const d = new Date(recDate);
        d.setDate(d.getDate() + wDays);
        withdrawalEndDate = d.toISOString().slice(0, 10);
      }

      const [created] = await db
        .insert(healthRecords)
        .values({
          companyId,
          farmId: Number(b.farmId),
          animalId: b.animalId ? Number(b.animalId) : null,
          batchId: b.batchId ? Number(b.batchId) : null,
          recordType: String(b.recordType),
          symptoms: String(b.symptoms || ''),
          observationNotes: String(b.observationNotes),
          diseaseName: String(b.diseaseName || ''),
          severity: String(b.severity || 'Routine'),
          treatmentPlan: String(b.treatmentPlan || ''),
          medicationName: String(b.medicationName || ''),
          dosage: String(b.dosage || ''),
          withdrawalDays: wDays,
          withdrawalEndDate,
          nextDueDate: b.nextDueDate ? String(b.nextDueDate) : null,
          veterinarianName: String(b.veterinarianName || req.dbUser!.displayName),
          status: String(b.status || 'Active'),
          recordedBy: req.dbUser!.email,
          recordedDate: recDate,
        })
        .returning();

      // Update animal or batch healthStatus if requested
      if (b.newHealthStatus) {
        if (b.animalId) {
          await db
            .update(animalRecords)
            .set({ healthStatus: String(b.newHealthStatus), updatedAt: new Date() })
            .where(eq(animalRecords.id, Number(b.animalId)));
        } else if (b.batchId) {
          await db
            .update(animalBatches)
            .set({ healthStatus: String(b.newHealthStatus), updatedAt: new Date() })
            .where(eq(animalBatches.id, Number(b.batchId)));
        }
      }

      if (b.severity === 'Critical' || b.recordType === 'Quarantine') {
        await db.insert(alerts).values({
          companyId,
          farmId: Number(b.farmId),
          category: 'Health',
          severity: b.severity === 'Critical' ? 'Critical' : 'Warning',
          title: `Veterinary Attention: ${b.recordType}`,
          message: String(b.observationNotes),
          status: 'Active',
          dataSource: 'system',
        });
      }

      await logAudit(companyId, req.dbUser!.email, 'CREATE_HEALTH_RECORD', 'health_record', created.id, { recordType: b.recordType }, req.dbUser!.id);
      res.status(201).json({ record: created });
    } catch (error) {
      console.error('Create health record error:', error);
      res.status(500).json({ error: 'Failed to save health record' });
    }
  });

  // 7. Feed & Nutrition
  router.get('/feed', requirePerm('feed', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const [types, formulations, records, batches, animals, locs] = await Promise.all([
        db.select().from(feedTypes).where(eq(feedTypes.companyId, companyId)).orderBy(feedTypes.id),
        db.select().from(feedFormulations).where(eq(feedFormulations.companyId, companyId)).orderBy(feedFormulations.id),
        db.select().from(feedingRecords).where(eq(feedingRecords.companyId, companyId)).orderBy(desc(feedingRecords.feedingDate)).limit(50),
        db.select().from(animalBatches).where(eq(animalBatches.companyId, companyId)),
        db.select().from(animalRecords).where(eq(animalRecords.companyId, companyId)),
        db.select().from(locations).where(eq(locations.companyId, companyId)),
      ]);
      res.json({ feedTypes: types, formulations, feedingRecords: records, batches, animals, locations: locs });
    } catch (error) {
      console.error('Feed module error:', error);
      res.status(500).json({ error: 'Failed to load feed data' });
    }
  });

  router.post('/feed/types', requirePerm('feed', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.name || !b.category) {
        res.status(400).json({ error: 'Feed name and category are required' });
        return;
      }
      const [created] = await db
        .insert(feedTypes)
        .values({
          companyId,
          name: String(b.name),
          category: String(b.category),
          proteinPct: Number(b.proteinPct || 0),
          energyKcal: Number(b.energyKcal || 0),
          unit: String(b.unit || 'kg'),
          costPerKg: Number(b.costPerKg || 0),
          stockKg: Number(b.stockKg || 0),
          minStockKg: Number(b.minStockKg || 500),
        })
        .returning();
      res.status(201).json({ feedType: created });
    } catch (error) {
      console.error('Create feed type error:', error);
      res.status(500).json({ error: 'Failed to create feed type' });
    }
  });

  router.post('/feed/logs', requirePerm('feed', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.locationId || !b.feedTypeId || !b.quantityKg) {
        res.status(400).json({ error: 'farmId, locationId, feedTypeId, and quantityKg are required' });
        return;
      }

      const [feed] = await db
        .select()
        .from(feedTypes)
        .where(and(eq(feedTypes.id, Number(b.feedTypeId)), eq(feedTypes.companyId, companyId)))
        .limit(1);
      if (!feed) {
        res.status(404).json({ error: 'Feed type not found' });
        return;
      }

      const qty = Number(b.quantityKg);
      const costAmount = qty * feed.costPerKg;

      const [created] = await db
        .insert(feedingRecords)
        .values({
          companyId,
          farmId: Number(b.farmId),
          locationId: Number(b.locationId),
          animalId: b.animalId ? Number(b.animalId) : null,
          batchId: b.batchId ? Number(b.batchId) : null,
          feedTypeId: feed.id,
          quantityKg: qty,
          costAmount,
          feedingDate: String(b.feedingDate || new Date().toISOString().slice(0, 10)),
          clientTxId: b.clientTxId ? String(b.clientTxId) : null,
          recordedBy: req.dbUser!.displayName,
        })
        .onConflictDoNothing()
        .returning();

      const nextStock = Math.max(0, feed.stockKg - qty);
      await db.update(feedTypes).set({ stockKg: nextStock }).where(eq(feedTypes.id, feed.id));

      if (nextStock <= feed.minStockKg) {
        await db.insert(alerts).values({
          companyId,
          farmId: Number(b.farmId),
          category: 'Inventory',
          severity: 'Warning',
          title: `Low Feed Stock: ${feed.name}`,
          message: `Remaining stock (${nextStock.toLocaleString()} kg) reached minimum threshold (${feed.minStockKg} kg).`,
          status: 'Active',
          dataSource: 'system',
        });
      }

      res.status(201).json({ record: created, remainingStockKg: nextStock });
    } catch (error) {
      console.error('Create feeding log error:', error);
      res.status(500).json({ error: 'Failed to record feeding' });
    }
  });

  // 8. Breeding & Reproduction
  router.get('/breeding', requirePerm('breeding', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const [records, animals, sp] = await Promise.all([
        db.select().from(breedingRecords).where(eq(breedingRecords.companyId, companyId)).orderBy(desc(breedingRecords.matingDate)),
        db.select().from(animalRecords).where(eq(animalRecords.companyId, companyId)),
        db.select().from(species),
      ]);
      res.json({ records, animals, species: sp });
    } catch (error) {
      console.error('Breeding error:', error);
      res.status(500).json({ error: 'Failed to load breeding records' });
    }
  });

  router.post('/breeding', requirePerm('breeding', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.damId || !b.speciesId || !b.matingDate) {
        res.status(400).json({ error: 'farmId, damId, speciesId, and matingDate are required' });
        return;
      }
      const [created] = await db
        .insert(breedingRecords)
        .values({
          companyId,
          farmId: Number(b.farmId),
          damId: Number(b.damId),
          sireId: b.sireId ? Number(b.sireId) : null,
          speciesId: Number(b.speciesId),
          method: String(b.method || 'Artificial Insemination'),
          matingDate: String(b.matingDate),
          pregnancyStatus: String(b.pregnancyStatus || 'Pending Check'),
          expectedBirthDate: b.expectedBirthDate ? String(b.expectedBirthDate) : null,
          notes: String(b.notes || ''),
          createdBy: req.dbUser!.email,
        })
        .returning();
      res.status(201).json({ record: created });
    } catch (error) {
      console.error('Create breeding error:', error);
      res.status(500).json({ error: 'Failed to save breeding record' });
    }
  });

  router.patch('/breeding/:id', requirePerm('breeding', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const id = Number(req.params.id);
      const b = req.body ?? {};
      const [updated] = await db
        .update(breedingRecords)
        .set({
          ...(b.pregnancyStatus ? { pregnancyStatus: String(b.pregnancyStatus) } : {}),
          ...(b.examDate ? { examDate: String(b.examDate) } : {}),
          ...(b.actualBirthDate ? { actualBirthDate: String(b.actualBirthDate) } : {}),
          ...(b.offspringCount !== undefined ? { offspringCount: Number(b.offspringCount) } : {}),
          ...(b.weaningDate ? { weaningDate: String(b.weaningDate) } : {}),
        })
        .where(and(eq(breedingRecords.id, id), eq(breedingRecords.companyId, companyId)))
        .returning();
      res.json({ record: updated });
    } catch (error) {
      console.error('Update breeding error:', error);
      res.status(500).json({ error: 'Failed to update breeding record' });
    }
  });

  // 9. Production Analytics
  router.get('/analytics/production', requirePerm('analytics', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const farmId = req.query.farmId ? Number(req.query.farmId) : undefined;
      const periodDays = req.query.periodDays ? Number(req.query.periodDays) : 30;
      const data = await getProductionAnalytics(companyId, farmId, periodDays);
      res.json(data);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load analytics' });
    }
  });

  router.post('/production', requirePerm('livestock', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.speciesId || !b.metricType || b.quantity === undefined) {
        res.status(400).json({ error: 'farmId, speciesId, metricType, and quantity are required' });
        return;
      }
      const mortality = Number(b.mortalityCount || 0);
      const [created] = await db
        .insert(productionRecords)
        .values({
          companyId,
          farmId: Number(b.farmId),
          locationId: b.locationId ? Number(b.locationId) : null,
          animalId: b.animalId ? Number(b.animalId) : null,
          batchId: b.batchId ? Number(b.batchId) : null,
          speciesId: Number(b.speciesId),
          metricType: String(b.metricType),
          quantity: Number(b.quantity),
          unit: String(b.unit || 'kg'),
          qualityGrade: String(b.qualityGrade || 'Grade A'),
          mortalityCount: mortality,
          recordedDate: String(b.recordedDate || new Date().toISOString().slice(0, 10)),
          clientTxId: b.clientTxId ? String(b.clientTxId) : null,
          recordedBy: req.dbUser!.displayName,
          notes: String(b.notes || ''),
        })
        .onConflictDoNothing()
        .returning();

      if (mortality > 0 && b.batchId) {
        await db
          .update(animalBatches)
          .set({
            currentPopulation: sql`GREATEST(0, ${animalBatches.currentPopulation} - ${mortality})`,
            mortalityCount: sql`${animalBatches.mortalityCount} + ${mortality}`,
            updatedAt: new Date(),
          })
          .where(eq(animalBatches.id, Number(b.batchId)));
      }

      res.status(201).json({ record: created });
    } catch (error) {
      console.error('Create production error:', error);
      res.status(500).json({ error: 'Failed to record production' });
    }
  });

  // 10. Inventory & Procurement
  router.get('/inventory', requirePerm('inventory', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const [items, movements, supplierRows] = await Promise.all([
        db.select().from(inventoryItems).where(eq(inventoryItems.companyId, companyId)).orderBy(inventoryItems.name),
        db.select().from(stockMovements).where(eq(stockMovements.companyId, companyId)).orderBy(desc(stockMovements.createdAt)).limit(50),
        db.select().from(suppliers).where(eq(suppliers.companyId, companyId)),
      ]);
      res.json({ items, movements, suppliers: supplierRows });
    } catch (error) {
      console.error('Inventory error:', error);
      res.status(500).json({ error: 'Failed to load inventory' });
    }
  });

  router.post('/inventory/items', requirePerm('inventory', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.sku || !b.name || !b.category || !b.unit) {
        res.status(400).json({ error: 'farmId, sku, name, category, and unit are required' });
        return;
      }
      const [created] = await db
        .insert(inventoryItems)
        .values({
          companyId,
          farmId: Number(b.farmId),
          sku: String(b.sku).toUpperCase(),
          name: String(b.name),
          category: String(b.category),
          unit: String(b.unit),
          currentStock: Number(b.currentStock || 0),
          minThreshold: Number(b.minThreshold || 10),
          unitCost: Number(b.unitCost || 0),
          lotNumber: String(b.lotNumber || ''),
          expirationDate: b.expirationDate ? String(b.expirationDate) : null,
          supplierId: b.supplierId ? Number(b.supplierId) : null,
        })
        .returning();
      res.status(201).json({ item: created });
    } catch (error) {
      console.error('Create inventory item error:', error);
      res.status(500).json({ error: 'Failed to create inventory item' });
    }
  });

  router.post('/inventory/movements', requirePerm('inventory', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.inventoryItemId || !b.movementType || b.quantity === undefined) {
        res.status(400).json({ error: 'inventoryItemId, movementType, and quantity are required' });
        return;
      }
      const [item] = await db
        .select()
        .from(inventoryItems)
        .where(and(eq(inventoryItems.id, Number(b.inventoryItemId)), eq(inventoryItems.companyId, companyId)))
        .limit(1);
      if (!item) {
        res.status(404).json({ error: 'Inventory item not found' });
        return;
      }
      const qty = Number(b.quantity);
      const isOut = b.movementType === 'Stock Out';
      const nextStock = isOut ? Math.max(0, item.currentStock - qty) : item.currentStock + qty;

      await db.update(inventoryItems).set({ currentStock: nextStock, updatedAt: new Date() }).where(eq(inventoryItems.id, item.id));
      const [mv] = await db
        .insert(stockMovements)
        .values({
          companyId,
          inventoryItemId: item.id,
          movementType: String(b.movementType),
          quantity: qty,
          unitCost: Number(b.unitCost || item.unitCost),
          referenceCode: String(b.referenceCode || ''),
          notes: String(b.notes || ''),
          performedBy: req.dbUser!.displayName,
          movementDate: new Date().toISOString().slice(0, 10),
        })
        .returning();

      res.status(201).json({ movement: mv, currentStock: nextStock });
    } catch (error) {
      console.error('Stock movement error:', error);
      res.status(500).json({ error: 'Failed to record stock movement' });
    }
  });

  router.get('/procurement', requirePerm('procurement', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const [orders, supplierRows, items] = await Promise.all([
        db.select().from(purchaseOrders).where(eq(purchaseOrders.companyId, companyId)).orderBy(desc(purchaseOrders.createdAt)),
        db.select().from(suppliers).where(eq(suppliers.companyId, companyId)),
        db.select().from(inventoryItems).where(eq(inventoryItems.companyId, companyId)),
      ]);
      res.json({ orders, suppliers: supplierRows, inventoryItems: items });
    } catch (error) {
      console.error('Procurement error:', error);
      res.status(500).json({ error: 'Failed to load procurement data' });
    }
  });

  router.post('/procurement/suppliers', requirePerm('procurement', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.name || !b.category) {
        res.status(400).json({ error: 'Supplier name and category are required' });
        return;
      }
      const [created] = await db
        .insert(suppliers)
        .values({
          companyId,
          name: String(b.name),
          category: String(b.category),
          contactPerson: String(b.contactPerson || ''),
          phone: String(b.phone || ''),
          email: String(b.email || ''),
          address: String(b.address || ''),
        })
        .returning();
      res.status(201).json({ supplier: created });
    } catch (error) {
      console.error('Create supplier error:', error);
      res.status(500).json({ error: 'Failed to add supplier' });
    }
  });

  router.post('/procurement/orders', requirePerm('procurement', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.supplierId || !Array.isArray(b.items) || b.items.length === 0) {
        res.status(400).json({ error: 'farmId, supplierId, and items are required' });
        return;
      }
      const totalAmount = b.items.reduce(
        (sum: number, it: { qty: number; unitCost: number }) => sum + Number(it.qty || 0) * Number(it.unitCost || 0),
        0,
      );
      const poNumber = `PO-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
      const [created] = await db
        .insert(purchaseOrders)
        .values({
          companyId,
          farmId: Number(b.farmId),
          supplierId: Number(b.supplierId),
          poNumber,
          category: String(b.category || 'Feed'),
          items: b.items,
          totalAmount,
          status: 'Ordered',
          expectedDate: String(b.expectedDate || new Date().toISOString().slice(0, 10)),
          createdBy: req.dbUser!.email,
        })
        .returning();
      res.status(201).json({ order: created });
    } catch (error) {
      console.error('Create PO error:', error);
      res.status(500).json({ error: 'Failed to create purchase order' });
    }
  });

  router.post('/procurement/orders/:id/receive', requirePerm('procurement', 'canApprove'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const id = Number(req.params.id);
      const [order] = await db
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.id, id), eq(purchaseOrders.companyId, companyId)))
        .limit(1);
      if (!order) {
        res.status(404).json({ error: 'Purchase order not found' });
        return;
      }
      if (order.status === 'Received') {
        res.status(400).json({ error: 'Purchase order already received' });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      await db
        .update(purchaseOrders)
        .set({ status: 'Received', receivedDate: today })
        .where(eq(purchaseOrders.id, order.id));

      for (const item of order.items) {
        if (item.inventoryItemId) {
          await db
            .update(inventoryItems)
            .set({ currentStock: sql`${inventoryItems.currentStock} + ${Number(item.qty)}`, updatedAt: new Date() })
            .where(eq(inventoryItems.id, item.inventoryItemId));

          await db.insert(stockMovements).values({
            companyId,
            inventoryItemId: item.inventoryItemId,
            movementType: 'Goods Receiving',
            quantity: Number(item.qty),
            unitCost: Number(item.unitCost),
            referenceCode: order.poNumber,
            notes: `Goods received from ${order.poNumber}`,
            performedBy: req.dbUser!.displayName,
            movementDate: today,
          });
        }
      }

      const [comp] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      await db.insert(financialTransactions).values({
        companyId,
        farmId: order.farmId,
        txType: 'Expense',
        category: order.category,
        amount: order.totalAmount,
        currency: comp?.currency || 'IDR',
        description: `Procurement Goods Receiving (${order.poNumber})`,
        referenceCode: order.poNumber,
        txDate: today,
        createdBy: req.dbUser!.email,
      });

      res.json({ success: true });
    } catch (error) {
      console.error('Receive PO error:', error);
      res.status(500).json({ error: 'Failed to receive goods' });
    }
  });

  // 11. Finance (Protected strictly by RBAC)
  router.get('/finance', requirePerm('finance', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const farmId = req.query.farmId ? Number(req.query.farmId) : undefined;
      const cond = farmId
        ? and(eq(financialTransactions.companyId, companyId), eq(financialTransactions.farmId, farmId))
        : eq(financialTransactions.companyId, companyId);

      const [transactions, batches, animals] = await Promise.all([
        db.select().from(financialTransactions).where(cond).orderBy(desc(financialTransactions.txDate)),
        db.select().from(animalBatches).where(eq(animalBatches.companyId, companyId)),
        db.select().from(animalRecords).where(eq(animalRecords.companyId, companyId)),
      ]);

      const totalRevenue = transactions.filter((t) => t.txType === 'Revenue').reduce((s, t) => s + t.amount, 0);
      const totalExpense = transactions.filter((t) => t.txType === 'Expense').reduce((s, t) => s + t.amount, 0);

      const byCategoryMap = new Map<string, { category: string; revenue: number; expense: number }>();
      for (const tx of transactions) {
        const cur = byCategoryMap.get(tx.category) ?? { category: tx.category, revenue: 0, expense: 0 };
        if (tx.txType === 'Revenue') cur.revenue += tx.amount;
        else cur.expense += tx.amount;
        byCategoryMap.set(tx.category, cur);
      }

      res.json({
        summary: { totalRevenue, totalExpense, netProfit: totalRevenue - totalExpense },
        byCategory: Array.from(byCategoryMap.values()),
        transactions,
        batches,
        animals,
      });
    } catch (error) {
      console.error('Finance error:', error);
      res.status(500).json({ error: 'Failed to load financial records' });
    }
  });

  router.post('/finance', requirePerm('finance', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.txType || !b.category || !b.amount || !b.description) {
        res.status(400).json({ error: 'farmId, txType, category, amount, and description are required' });
        return;
      }
      const [comp] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const [created] = await db
        .insert(financialTransactions)
        .values({
          companyId,
          farmId: Number(b.farmId),
          batchId: b.batchId ? Number(b.batchId) : null,
          animalId: b.animalId ? Number(b.animalId) : null,
          txType: b.txType === 'Revenue' ? 'Revenue' : 'Expense',
          category: String(b.category),
          amount: Number(b.amount),
          currency: String(b.currency || comp?.currency || 'IDR'),
          description: String(b.description),
          referenceCode: String(b.referenceCode || ''),
          txDate: String(b.txDate || new Date().toISOString().slice(0, 10)),
          createdBy: req.dbUser!.email,
        })
        .returning();

      await logAudit(companyId, req.dbUser!.email, 'CREATE_FINANCIAL_TX', 'financial_transaction', created.id, { amount: b.amount, txType: b.txType }, req.dbUser!.id);
      res.status(201).json({ transaction: created });
    } catch (error) {
      console.error('Create finance tx error:', error);
      res.status(500).json({ error: 'Failed to save transaction' });
    }
  });

  // 12. Employees & Tasks
  router.get('/workforce', requirePerm('tasks', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const role = (req.effectiveRole || req.dbUser!.role) as UserRole;
      const dbPerms = await getCompanyPermissions(companyId, role);
      const empPerm = dbPerms.find((p) => p.module === 'employees');
      const canViewEmployees = empPerm ? empPerm.canView : getDefaultPermissionsForRole(role).employees.canView;

      const [empRows, taskRows, locRows] = await Promise.all([
        db.select().from(employees).where(eq(employees.companyId, companyId)).orderBy(employees.fullName),
        db.select().from(tasks).where(eq(tasks.companyId, companyId)).orderBy(desc(tasks.createdAt)),
        db.select().from(locations).where(eq(locations.companyId, companyId)),
      ]);
      const safeEmployees = canViewEmployees
        ? empRows
        : empRows.map((e) => ({ id: e.id, farmId: e.farmId, fullName: e.fullName, roleTitle: e.roleTitle }));
      res.json({ employees: safeEmployees, tasks: taskRows, locations: locRows });
    } catch (error) {
      console.error('Workforce error:', error);
      res.status(500).json({ error: 'Failed to load workforce & tasks' });
    }
  });

  router.post('/workforce/employees', requirePerm('employees', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.fullName || !b.roleTitle) {
        res.status(400).json({ error: 'farmId, fullName, and roleTitle are required' });
        return;
      }
      const [created] = await db
        .insert(employees)
        .values({
          companyId,
          farmId: Number(b.farmId),
          fullName: String(b.fullName),
          roleTitle: String(b.roleTitle),
          rbacRole: String(b.rbacRole || 'FARM_WORKER'),
          phone: String(b.phone || '-'),
          shift: String(b.shift || 'Morning (06:00-14:00)'),
          hiredDate: String(b.hiredDate || new Date().toISOString().slice(0, 10)),
        })
        .returning();
      res.status(201).json({ employee: created });
    } catch (error) {
      console.error('Create employee error:', error);
      res.status(500).json({ error: 'Failed to add employee' });
    }
  });

  router.post('/workforce/tasks', requirePerm('tasks', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.title || !b.category) {
        res.status(400).json({ error: 'farmId, title, and category are required' });
        return;
      }
      const [created] = await db
        .insert(tasks)
        .values({
          companyId,
          farmId: Number(b.farmId),
          locationId: b.locationId ? Number(b.locationId) : null,
          assignedToEmployeeId: b.assignedToEmployeeId ? Number(b.assignedToEmployeeId) : null,
          title: String(b.title),
          category: String(b.category),
          priority: String(b.priority || 'Medium'),
          dueDate: String(b.dueDate || new Date().toISOString().slice(0, 10)),
          notes: String(b.notes || ''),
          createdBy: req.dbUser!.displayName,
        })
        .returning();
      broadcast(companyId, 'task:updated', { task: created });
      res.status(201).json({ task: created });
    } catch (error) {
      console.error('Create task error:', error);
      res.status(500).json({ error: 'Failed to assign task' });
    }
  });

  router.patch('/workforce/tasks/:id', requirePerm('tasks', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const id = Number(req.params.id);
      const { status, notes } = req.body ?? {};

      if (status === 'Approved') {
        const role = (req.effectiveRole || req.dbUser!.role) as UserRole;
        const dbPerms = await getCompanyPermissions(companyId, role);
        const found = dbPerms.find((p) => p.module === 'tasks');
        const canApprove = found ? found.canApprove : getDefaultPermissionsForRole(role).tasks.canApprove;
        if (!canApprove) {
          res.status(403).json({ error: 'Supervisor or Manager approval permission is required.' });
          return;
        }
      }

      const [updated] = await db
        .update(tasks)
        .set({
          ...(status ? { status: String(status) } : {}),
          ...(notes !== undefined ? { notes: String(notes) } : {}),
          ...(status === 'Awaiting Approval' ? { completedAt: new Date() } : {}),
          ...(status === 'Approved' ? { approvedBy: req.dbUser!.displayName } : {}),
        })
        .where(and(eq(tasks.id, id), eq(tasks.companyId, companyId)))
        .returning();

      broadcast(companyId, 'task:updated', { task: updated });
      res.json({ task: updated });
    } catch (error) {
      console.error('Update task error:', error);
      res.status(500).json({ error: 'Failed to update task' });
    }
  });

  // 13. IoT Devices, Monitoring & Simulator
  router.get('/iot/devices', requirePerm('monitoring', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const [devices, locs] = await Promise.all([
        db.select().from(sensorDevices).where(eq(sensorDevices.companyId, companyId)).orderBy(sensorDevices.id),
        db.select().from(locations).where(eq(locations.companyId, companyId)),
      ]);

      const readingsByDevice: Record<number, unknown[]> = {};
      for (const d of devices) {
        const rows = await db
          .select()
          .from(sensorReadings)
          .where(eq(sensorReadings.deviceId, d.id))
          .orderBy(desc(sensorReadings.recordedAt))
          .limit(24);
        readingsByDevice[d.id] = rows.reverse();
      }

      res.json({ devices, locations: locs, readingsByDevice, simulatorRunning: simulator.isRunning() });
    } catch (error) {
      console.error('IoT devices error:', error);
      res.status(500).json({ error: 'Failed to load IoT devices' });
    }
  });

  router.post('/iot/devices', requirePerm('iot', 'canCreate'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const b = req.body ?? {};
      if (!b.farmId || !b.locationId || !b.deviceCode || !b.name) {
        res.status(400).json({ error: 'farmId, locationId, deviceCode, and name are required' });
        return;
      }
      const [created] = await db
        .insert(sensorDevices)
        .values({
          companyId,
          farmId: Number(b.farmId),
          locationId: Number(b.locationId),
          deviceCode: String(b.deviceCode).toUpperCase(),
          name: String(b.name),
          deviceType: String(b.deviceType || 'Climate Sensor'),
          dataSource: b.dataSource === 'hardware_mqtt_api' ? 'hardware_mqtt_api' : 'simulator',
          minTemp: Number(b.minTemp ?? 18),
          maxTemp: Number(b.maxTemp ?? 30),
          minHumidity: Number(b.minHumidity ?? 45),
          maxHumidity: Number(b.maxHumidity ?? 80),
          maxAmmoniaPpm: Number(b.maxAmmoniaPpm ?? 20),
          maxCo2Ppm: Number(b.maxCo2Ppm ?? 2500),
          minWaterDo: Number(b.minWaterDo ?? 4.5),
          minPh: Number(b.minPh ?? 6.8),
          maxPh: Number(b.maxPh ?? 8.4),
        })
        .returning();
      res.status(201).json({ device: created });
    } catch (error) {
      console.error('Create IoT device error:', error);
      res.status(500).json({ error: 'Failed to register IoT device' });
    }
  });

  router.patch('/iot/devices/:id/thresholds', requirePerm('iot', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const id = Number(req.params.id);
      const b = req.body ?? {};
      const [updated] = await db
        .update(sensorDevices)
        .set({
          minTemp: Number(b.minTemp ?? 18),
          maxTemp: Number(b.maxTemp ?? 30),
          minHumidity: Number(b.minHumidity ?? 45),
          maxHumidity: Number(b.maxHumidity ?? 80),
          maxAmmoniaPpm: Number(b.maxAmmoniaPpm ?? 20),
          maxCo2Ppm: Number(b.maxCo2Ppm ?? 2500),
          minWaterDo: Number(b.minWaterDo ?? 4.5),
          minPh: Number(b.minPh ?? 6.8),
          maxPh: Number(b.maxPh ?? 8.4),
        })
        .where(and(eq(sensorDevices.id, id), eq(sensorDevices.companyId, companyId)))
        .returning();
      res.json({ device: updated });
    } catch (error) {
      console.error('Update thresholds error:', error);
      res.status(500).json({ error: 'Failed to update device thresholds' });
    }
  });

  router.post('/iot/simulator', requirePerm('monitoring', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const { action } = req.body ?? {};
      if (action === 'start') {
        simulator.start(companyId);
      } else if (action === 'stop') {
        simulator.stop();
      } else if (action === 'step') {
        await simulator.stepOnce(companyId);
      }
      res.json({ simulatorRunning: simulator.isRunning() });
    } catch (error) {
      console.error('Simulator control error:', error);
      res.status(500).json({ error: 'Failed to update simulator state' });
    }
  });

  // 14. Alerts & Notifications
  router.get('/alerts', requirePerm('notifications', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const rows = await db.select().from(alerts).where(eq(alerts.companyId, companyId)).orderBy(desc(alerts.createdAt)).limit(60);
      res.json({ alerts: rows });
    } catch (error) {
      console.error('Alerts error:', error);
      res.status(500).json({ error: 'Failed to load alerts' });
    }
  });

  router.patch('/alerts/:id', requirePerm('notifications', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const id = Number(req.params.id);
      const status = String(req.body?.status || 'Resolved');
      const [updated] = await db
        .update(alerts)
        .set({ status, resolvedAt: status === 'Resolved' ? new Date() : null })
        .where(and(eq(alerts.id, id), eq(alerts.companyId, companyId)))
        .returning();
      res.json({ alert: updated });
    } catch (error) {
      console.error('Update alert error:', error);
      res.status(500).json({ error: 'Failed to update alert' });
    }
  });

  // 15. Reports
  router.get('/reports', requirePerm('reports', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const reportType = String(req.query.reportType || 'production');
      if (reportType === 'financial') {
        const role = (req.effectiveRole || req.dbUser!.role) as UserRole;
        const dbPerms = await getCompanyPermissions(companyId, role);
        const finPerm = dbPerms.find((p) => p.module === 'finance');
        const allowed = finPerm ? finPerm.canView : getDefaultPermissionsForRole(role).finance.canView;
        if (!allowed) {
          res.status(403).json({ error: 'Access denied: Financial reports require Finance visibility.' });
          return;
        }
      }
      const farmId = req.query.farmId ? Number(req.query.farmId) : undefined;
      const speciesId = req.query.speciesId ? Number(req.query.speciesId) : undefined;
      const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
      const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
      const data = await getReportData(companyId, { reportType, farmId, speciesId, startDate, endDate });
      res.json(data);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to generate report' });
    }
  });

  // 16. Settings: RBAC & Audit Logs
  router.get('/settings/rbac', requirePerm('settings', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const rows = await db.select().from(rolePermissions).where(eq(rolePermissions.companyId, companyId));
      const companyUsers = await db.select().from(users).where(eq(users.companyId, companyId));
      res.json({ permissions: rows, users: companyUsers, roles: ROLES, modules: MODULES });
    } catch (error) {
      console.error('RBAC load error:', error);
      res.status(500).json({ error: 'Failed to load RBAC matrix' });
    }
  });

  router.put('/settings/rbac', requirePerm('settings', 'canEdit'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const { role, module, canView, canCreate, canEdit, canDelete, canApprove } = req.body ?? {};
      if (!role || !module) {
        res.status(400).json({ error: 'role and module are required' });
        return;
      }
      const [updated] = await db
        .insert(rolePermissions)
        .values({
          companyId,
          role: String(role),
          module: String(module),
          canView: Boolean(canView),
          canCreate: Boolean(canCreate),
          canEdit: Boolean(canEdit),
          canDelete: Boolean(canDelete),
          canApprove: Boolean(canApprove),
        })
        .onConflictDoUpdate({
          target: [rolePermissions.companyId, rolePermissions.role, rolePermissions.module],
          set: {
            canView: Boolean(canView),
            canCreate: Boolean(canCreate),
            canEdit: Boolean(canEdit),
            canDelete: Boolean(canDelete),
            canApprove: Boolean(canApprove),
          },
        })
        .returning();

      await logAudit(companyId, req.dbUser!.email, 'UPDATE_RBAC_MATRIX', 'role_permission', `${role}:${module}`, { canView, canCreate, canEdit, canApprove }, req.dbUser!.id);
      res.json({ permission: updated });
    } catch (error) {
      console.error('RBAC update error:', error);
      res.status(500).json({ error: 'Failed to update RBAC permission' });
    }
  });

  router.get('/audit-logs', requirePerm('settings', 'canView'), async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const rows = await db.select().from(auditLogs).where(eq(auditLogs.companyId, companyId)).orderBy(desc(auditLogs.createdAt)).limit(50);
      res.json({ logs: rows });
    } catch (error) {
      console.error('Audit logs error:', error);
      res.status(500).json({ error: 'Failed to load audit logs' });
    }
  });

  // 17. Offline Mobile Field Mode & Android Batch Sync Endpoint (Idempotent via clientTxId)
  router.post('/sync/offline', async (req: AuthRequest, res) => {
    try {
      const companyId = req.dbUser!.companyId!;
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const results: Array<{ clientTxId: string; status: 'synced' | 'duplicate' | 'error'; message?: string }> = [];

      for (const item of items) {
        const clientTxId = String(item?.clientTxId || '');
        if (!clientTxId) {
          results.push({ clientTxId: 'missing', status: 'error', message: 'Missing clientTxId' });
          continue;
        }

        try {
          if (item.actionType === 'feeding') {
            const existing = await db
              .select({ id: feedingRecords.id })
              .from(feedingRecords)
              .where(eq(feedingRecords.clientTxId, clientTxId))
              .limit(1);
            if (existing.length > 0) {
              results.push({ clientTxId, status: 'duplicate' });
              continue;
            }
            const p = item.payload ?? {};
            const targetFarmId = Number(p.farmId);
            let targetLocationId = Number(p.locationId || 0);
            if (!targetLocationId) {
              const [fallbackLoc] = await db
                .select({ id: locations.id })
                .from(locations)
                .where(and(eq(locations.companyId, companyId), eq(locations.farmId, targetFarmId)))
                .limit(1);
              targetLocationId = fallbackLoc?.id || 0;
            }
            const [feed] = await db
              .select()
              .from(feedTypes)
              .where(and(eq(feedTypes.id, Number(p.feedTypeId)), eq(feedTypes.companyId, companyId)))
              .limit(1);
            if (!feed || !targetLocationId) {
              results.push({ clientTxId, status: 'error', message: 'Invalid feedTypeId or locationId for company' });
              continue;
            }
            const qty = Number(p.quantityKg || 0);
            await db.insert(feedingRecords).values({
              companyId,
              farmId: targetFarmId,
              locationId: targetLocationId,
              animalId: p.animalId ? Number(p.animalId) : null,
              batchId: p.batchId ? Number(p.batchId) : null,
              feedTypeId: feed.id,
              quantityKg: qty,
              costAmount: qty * feed.costPerKg,
              feedingDate: String(p.feedingDate || new Date().toISOString().slice(0, 10)),
              clientTxId,
              recordedBy: req.dbUser!.displayName,
            });
            await db
              .update(feedTypes)
              .set({ stockKg: Math.max(0, feed.stockKg - qty) })
              .where(and(eq(feedTypes.id, feed.id), eq(feedTypes.companyId, companyId)));
            results.push({ clientTxId, status: 'synced' });
          } else if (item.actionType === 'production') {
            const existing = await db
              .select({ id: productionRecords.id })
              .from(productionRecords)
              .where(eq(productionRecords.clientTxId, clientTxId))
              .limit(1);
            if (existing.length > 0) {
              results.push({ clientTxId, status: 'duplicate' });
              continue;
            }
            const p = item.payload ?? {};
            const mortality = Number(p.mortalityCount || 0);
            await db.insert(productionRecords).values({
              companyId,
              farmId: Number(p.farmId),
              locationId: p.locationId ? Number(p.locationId) : null,
              animalId: p.animalId ? Number(p.animalId) : null,
              batchId: p.batchId ? Number(p.batchId) : null,
              speciesId: Number(p.speciesId),
              metricType: String(p.metricType || 'Eggs'),
              quantity: Number(p.quantity || 0),
              unit: String(p.unit || 'Eggs'),
              mortalityCount: mortality,
              recordedDate: String(p.recordedDate || new Date().toISOString().slice(0, 10)),
              clientTxId,
              recordedBy: req.dbUser!.displayName,
              notes: String(p.notes || 'Synced from Field Mode'),
            });
            if (mortality > 0 && p.batchId) {
              await db
                .update(animalBatches)
                .set({
                  currentPopulation: sql`GREATEST(0, ${animalBatches.currentPopulation} - ${mortality})`,
                  mortalityCount: sql`${animalBatches.mortalityCount} + ${mortality}`,
                  updatedAt: new Date(),
                })
                .where(and(eq(animalBatches.id, Number(p.batchId)), eq(animalBatches.companyId, companyId)));
            }
            results.push({ clientTxId, status: 'synced' });
          } else if (item.actionType === 'task_complete') {
            const p = item.payload ?? {};
            await db
              .update(tasks)
              .set({
                status: 'Awaiting Approval',
                completedAt: new Date(),
                notes: String(p.notes || 'Completed in Field Mode'),
              })
              .where(and(eq(tasks.id, Number(p.taskId)), eq(tasks.companyId, companyId)));
            results.push({ clientTxId, status: 'synced' });
          } else if (item.actionType === 'health_observation') {
            const p = item.payload ?? {};
            await db.insert(healthRecords).values({
              companyId,
              farmId: Number(p.farmId),
              animalId: p.animalId ? Number(p.animalId) : null,
              batchId: p.batchId ? Number(p.batchId) : null,
              recordType: 'Examination',
              symptoms: String(p.symptoms || ''),
              observationNotes: String(p.observationNotes || 'Field worker observation'),
              severity: String(p.severity || 'Moderate'),
              veterinarianName: 'Pending Vet Review',
              status: 'Active',
              recordedBy: req.dbUser!.email,
              recordedDate: String(p.recordedDate || new Date().toISOString().slice(0, 10)),
            });
            results.push({ clientTxId, status: 'synced' });
          } else {
            results.push({ clientTxId, status: 'error', message: `Unsupported actionType: ${item.actionType}` });
          }
        } catch (err) {
          console.error('Offline sync item failed:', err);
          results.push({ clientTxId, status: 'error', message: 'Item failed validation or DB constraint' });
        }
      }

      broadcast(companyId, 'sync:completed', { count: results.filter((r) => r.status === 'synced').length });
      res.json({ results });
    } catch (error) {
      console.error('Offline batch sync error:', error);
      res.status(500).json({ error: 'Offline sync failed' });
    }
  });

  return router;
}

export async function evaluateSensorThresholds(
  device: typeof sensorDevices.$inferSelect,
  reading: typeof sensorReadings.$inferSelect,
  dataSource: string,
  broadcast: WsBroadcaster,
) {
  const breaches: string[] = [];
  if (reading.temperatureC !== null && (reading.temperatureC > device.maxTemp || reading.temperatureC < device.minTemp)) {
    breaches.push(`Temperature ${reading.temperatureC}°C outside ${device.minTemp}–${device.maxTemp}°C`);
  }
  if (reading.humidityPct !== null && (reading.humidityPct > device.maxHumidity || reading.humidityPct < device.minHumidity)) {
    breaches.push(`Humidity ${reading.humidityPct}% outside ${device.minHumidity}–${device.maxHumidity}%`);
  }
  if (reading.ammoniaPpm !== null && reading.ammoniaPpm > device.maxAmmoniaPpm) {
    breaches.push(`Ammonia ${reading.ammoniaPpm} ppm exceeds ${device.maxAmmoniaPpm} ppm`);
  }
  if (reading.waterDoMgL !== null && reading.waterDoMgL < device.minWaterDo) {
    breaches.push(`Dissolved Oxygen ${reading.waterDoMgL} mg/L below ${device.minWaterDo} mg/L`);
  }

  if (breaches.length > 0) {
    const label = dataSource === 'simulator' ? ' (Simulator)' : '';
    const [alert] = await db
      .insert(alerts)
      .values({
        companyId: device.companyId,
        farmId: device.farmId,
        locationId: device.locationId,
        deviceId: device.id,
        category: 'Environmental',
        severity: 'Critical',
        title: `${device.name} Threshold Alert${label}`,
        message: breaches.join(' · '),
        status: 'Active',
        dataSource,
      })
      .returning();
    broadcast(device.companyId, 'alert:created', { alert });
  }
}
