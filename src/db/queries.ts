import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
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
} from './schema.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`DB error in ${context}:`, error);
  throw new Error(`Operation failed (${context}). Please try again.`, { cause: error });
}

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const [updated] = await db
        .update(users)
        .set({ email, updatedAt: new Date() })
        .where(eq(users.uid, uid))
        .returning();
      return updated;
    }

    const [firstCompany] = await db.select().from(companies).limit(1);
    const companyFarms = firstCompany
      ? await db.select({ id: farms.id }).from(farms).where(eq(farms.companyId, firstCompany.id))
      : [];

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || email.split('@')[0] || 'Farma User',
        role: 'COMPANY_OWNER',
        companyId: firstCompany?.id ?? null,
        assignedFarmIds: companyFarms.map((f) => f.id),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    return created;
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function logAudit(
  companyId: number,
  userEmail: string,
  action: string,
  entityType: string,
  entityId: string | number,
  details: Record<string, unknown> = {},
  userId?: number,
) {
  try {
    await db.insert(auditLogs).values({
      companyId,
      userId,
      userEmail,
      action,
      entityType,
      entityId: String(entityId),
      details,
    });
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

export async function getCompanyPermissions(companyId: number, role: string) {
  try {
    return await db
      .select()
      .from(rolePermissions)
      .where(and(eq(rolePermissions.companyId, companyId), eq(rolePermissions.role, role)));
  } catch (error) {
    wrapDbError('getCompanyPermissions', error);
  }
}

export async function getOverviewData(companyId: number, farmId?: number) {
  try {
    const farmCond = farmId ? eq(farms.id, farmId) : eq(farms.companyId, companyId);
    const animalCond = farmId
      ? and(eq(animalRecords.companyId, companyId), eq(animalRecords.farmId, farmId))
      : eq(animalRecords.companyId, companyId);
    const batchCond = farmId
      ? and(eq(animalBatches.companyId, companyId), eq(animalBatches.farmId, farmId))
      : eq(animalBatches.companyId, companyId);
    const finCond = farmId
      ? and(eq(financialTransactions.companyId, companyId), eq(financialTransactions.farmId, farmId))
      : eq(financialTransactions.companyId, companyId);
    const alertCond = farmId
      ? and(eq(alerts.companyId, companyId), eq(alerts.farmId, farmId), eq(alerts.status, 'Active'))
      : and(eq(alerts.companyId, companyId), eq(alerts.status, 'Active'));

    const [
      companyFarms,
      animals,
      batches,
      allSpecies,
      feeds,
      activeAlertsList,
      finRows,
      prodRows,
      devices,
      recentAudits,
    ] = await Promise.all([
      db.select().from(farms).where(and(eq(farms.companyId, companyId), farmCond)),
      db.select().from(animalRecords).where(animalCond),
      db.select().from(animalBatches).where(batchCond),
      db.select().from(species),
      db.select().from(feedTypes).where(eq(feedTypes.companyId, companyId)),
      db.select().from(alerts).where(alertCond).orderBy(desc(alerts.createdAt)).limit(10),
      db.select().from(financialTransactions).where(finCond).orderBy(desc(financialTransactions.txDate)),
      db
        .select()
        .from(productionRecords)
        .where(
          farmId
            ? and(eq(productionRecords.companyId, companyId), eq(productionRecords.farmId, farmId))
            : eq(productionRecords.companyId, companyId),
        )
        .orderBy(productionRecords.recordedDate),
      db
        .select()
        .from(sensorDevices)
        .where(
          farmId
            ? and(eq(sensorDevices.companyId, companyId), eq(sensorDevices.farmId, farmId))
            : eq(sensorDevices.companyId, companyId),
        ),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.companyId, companyId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(8),
    ]);

    const speciesLookup = new Map(allSpecies.map((s) => [s.id, s]));

    let totalLivestock = animals.length;
    let healthyCount = animals.filter((a) => a.healthStatus === 'Healthy' || a.healthStatus === 'Recovered').length;
    let treatmentCount = animals.filter((a) =>
      ['Under Treatment', 'Sick', 'Quarantine', 'Observation'].includes(a.healthStatus),
    ).length;

    for (const b of batches) {
      totalLivestock += b.currentPopulation;
      if (b.healthStatus === 'Healthy' || b.healthStatus === 'Recovered') {
        healthyCount += b.currentPopulation;
      } else {
        treatmentCount += b.currentPopulation;
      }
    }

    const totalFeedKg = feeds.reduce((sum, f) => sum + f.stockKg, 0);
    const totalRevenue = finRows
      .filter((t) => t.txType === 'Revenue')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalExpenses = finRows
      .filter((t) => t.txType === 'Expense')
      .reduce((sum, t) => sum + t.amount, 0);

    // Latest production metrics
    const milkToday = prodRows
      .filter((p) => p.metricType === 'Milk')
      .slice(-1)
      .reduce((s, p) => s + p.quantity, 0);
    const eggsToday = prodRows
      .filter((p) => p.metricType === 'Eggs')
      .slice(-1)
      .reduce((s, p) => s + p.quantity, 0);

    // Production trend grouped by date
    const trendMap = new Map<string, { date: string; milkLiters: number; eggsCount: number; weightGainKg: number }>();
    for (const r of prodRows) {
      const existing = trendMap.get(r.recordedDate) ?? {
        date: r.recordedDate,
        milkLiters: 0,
        eggsCount: 0,
        weightGainKg: 0,
      };
      if (r.metricType === 'Milk') existing.milkLiters += r.quantity;
      if (r.metricType === 'Eggs') existing.eggsCount += r.quantity;
      if (r.metricType === 'Weight Gain' || r.metricType === 'Meat Harvest') existing.weightGainKg += r.quantity;
      trendMap.set(r.recordedDate, existing);
    }

    // Species population breakdown
    const popBySpeciesMap = new Map<string, { species: string; count: number; mode: string }>();
    for (const a of animals) {
      const sp = speciesLookup.get(a.speciesId);
      const name = sp?.name ?? 'Other';
      const cur = popBySpeciesMap.get(name) ?? { species: name, count: 0, mode: 'Individual' };
      cur.count += 1;
      popBySpeciesMap.set(name, cur);
    }
    for (const b of batches) {
      const sp = speciesLookup.get(b.speciesId);
      const name = sp?.name ?? 'Other';
      const cur = popBySpeciesMap.get(name) ?? { species: name, count: 0, mode: 'Group' };
      cur.count += b.currentPopulation;
      popBySpeciesMap.set(name, cur);
    }

    // Health distribution
    const healthDistMap = new Map<string, number>();
    for (const a of animals) {
      healthDistMap.set(a.healthStatus, (healthDistMap.get(a.healthStatus) ?? 0) + 1);
    }
    for (const b of batches) {
      healthDistMap.set(b.healthStatus, (healthDistMap.get(b.healthStatus) ?? 0) + b.currentPopulation);
    }

    // Farm comparison
    const allFarmsInCompany = await db.select().from(farms).where(eq(farms.companyId, companyId));
    const allAnimalsInCompany = await db.select().from(animalRecords).where(eq(animalRecords.companyId, companyId));
    const allBatchesInCompany = await db.select().from(animalBatches).where(eq(animalBatches.companyId, companyId));
    const allFinInCompany = await db.select().from(financialTransactions).where(eq(financialTransactions.companyId, companyId));

    const farmComparison = allFarmsInCompany.map((f) => {
      const fAnimals = allAnimalsInCompany.filter((a) => a.farmId === f.id).length;
      const fBatches = allBatchesInCompany
        .filter((b) => b.farmId === f.id)
        .reduce((s, b) => s + b.currentPopulation, 0);
      const fRev = allFinInCompany
        .filter((t) => t.farmId === f.id && t.txType === 'Revenue')
        .reduce((s, t) => s + t.amount, 0);
      const fExp = allFinInCompany
        .filter((t) => t.farmId === f.id && t.txType === 'Expense')
        .reduce((s, t) => s + t.amount, 0);
      return {
        farmId: f.id,
        farmName: f.name,
        code: f.code,
        population: fAnimals + fBatches,
        revenue: fRev,
        expenses: fExp,
      };
    });

    // Latest sensor readings per device
    const latestReadings = [];
    for (const dev of devices) {
      const [latest] = await db
        .select()
        .from(sensorReadings)
        .where(eq(sensorReadings.deviceId, dev.id))
        .orderBy(desc(sensorReadings.recordedAt))
        .limit(1);
      latestReadings.push({ device: dev, reading: latest ?? null });
    }

    return {
      kpis: {
        totalLivestock,
        healthyCount,
        treatmentCount,
        milkToday,
        eggsToday,
        totalFeedKg,
        activeAlertsCount: activeAlertsList.length,
        totalRevenue,
        totalExpenses,
        netProfit: totalRevenue - totalExpenses,
        farmsCount: companyFarms.length,
      },
      productionTrend: Array.from(trendMap.values()),
      populationBySpecies: Array.from(popBySpeciesMap.values()),
      healthDistribution: Array.from(healthDistMap.entries()).map(([status, count]) => ({ status, count })),
      farmComparison,
      activeAlerts: activeAlertsList,
      environmentalWidgets: latestReadings,
      recentActivities: recentAudits,
    };
  } catch (error) {
    wrapDbError('getOverviewData', error);
  }
}

export async function listLivestock(
  companyId: number,
  filters: {
    mode?: 'individual' | 'batch';
    farmId?: number;
    speciesId?: number;
    healthStatus?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  },
) {
  try {
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25));
    const offset = (page - 1) * pageSize;

    const allSpecies = await db.select().from(species);
    const allBreeds = await db.select().from(breeds);
    const allLocations = await db.select().from(locations).where(eq(locations.companyId, companyId));
    const allFarms = await db.select().from(farms).where(eq(farms.companyId, companyId));

    if (filters.mode === 'batch') {
      const conds = [eq(animalBatches.companyId, companyId)];
      if (filters.farmId) conds.push(eq(animalBatches.farmId, filters.farmId));
      if (filters.speciesId) conds.push(eq(animalBatches.speciesId, filters.speciesId));
      if (filters.healthStatus) conds.push(eq(animalBatches.healthStatus, filters.healthStatus));
      if (filters.search) {
        conds.push(
          or(
            ilike(animalBatches.name, `%${filters.search}%`),
            ilike(animalBatches.batchCode, `%${filters.search}%`),
            ilike(animalBatches.qrCode, `%${filters.search}%`),
          )!,
        );
      }

      const rows = await db
        .select()
        .from(animalBatches)
        .where(and(...conds))
        .orderBy(desc(animalBatches.createdAt))
        .limit(pageSize)
        .offset(offset);

      const [{ total }] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(animalBatches)
        .where(and(...conds));

      return { items: rows, total, page, pageSize, species: allSpecies, breeds: allBreeds, locations: allLocations, farms: allFarms };
    }

    const conds = [eq(animalRecords.companyId, companyId)];
    if (filters.farmId) conds.push(eq(animalRecords.farmId, filters.farmId));
    if (filters.speciesId) conds.push(eq(animalRecords.speciesId, filters.speciesId));
    if (filters.healthStatus) conds.push(eq(animalRecords.healthStatus, filters.healthStatus));
    if (filters.search) {
      conds.push(
        or(
          ilike(animalRecords.name, `%${filters.search}%`),
          ilike(animalRecords.tagCode, `%${filters.search}%`),
          ilike(animalRecords.qrCode, `%${filters.search}%`),
          ilike(animalRecords.rfidCode, `%${filters.search}%`),
        )!,
      );
    }

    const rows = await db
      .select()
      .from(animalRecords)
      .where(and(...conds))
      .orderBy(desc(animalRecords.createdAt))
      .limit(pageSize)
      .offset(offset);

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(animalRecords)
      .where(and(...conds));

    return { items: rows, total, page, pageSize, species: allSpecies, breeds: allBreeds, locations: allLocations, farms: allFarms };
  } catch (error) {
    wrapDbError('listLivestock', error);
  }
}

export async function lookupByQrCode(companyId: number, code: string) {
  try {
    const clean = code.trim();
    const [animal] = await db
      .select()
      .from(animalRecords)
      .where(
        and(
          eq(animalRecords.companyId, companyId),
          or(eq(animalRecords.qrCode, clean), eq(animalRecords.tagCode, clean), eq(animalRecords.rfidCode, clean)),
        ),
      )
      .limit(1);

    if (animal) {
      const [weights, health, transfers, feedings, productions] = await Promise.all([
        db.select().from(weightHistory).where(eq(weightHistory.animalId, animal.id)).orderBy(desc(weightHistory.recordedDate)),
        db.select().from(healthRecords).where(eq(healthRecords.animalId, animal.id)).orderBy(desc(healthRecords.recordedDate)),
        db.select().from(animalTransfers).where(eq(animalTransfers.animalId, animal.id)).orderBy(desc(animalTransfers.transferDate)),
        db.select().from(feedingRecords).where(eq(feedingRecords.animalId, animal.id)).orderBy(desc(feedingRecords.feedingDate)).limit(10),
        db.select().from(productionRecords).where(eq(productionRecords.animalId, animal.id)).orderBy(desc(productionRecords.recordedDate)).limit(10),
      ]);
      return { type: 'individual', record: animal, weights, health, transfers, feedings, productions };
    }

    const [batch] = await db
      .select()
      .from(animalBatches)
      .where(
        and(
          eq(animalBatches.companyId, companyId),
          or(eq(animalBatches.qrCode, clean), eq(animalBatches.batchCode, clean)),
        ),
      )
      .limit(1);

    if (batch) {
      const [health, transfers, feedings, productions] = await Promise.all([
        db.select().from(healthRecords).where(eq(healthRecords.batchId, batch.id)).orderBy(desc(healthRecords.recordedDate)),
        db.select().from(animalTransfers).where(eq(animalTransfers.batchId, batch.id)).orderBy(desc(animalTransfers.transferDate)),
        db.select().from(feedingRecords).where(eq(feedingRecords.batchId, batch.id)).orderBy(desc(feedingRecords.feedingDate)).limit(10),
        db.select().from(productionRecords).where(eq(productionRecords.batchId, batch.id)).orderBy(desc(productionRecords.recordedDate)).limit(10),
      ]);
      return { type: 'batch', record: batch, weights: [], health, transfers, feedings, productions };
    }

    return null;
  } catch (error) {
    wrapDbError('lookupByQrCode', error);
  }
}

export async function getProductionAnalytics(companyId: number, farmId?: number, periodDays = 30) {
  try {
    const startDate = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const prodCond = farmId
      ? and(eq(productionRecords.companyId, companyId), eq(productionRecords.farmId, farmId), gte(productionRecords.recordedDate, startDate))
      : and(eq(productionRecords.companyId, companyId), gte(productionRecords.recordedDate, startDate));
    const feedCond = farmId
      ? and(eq(feedingRecords.companyId, companyId), eq(feedingRecords.farmId, farmId), gte(feedingRecords.feedingDate, startDate))
      : and(eq(feedingRecords.companyId, companyId), gte(feedingRecords.feedingDate, startDate));
    const batchCond = farmId
      ? and(eq(animalBatches.companyId, companyId), eq(animalBatches.farmId, farmId))
      : eq(animalBatches.companyId, companyId);

    const [prodRows, feedRows, batches, weights, allSpecies] = await Promise.all([
      db.select().from(productionRecords).where(prodCond).orderBy(productionRecords.recordedDate),
      db.select().from(feedingRecords).where(feedCond),
      db.select().from(animalBatches).where(batchCond),
      db.select().from(weightHistory).where(eq(weightHistory.companyId, companyId)).orderBy(weightHistory.recordedDate),
      db.select().from(species),
    ]);

    const totalFeedKg = feedRows.reduce((s, r) => s + r.quantityKg, 0);
    const totalFeedCost = feedRows.reduce((s, r) => s + r.costAmount, 0);

    const totalWeightGainKg = prodRows
      .filter((r) => r.metricType === 'Weight Gain' || r.metricType === 'Meat Harvest')
      .reduce((s, r) => s + r.quantity, 0);

    const totalInitialPop = batches.reduce((s, b) => s + b.initialPopulation, 0);
    const totalDeaths = batches.reduce((s, b) => s + b.mortalityCount, 0);

    // Exact formulas from spec:
    // FCR = Total Feed Consumed / Total Weight Gain
    const fcr = totalWeightGainKg > 0 ? Number((totalFeedKg / totalWeightGainKg).toFixed(2)) : 0;
    // Mortality Rate = Deaths / Initial Population * 100%
    const mortalityRatePct = totalInitialPop > 0 ? Number(((totalDeaths / totalInitialPop) * 100).toFixed(2)) : 0;

    // ADG across weight history samples
    let avgAdgKg = 0;
    const byAnimal = new Map<number, typeof weights>();
    for (const w of weights) {
      if (!w.animalId) continue;
      const arr = byAnimal.get(w.animalId) ?? [];
      arr.push(w);
      byAnimal.set(w.animalId, arr);
    }
    const adgSamples: number[] = [];
    for (const arr of byAnimal.values()) {
      if (arr.length >= 2) {
        const first = arr[0];
        const last = arr[arr.length - 1];
        const days = Math.max(1, (new Date(last.recordedDate).getTime() - new Date(first.recordedDate).getTime()) / 86400000);
        adgSamples.push((last.weightKg - first.weightKg) / days);
      }
    }
    if (adgSamples.length > 0) {
      avgAdgKg = Number((adgSamples.reduce((a, b) => a + b, 0) / adgSamples.length).toFixed(2));
    }

    // Layer Production Rate = Actual Eggs / (Current Layer Population * Days) * 100%
    const layerSpecies = allSpecies.find((s) => s.slug === 'poultry_layer');
    const layerPop = batches
      .filter((b) => b.speciesId === layerSpecies?.id)
      .reduce((s, b) => s + b.currentPopulation, 0);
    const eggRows = prodRows.filter((p) => p.metricType === 'Eggs');
    const uniqueEggDays = Math.max(1, new Set(eggRows.map((e) => e.recordedDate)).size);
    const totalEggs = eggRows.reduce((s, e) => s + e.quantity, 0);
    const layerProductionRatePct =
      layerPop > 0 ? Number(((totalEggs / (layerPop * uniqueEggDays)) * 100).toFixed(1)) : 0;

    return {
      periodDays,
      kpis: {
        fcr,
        avgAdgKg,
        mortalityRatePct,
        layerProductionRatePct,
        totalFeedKg,
        totalFeedCost,
        totalWeightGainKg,
        totalEggs,
        totalMilkLiters: prodRows.filter((p) => p.metricType === 'Milk').reduce((s, p) => s + p.quantity, 0),
      },
      records: prodRows,
      species: allSpecies,
    };
  } catch (error) {
    wrapDbError('getProductionAnalytics', error);
  }
}

export async function getReportData(
  companyId: number,
  filters: { reportType: string; farmId?: number; speciesId?: number; startDate?: string; endDate?: string },
) {
  try {
    const start = filters.startDate || '2020-01-01';
    const end = filters.endDate || '2099-12-31';

    switch (filters.reportType) {
      case 'population': {
        const condsA = [eq(animalRecords.companyId, companyId)];
        const condsB = [eq(animalBatches.companyId, companyId)];
        if (filters.farmId) {
          condsA.push(eq(animalRecords.farmId, filters.farmId));
          condsB.push(eq(animalBatches.farmId, filters.farmId));
        }
        if (filters.speciesId) {
          condsA.push(eq(animalRecords.speciesId, filters.speciesId));
          condsB.push(eq(animalBatches.speciesId, filters.speciesId));
        }
        const [ind, bat] = await Promise.all([
          db.select().from(animalRecords).where(and(...condsA)),
          db.select().from(animalBatches).where(and(...condsB)),
        ]);
        return {
          title: 'Livestock Population Report',
          containsSimulatedData: false,
          rows: [
            ...ind.map((a) => ({
              Code: a.tagCode,
              Name: a.name,
              Mode: 'Individual',
              Population: 1,
              WeightKg: a.currentWeightKg,
              Health: a.healthStatus,
              Status: a.productionStatus,
            })),
            ...bat.map((b) => ({
              Code: b.batchCode,
              Name: b.name,
              Mode: 'Group/Batch',
              Population: b.currentPopulation,
              WeightKg: b.averageWeightKg,
              Health: b.healthStatus,
              Status: b.cycleStage,
            })),
          ],
        };
      }
      case 'health': {
        const conds = [
          eq(healthRecords.companyId, companyId),
          gte(healthRecords.recordedDate, start),
          lte(healthRecords.recordedDate, end),
        ];
        if (filters.farmId) conds.push(eq(healthRecords.farmId, filters.farmId));
        const rows = await db.select().from(healthRecords).where(and(...conds)).orderBy(desc(healthRecords.recordedDate));
        return {
          title: 'Animal Health & Veterinary Report',
          containsSimulatedData: false,
          rows: rows.map((r) => ({
            Date: r.recordedDate,
            Type: r.recordType,
            Severity: r.severity,
            Medication: r.medicationName || '-',
            Dosage: r.dosage || '-',
            WithdrawalEnd: r.withdrawalEndDate || 'None',
            Veterinarian: r.veterinarianName,
            Status: r.status,
          })),
        };
      }
      case 'financial': {
        const conds = [
          eq(financialTransactions.companyId, companyId),
          gte(financialTransactions.txDate, start),
          lte(financialTransactions.txDate, end),
        ];
        if (filters.farmId) conds.push(eq(financialTransactions.farmId, filters.farmId));
        const rows = await db.select().from(financialTransactions).where(and(...conds)).orderBy(desc(financialTransactions.txDate));
        return {
          title: 'Financial Performance Report',
          containsSimulatedData: false,
          rows: rows.map((r) => ({
            Date: r.txDate,
            Type: r.txType,
            Category: r.category,
            Amount: r.amount,
            Currency: r.currency,
            Reference: r.referenceCode || '-',
            Description: r.description,
          })),
        };
      }
      case 'iot': {
        const rows = await db
          .select({
            deviceCode: sensorDevices.deviceCode,
            deviceName: sensorDevices.name,
            temperatureC: sensorReadings.temperatureC,
            humidityPct: sensorReadings.humidityPct,
            ammoniaPpm: sensorReadings.ammoniaPpm,
            waterPh: sensorReadings.waterPh,
            waterDoMgL: sensorReadings.waterDoMgL,
            dataSource: sensorReadings.dataSource,
            recordedAt: sensorReadings.recordedAt,
          })
          .from(sensorReadings)
          .innerJoin(sensorDevices, eq(sensorReadings.deviceId, sensorDevices.id))
          .where(eq(sensorReadings.companyId, companyId))
          .orderBy(desc(sensorReadings.recordedAt))
          .limit(100);
        return {
          title: 'IoT Environmental History Report',
          containsSimulatedData: rows.some((r) => r.dataSource === 'simulator'),
          rows: rows.map((r) => ({
            Timestamp: r.recordedAt.toISOString(),
            Device: `${r.deviceCode} (${r.deviceName})`,
            TempC: r.temperatureC ?? '-',
            HumidityPct: r.humidityPct ?? '-',
            AmmoniaPpm: r.ammoniaPpm ?? '-',
            WaterPH: r.waterPh ?? '-',
            WaterDO: r.waterDoMgL ?? '-',
            DataSource: r.dataSource === 'simulator' ? 'SIMULATED' : 'HARDWARE_API',
          })),
        };
      }
      default: {
        const conds = [
          eq(productionRecords.companyId, companyId),
          gte(productionRecords.recordedDate, start),
          lte(productionRecords.recordedDate, end),
        ];
        if (filters.farmId) conds.push(eq(productionRecords.farmId, filters.farmId));
        if (filters.speciesId) conds.push(eq(productionRecords.speciesId, filters.speciesId));
        const rows = await db.select().from(productionRecords).where(and(...conds)).orderBy(desc(productionRecords.recordedDate));
        return {
          title: 'Production & Harvest Report',
          containsSimulatedData: false,
          rows: rows.map((r) => ({
            Date: r.recordedDate,
            Metric: r.metricType,
            Quantity: r.quantity,
            Unit: r.unit,
            Grade: r.qualityGrade || '-',
            Mortality: r.mortalityCount,
            RecordedBy: r.recordedBy,
          })),
        };
      }
    }
  } catch (error) {
    wrapDbError('getReportData', error);
  }
}
