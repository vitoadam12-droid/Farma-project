import { count, eq } from 'drizzle-orm';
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
import { MODULES, ROLES, getDefaultPermissionsForRole } from '../lib/rbac.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(uid?: string, email?: string, displayName?: string): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;

  if (uid && email) {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length === 0) {
      const [{ value: userCount }] = await db.select({ value: count() }).from(users);
      const [primaryCompany] = await db.select().from(companies).limit(1);
      const companyFarms = primaryCompany
        ? await db.select({ id: farms.id }).from(farms).where(eq(farms.companyId, primaryCompany.id))
        : [];

      const assignedRole = userCount === 0 ? 'SUPER_ADMIN' : 'COMPANY_OWNER';
      await db
        .insert(users)
        .values({
          uid,
          email,
          displayName: displayName || email.split('@')[0] || 'Farma User',
          role: assignedRole,
          companyId: primaryCompany?.id ?? null,
          assignedFarmIds: companyFarms.map((f) => f.id),
          active: true,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, displayName: displayName || email.split('@')[0] || 'Farma User', updatedAt: new Date() },
        });
    }
  }
}

async function runSeed(): Promise<void> {
  const [{ value: companyCount }] = await db.select({ value: count() }).from(companies);
  if (companyCount > 0) {
    return;
  }

  console.log('Seeding FARMA enterprise database...');

  // 1. Seed All Livestock Species & Breeds
  const speciesSeeds = [
    {
      slug: 'cattle_dairy',
      name: 'Dairy Cattle',
      categoryGroup: 'Ruminant',
      managementMode: 'Individual',
      moduleConfig: {
        metrics: ['Daily Milk Yield (L)', 'Milk Fat %', 'Lactation Cycle', 'Body Condition Score'],
        fields: [
          { key: 'dailyMilkLiters', label: 'Daily Milk Yield (L)', type: 'number' },
          { key: 'lactationNumber', label: 'Lactation #', type: 'number' },
          { key: 'milkingParlor', label: 'Milking Parlor', type: 'text' },
        ],
      },
      breeds: [
        { name: 'Friesian Holstein', origin: 'Netherlands / Indonesia', traits: 'High milk yield 22-32L/day' },
        { name: 'Jersey', origin: 'United Kingdom', traits: 'High butterfat 4.8% dairy' },
      ],
    },
    {
      slug: 'cattle_beef',
      name: 'Beef Cattle',
      categoryGroup: 'Ruminant',
      managementMode: 'Individual',
      moduleConfig: {
        metrics: ['ADG (kg/day)', 'Carcass Grade', 'Fattening Stage'],
        fields: [
          { key: 'fatteningStage', label: 'Fattening Stage', type: 'text' },
          { key: 'targetSlaughterKg', label: 'Target Weight (kg)', type: 'number' },
        ],
      },
      breeds: [
        { name: 'Limousin', origin: 'France', traits: 'High lean meat yield & rapid ADG' },
        { name: 'Ongole (PO)', origin: 'Indonesia', traits: 'Tropical heat tolerance' },
        { name: 'Brahman', origin: 'India / Tropical', traits: 'Hardy tropical beef breed' },
      ],
    },
    {
      slug: 'goat',
      name: 'Goat',
      categoryGroup: 'Ruminant',
      managementMode: 'Individual',
      moduleConfig: {
        metrics: ['Milk Yield (L/day)', 'Kidding Rate', 'ADG (g/day)'],
        fields: [
          { key: 'purpose', label: 'Primary Purpose (Dairy/Meat)', type: 'text' },
          { key: 'dailyMilkLiters', label: 'Daily Milk (L)', type: 'number' },
        ],
      },
      breeds: [
        { name: 'Peranakan Etawa (PE)', origin: 'Indonesia', traits: 'Dual-purpose dairy & meat' },
        { name: 'Boer', origin: 'South Africa', traits: 'Fast-growing meat goat' },
        { name: 'Kacang', origin: 'Indonesia', traits: 'High prolificacy native breed' },
      ],
    },
    {
      slug: 'sheep',
      name: 'Sheep',
      categoryGroup: 'Ruminant',
      managementMode: 'Individual',
      moduleConfig: {
        metrics: ['Lambing Rate', 'ADG (g/day)', 'Fleece / Meat Grade'],
        fields: [
          { key: 'fleeceWeightKg', label: 'Last Shear / Fleece (kg)', type: 'number' },
          { key: 'hornClass', label: 'Classification / Grade', type: 'text' },
        ],
      },
      breeds: [
        { name: 'Domba Garut', origin: 'West Java', traits: 'Robust meat & prized genetics' },
        { name: 'Texel', origin: 'Netherlands', traits: 'Heavy muscling meat sheep' },
        { name: 'Merino', origin: 'Australia', traits: 'Fine wool production' },
      ],
    },
    {
      slug: 'poultry_broiler',
      name: 'Poultry (Broiler)',
      categoryGroup: 'Avian',
      managementMode: 'Group',
      moduleConfig: {
        metrics: ['FCR', 'Mortality %', 'Avg Body Weight (g)', 'Livability %'],
        fields: [
          { key: 'housingSystem', label: 'House System (Closed/Open)', type: 'text' },
          { key: 'targetHarvestDay', label: 'Target Harvest Age (Days)', type: 'number' },
        ],
      },
      breeds: [
        { name: 'Cobb 500', origin: 'Commercial', traits: 'Efficient FCR 1.48 at 35 days' },
        { name: 'Ross 308', origin: 'Commercial', traits: 'Consistent uniform breast yield' },
      ],
    },
    {
      slug: 'poultry_layer',
      name: 'Poultry (Layer)',
      categoryGroup: 'Avian',
      managementMode: 'Group',
      moduleConfig: {
        metrics: ['Hen-Day Production %', 'Egg Mass (g)', 'Shell Grade A %', 'FCR/kg Egg'],
        fields: [
          { key: 'henDayPct', label: 'Hen-Day Rate (%)', type: 'number' },
          { key: 'lightingHours', label: 'Photoperiod (hrs/day)', type: 'number' },
        ],
      },
      breeds: [
        { name: 'Isa Brown', origin: 'Commercial', traits: '300+ brown eggs per laying cycle' },
        { name: 'Lohmann Brown', origin: 'Germany', traits: 'Strong shell quality & persistence' },
      ],
    },
    {
      slug: 'duck',
      name: 'Duck',
      categoryGroup: 'Avian',
      managementMode: 'Group',
      moduleConfig: {
        metrics: ['Egg Production %', 'Body Weight (kg)', 'Mortality %'],
        fields: [
          { key: 'duckPurpose', label: 'Flock Type (Layer/Meat)', type: 'text' },
          { key: 'dailyEggYieldPct', label: 'Daily Laying Rate (%)', type: 'number' },
        ],
      },
      breeds: [
        { name: 'Bebek Mojosari', origin: 'East Java', traits: 'High egg productivity' },
        { name: 'Peking Duck', origin: 'Commercial', traits: 'Fast meat finishing (42 days)' },
      ],
    },
    {
      slug: 'pig',
      name: 'Pig',
      categoryGroup: 'Swine',
      managementMode: 'Group',
      moduleConfig: {
        metrics: ['Farrowing Rate %', 'Piglets Born Alive', 'Weaning Weight (kg)', 'FCR'],
        fields: [
          { key: 'swineStage', label: 'Stage (Farrowing/Nursery/Finisher)', type: 'text' },
          { key: 'sowCount', label: 'Active Sows / Pens', type: 'number' },
        ],
      },
      breeds: [
        { name: 'Landrace', origin: 'Denmark', traits: 'High maternal & litter performance' },
        { name: 'Duroc', origin: 'USA', traits: 'Fast finisher ADG & marbling' },
      ],
    },
    {
      slug: 'rabbit',
      name: 'Rabbit',
      categoryGroup: 'Lagomorph',
      managementMode: 'Individual',
      moduleConfig: {
        metrics: ['Kindling Interval', 'Litter Size', 'Feed Efficiency'],
        fields: [
          { key: 'cageRow', label: 'Hutch / Cage Row', type: 'text' },
          { key: 'lastLitterSize', label: 'Last Litter Count', type: 'number' },
        ],
      },
      breeds: [
        { name: 'New Zealand White', origin: 'Commercial', traits: 'Standard commercial meat breed' },
        { name: 'Hyplus', origin: 'France', traits: 'High prolificacy & rapid kit growth' },
      ],
    },
    {
      slug: 'horse',
      name: 'Horse',
      categoryGroup: 'Equine',
      managementMode: 'Individual',
      moduleConfig: {
        metrics: ['Activity / Training Hours', 'Hoof Care Schedule', 'Body Weight (kg)'],
        fields: [
          { key: 'discipline', label: 'Activity / Discipline', type: 'text' },
          { key: 'lastFarrierDate', label: 'Last Farrier / Hoof Care', type: 'text' },
        ],
      },
      breeds: [
        { name: 'Sandel (Sandalwood)', origin: 'Sumba, Indonesia', traits: 'Endurance & agile riding pony' },
        { name: 'Warmblood Cross', origin: 'Sport', traits: 'Equestrian & breeding stock' },
      ],
    },
    {
      slug: 'aquaculture_fish',
      name: 'Aquaculture (Fish)',
      categoryGroup: 'Aquaculture',
      managementMode: 'Group',
      moduleConfig: {
        metrics: ['Stocking Density (fish/m3)', 'Water DO (mg/L)', 'pH', 'FCR', 'Survival Rate %'],
        fields: [
          { key: 'stockingDensity', label: 'Stocking Density (/m3)', type: 'number' },
          { key: 'waterSalinityPpt', label: 'Salinity (ppt)', type: 'number' },
        ],
      },
      breeds: [
        { name: 'Nila Merah (Red Tilapia)', origin: 'Indonesia', traits: 'Fast pond & biofloc growth' },
        { name: 'Patin (Pangasius)', origin: 'Southeast Asia', traits: 'High-density freshwater fillet' },
      ],
    },
    {
      slug: 'aquaculture_shrimp',
      name: 'Aquaculture (Shrimp)',
      categoryGroup: 'Aquaculture',
      managementMode: 'Group',
      moduleConfig: {
        metrics: ['Stocking Density (PL/m2)', 'DO (mg/L)', 'Salinity (ppt)', 'ABW (g)', 'SR %'],
        fields: [
          { key: 'stockingDensity', label: 'Density (PL/m2)', type: 'number' },
          { key: 'waterSalinityPpt', label: 'Salinity (ppt)', type: 'number' },
          { key: 'docDays', label: 'Days of Culture (DOC)', type: 'number' },
        ],
      },
      breeds: [
        { name: 'Litopenaeus vannamei', origin: 'SPF Line', traits: 'High survival & intensive HDPE pond' },
      ],
    },
  ];

  const speciesMap = new Map<string, number>();
  const breedMap = new Map<string, number>();

  for (const sp of speciesSeeds) {
    const [insertedSp] = await db
      .insert(species)
      .values({
        slug: sp.slug,
        name: sp.name,
        categoryGroup: sp.categoryGroup,
        managementMode: sp.managementMode,
        moduleConfig: sp.moduleConfig,
        isCustom: false,
      })
      .returning();
    speciesMap.set(sp.slug, insertedSp.id);

    for (const br of sp.breeds) {
      const [insertedBr] = await db
        .insert(breeds)
        .values({
          speciesId: insertedSp.id,
          name: br.name,
          origin: br.origin,
          traits: br.traits,
        })
        .returning();
      breedMap.set(`${sp.slug}:${br.name}`, insertedBr.id);
    }
  }

  // 2. Companies (Production + Isolated Demo Sandbox)
  const [prodCompany] = await db
    .insert(companies)
    .values({
      name: 'PT Nusantara Agro Livestocks',
      code: 'NAL-ID',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      isDemo: false,
    })
    .returning();

  const [demoCompany] = await db
    .insert(companies)
    .values({
      name: 'Lembah Hijau Demo Group',
      code: 'LHD-DEMO',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      isDemo: true,
    })
    .returning();

  // Seed default RBAC permission matrix for both companies
  for (const comp of [prodCompany, demoCompany]) {
    const permRows = [];
    for (const role of ROLES) {
      const defaults = getDefaultPermissionsForRole(role);
      for (const mod of MODULES) {
        permRows.push({
          companyId: comp.id,
          role,
          module: mod,
          canView: defaults[mod].canView,
          canCreate: defaults[mod].canCreate,
          canEdit: defaults[mod].canEdit,
          canDelete: defaults[mod].canDelete,
          canApprove: defaults[mod].canApprove,
        });
      }
    }
    await db.insert(rolePermissions).values(permRows);
  }

  // 3. Farms, Units, Locations for Production Company
  const [farmPangrango] = await db
    .insert(farms)
    .values({
      companyId: prodCompany.id,
      name: 'Pangrango Highlands Estate',
      code: 'FRM-PNG',
      region: 'Bogor, West Java',
      farmType: 'Dairy, Ruminant & Equine',
      totalAreaHa: 145.5,
      managerName: 'Hendra Wijaya',
      status: 'Active',
    })
    .returning();

  const [farmSubang] = await db
    .insert(farms)
    .values({
      companyId: prodCompany.id,
      name: 'Subang Integrated Poultry & Swine',
      code: 'FRM-SBG',
      region: 'Subang, West Java',
      farmType: 'Poultry, Duck & Swine',
      totalAreaHa: 82.0,
      managerName: 'Siti Rahmawati',
      status: 'Active',
    })
    .returning();

  const [farmKarawang] = await db
    .insert(farms)
    .values({
      companyId: prodCompany.id,
      name: 'Karawang Coastal Aquaculture Park',
      code: 'FRM-KRW',
      region: 'Karawang, West Java',
      farmType: 'Fish & Shrimp Aquaculture',
      totalAreaHa: 64.0,
      managerName: 'Bambang Kusumo',
      status: 'Active',
    })
    .returning();

  // Demo company farm
  const [demoFarm] = await db
    .insert(farms)
    .values({
      companyId: demoCompany.id,
      name: 'Lembah Hijau Training Farm',
      code: 'FRM-DEMO',
      region: 'Malang, East Java',
      farmType: 'Mixed Livestock Training',
      totalAreaHa: 40.0,
      managerName: 'Andi Pratama',
      status: 'Active',
    })
    .returning();

  // Units
  const [unitDairy] = await db
    .insert(farmUnits)
    .values({
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      name: 'Dairy & Beef Sector',
      unitType: 'Ruminant Complex',
      supervisorName: 'Drh. Ratna Sari',
      capacity: 400,
    })
    .returning();

  const [unitSmallRum] = await db
    .insert(farmUnits)
    .values({
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      name: 'Small Ruminant & Equine Wing',
      unitType: 'Breeding & Stables',
      supervisorName: 'Agus Setiawan',
      capacity: 300,
    })
    .returning();

  const [unitPoultry] = await db
    .insert(farmUnits)
    .values({
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      name: 'Closed-House Avian Zone',
      unitType: 'Poultry & Duck Sector',
      supervisorName: 'Rudi Hartono',
      capacity: 35000,
    })
    .returning();

  const [unitSwine] = await db
    .insert(farmUnits)
    .values({
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      name: 'Swine Biosecure Sector',
      unitType: 'Farrow-to-Finish',
      supervisorName: 'Yosef Tarigan',
      capacity: 800,
    })
    .returning();

  const [unitAqua] = await db
    .insert(farmUnits)
    .values({
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      name: 'HDPE Pond Cluster A',
      unitType: 'Intensive Aquaculture',
      supervisorName: 'Dewi Lestari',
      capacity: 250000,
    })
    .returning();

  const [unitDemo] = await db
    .insert(farmUnits)
    .values({
      companyId: demoCompany.id,
      farmId: demoFarm.id,
      name: 'Demo Operations Unit',
      unitType: 'Mixed Livestock',
      supervisorName: 'Andi Pratama',
      capacity: 5000,
    })
    .returning();

  // Locations (Barns, Pens, Ponds, Houses)
  const [barnDairy1] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      farmUnitId: unitDairy.id,
      name: 'Free-Stall Dairy Barn A',
      code: 'PNG-DB-01',
      locationType: 'Barn',
      speciesFocus: 'Dairy Cattle',
      capacity: 120,
      currentOccupancy: 84,
    })
    .returning();

  const [barnBeef1] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      farmUnitId: unitDairy.id,
      name: 'Feedlot Beef Barn B',
      code: 'PNG-BF-02',
      locationType: 'Barn',
      speciesFocus: 'Beef Cattle',
      capacity: 100,
      currentOccupancy: 52,
    })
    .returning();

  const [penGoatSheep] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      farmUnitId: unitSmallRum.id,
      name: 'Elevated Pen C (Goat & Sheep)',
      code: 'PNG-GS-03',
      locationType: 'Pen',
      speciesFocus: 'Goat & Sheep',
      capacity: 200,
      currentOccupancy: 118,
    })
    .returning();

  const [stableEquine] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      farmUnitId: unitSmallRum.id,
      name: 'Equine Stable & Rabbitry D',
      code: 'PNG-EQ-04',
      locationType: 'Barn',
      speciesFocus: 'Horse & Rabbit',
      capacity: 80,
      currentOccupancy: 34,
    })
    .returning();

  const [houseBroiler] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      farmUnitId: unitPoultry.id,
      name: 'Closed House Broiler 01',
      code: 'SBG-CH-01',
      locationType: 'House',
      speciesFocus: 'Poultry (Broiler)',
      capacity: 15000,
      currentOccupancy: 14620,
    })
    .returning();

  const [houseLayer] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      farmUnitId: unitPoultry.id,
      name: 'Layer Battery House 02 & Duck Pen',
      code: 'SBG-LH-02',
      locationType: 'House',
      speciesFocus: 'Poultry (Layer) & Duck',
      capacity: 14000,
      currentOccupancy: 11850,
    })
    .returning();

  const [barnSwine] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      farmUnitId: unitSwine.id,
      name: 'Finisher Swine Barn S1',
      code: 'SBG-SW-01',
      locationType: 'Barn',
      speciesFocus: 'Pig',
      capacity: 400,
      currentOccupancy: 312,
    })
    .returning();

  const [pondShrimp] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      farmUnitId: unitAqua.id,
      name: 'HDPE Shrimp Pond P-01',
      code: 'KRW-SP-01',
      locationType: 'Pond',
      speciesFocus: 'Aquaculture (Shrimp)',
      capacity: 120000,
      currentOccupancy: 114200,
    })
    .returning();

  const [pondFish] = await db
    .insert(locations)
    .values({
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      farmUnitId: unitAqua.id,
      name: 'Biofloc Tilapia Tank T-02',
      code: 'KRW-FT-02',
      locationType: 'Pond',
      speciesFocus: 'Aquaculture (Fish)',
      capacity: 40000,
      currentOccupancy: 36800,
    })
    .returning();

  const [locDemo] = await db
    .insert(locations)
    .values({
      companyId: demoCompany.id,
      farmId: demoFarm.id,
      farmUnitId: unitDemo.id,
      name: 'Demo Barn Alpha',
      code: 'DEM-BN-01',
      locationType: 'Barn',
      speciesFocus: 'Dairy Cattle',
      capacity: 50,
      currentOccupancy: 12,
    })
    .returning();

  // 4. Individual Animals
  const individualSeeds = [
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: barnDairy1.id,
      speciesId: speciesMap.get('cattle_dairy')!,
      breedId: breedMap.get('cattle_dairy:Friesian Holstein')!,
      tagCode: 'ID-FH-1001',
      qrCode: 'FARMA-IND-ID-FH-1001',
      rfidCode: 'RFID-9820004101',
      name: 'Melati 01',
      gender: 'Female',
      dateOfBirth: '2022-04-12',
      origin: 'Bred On-Farm',
      acquisitionDate: '2022-04-12',
      initialWeightKg: 42,
      currentWeightKg: 585,
      healthStatus: 'Healthy',
      reproductiveStatus: 'Confirmed Pregnant',
      productionStatus: 'Lactating',
      speciesAttributes: { dailyMilkLiters: 26.4, lactationNumber: 3, milkingParlor: 'Parlor A-01' },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: barnDairy1.id,
      speciesId: speciesMap.get('cattle_dairy')!,
      breedId: breedMap.get('cattle_dairy:Friesian Holstein')!,
      tagCode: 'ID-FH-1002',
      qrCode: 'FARMA-IND-ID-FH-1002',
      rfidCode: 'RFID-9820004102',
      name: 'Kenanga 02',
      gender: 'Female',
      dateOfBirth: '2023-01-19',
      origin: 'Imported Heifer',
      acquisitionDate: '2024-02-10',
      initialWeightKg: 340,
      currentWeightKg: 540,
      healthStatus: 'Under Treatment',
      reproductiveStatus: 'Open',
      productionStatus: 'Withdrawal Hold',
      speciesAttributes: { dailyMilkLiters: 18.2, lactationNumber: 2, milkingParlor: 'Hospital Bay' },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: barnBeef1.id,
      speciesId: speciesMap.get('cattle_beef')!,
      breedId: breedMap.get('cattle_beef:Limousin')!,
      tagCode: 'ID-LM-2001',
      qrCode: 'FARMA-IND-ID-LM-2001',
      rfidCode: 'RFID-9820005101',
      name: 'Bima Perkasa',
      gender: 'Male',
      dateOfBirth: '2024-03-08',
      origin: 'Purchased Feeder',
      acquisitionDate: '2025-05-01',
      initialWeightKg: 295,
      currentWeightKg: 512,
      healthStatus: 'Healthy',
      reproductiveStatus: 'Breeding Sire',
      productionStatus: 'Finishing',
      speciesAttributes: { fatteningStage: 'Final Finisher', targetSlaughterKg: 650 },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: penGoatSheep.id,
      speciesId: speciesMap.get('goat')!,
      breedId: breedMap.get('goat:Peranakan Etawa (PE)')!,
      tagCode: 'ID-PE-3004',
      qrCode: 'FARMA-IND-ID-PE-3004',
      rfidCode: 'RFID-9820006004',
      name: 'Srikandi PE-04',
      gender: 'Female',
      dateOfBirth: '2024-05-20',
      origin: 'Bred On-Farm',
      acquisitionDate: '2024-05-20',
      initialWeightKg: 3.2,
      currentWeightKg: 48.5,
      healthStatus: 'Healthy',
      reproductiveStatus: 'Lactating Dam',
      productionStatus: 'Milking',
      speciesAttributes: { purpose: 'Dairy', dailyMilkLiters: 2.1 },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: penGoatSheep.id,
      speciesId: speciesMap.get('sheep')!,
      breedId: breedMap.get('sheep:Domba Garut')!,
      tagCode: 'ID-DG-4011',
      qrCode: 'FARMA-IND-ID-DG-4011',
      rfidCode: 'RFID-9820007011',
      name: 'Garut Ram 11',
      gender: 'Male',
      dateOfBirth: '2024-07-02',
      origin: 'Garut Breeder Co-op',
      acquisitionDate: '2025-01-15',
      initialWeightKg: 24,
      currentWeightKg: 64,
      healthStatus: 'Observation',
      reproductiveStatus: 'Active Stud',
      productionStatus: 'Breeding',
      speciesAttributes: { fleeceWeightKg: 2.4, hornClass: 'Grade A Stud' },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: stableEquine.id,
      speciesId: speciesMap.get('horse')!,
      breedId: breedMap.get('horse:Sandel (Sandalwood)')!,
      tagCode: 'ID-EQ-5001',
      qrCode: 'FARMA-IND-ID-EQ-5001',
      rfidCode: 'RFID-9820008001',
      name: 'Surya Sumba',
      gender: 'Male',
      dateOfBirth: '2021-09-14',
      origin: 'Sumba Stud Farm',
      acquisitionDate: '2023-08-11',
      initialWeightKg: 310,
      currentWeightKg: 398,
      healthStatus: 'Healthy',
      reproductiveStatus: 'Gelding',
      productionStatus: 'Patrol & Endurance',
      speciesAttributes: { discipline: 'Estate Patrol & Endurance', lastFarrierDate: '2026-11-22' },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: stableEquine.id,
      speciesId: speciesMap.get('rabbit')!,
      breedId: breedMap.get('rabbit:New Zealand White')!,
      tagCode: 'ID-RB-6009',
      qrCode: 'FARMA-IND-ID-RB-6009',
      rfidCode: 'RFID-9820009009',
      name: 'NZW Doe 09',
      gender: 'Female',
      dateOfBirth: '2025-08-10',
      origin: 'Bred On-Farm',
      acquisitionDate: '2025-08-10',
      initialWeightKg: 0.9,
      currentWeightKg: 4.3,
      healthStatus: 'Healthy',
      reproductiveStatus: 'Nursing',
      productionStatus: 'Breeding Doe',
      speciesAttributes: { cageRow: 'Row B-12', lastLitterSize: 8 },
      createdBy: 'system@farma.id',
    },
    {
      companyId: demoCompany.id,
      farmId: demoFarm.id,
      locationId: locDemo.id,
      speciesId: speciesMap.get('cattle_dairy')!,
      breedId: breedMap.get('cattle_dairy:Jersey')!,
      tagCode: 'DEM-JS-001',
      qrCode: 'FARMA-IND-DEM-JS-001',
      rfidCode: 'RFID-DEMO-001',
      name: 'Demo Jersey 01',
      gender: 'Female',
      dateOfBirth: '2023-05-01',
      origin: 'Demo Herd',
      acquisitionDate: '2024-01-10',
      initialWeightKg: 320,
      currentWeightKg: 430,
      healthStatus: 'Healthy',
      reproductiveStatus: 'Open',
      productionStatus: 'Lactating',
      speciesAttributes: { dailyMilkLiters: 19.5, lactationNumber: 1, milkingParlor: 'Demo Bay' },
      createdBy: 'system@farma.id',
    },
  ];

  const insertedAnimals = await db.insert(animalRecords).values(individualSeeds).returning();
  const cowMelati = insertedAnimals[0];
  const cowKenanga = insertedAnimals[1];
  const bullBima = insertedAnimals[2];

  // Weight history for Melati & Bima
  await db.insert(weightHistory).values([
    { companyId: prodCompany.id, animalId: cowMelati.id, weightKg: 542, recordedDate: '2026-09-15', recordedBy: 'Drh. Ratna Sari', notes: 'Pre-calving check' },
    { companyId: prodCompany.id, animalId: cowMelati.id, weightKg: 568, recordedDate: '2026-10-20', recordedBy: 'Drh. Ratna Sari', notes: 'Mid-lactation' },
    { companyId: prodCompany.id, animalId: cowMelati.id, weightKg: 585, recordedDate: '2026-12-01', recordedBy: 'Drh. Ratna Sari', notes: 'Optimal BCS 3.25' },
    { companyId: prodCompany.id, animalId: bullBima.id, weightKg: 435, recordedDate: '2026-09-15', recordedBy: 'Hendra Wijaya', notes: 'Grower phase' },
    { companyId: prodCompany.id, animalId: bullBima.id, weightKg: 478, recordedDate: '2026-10-20', recordedBy: 'Hendra Wijaya', notes: 'ADG 1.23 kg/day' },
    { companyId: prodCompany.id, animalId: bullBima.id, weightKg: 512, recordedDate: '2026-12-01', recordedBy: 'Hendra Wijaya', notes: 'Strong finisher gain' },
  ]);

  // 5. Group & Batch Livestock
  const batchSeeds = [
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseBroiler.id,
      speciesId: speciesMap.get('poultry_broiler')!,
      breedId: breedMap.get('poultry_broiler:Cobb 500')!,
      batchCode: 'BAT-BRL-2611',
      qrCode: 'FARMA-BAT-BRL-2611',
      name: 'Broiler Cycle 14 — House 01',
      arrivalDate: '2026-11-16',
      initialPopulation: 15000,
      currentPopulation: 14620,
      mortalityCount: 380,
      averageWeightKg: 1.62,
      productionCycle: 'Cycle 2026-Q4',
      cycleStage: 'Finisher (Day 25)',
      healthStatus: 'Healthy',
      status: 'Active',
      speciesAttributes: { housingSystem: 'Closed House Tunnel', targetHarvestDay: 35 },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseLayer.id,
      speciesId: speciesMap.get('poultry_layer')!,
      breedId: breedMap.get('poultry_layer:Isa Brown')!,
      batchCode: 'BAT-LYR-2603',
      qrCode: 'FARMA-BAT-LYR-2603',
      name: 'Layer Flock Isa-B2',
      arrivalDate: '2026-03-04',
      initialPopulation: 10000,
      currentPopulation: 9740,
      mortalityCount: 260,
      averageWeightKg: 1.92,
      productionCycle: 'Week 40 Peak',
      cycleStage: 'Peak Laying',
      healthStatus: 'Healthy',
      status: 'Active',
      speciesAttributes: { henDayPct: 91.4, lightingHours: 16 },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseLayer.id,
      speciesId: speciesMap.get('duck')!,
      breedId: breedMap.get('duck:Bebek Mojosari')!,
      batchCode: 'BAT-DCK-2608',
      qrCode: 'FARMA-BAT-DCK-2608',
      name: 'Mojosari Layer Ducks M1',
      arrivalDate: '2026-08-01',
      initialPopulation: 2200,
      currentPopulation: 2110,
      mortalityCount: 90,
      averageWeightKg: 1.55,
      productionCycle: 'Laying Cycle 1',
      cycleStage: 'Active Laying',
      healthStatus: 'Healthy',
      status: 'Active',
      speciesAttributes: { duckPurpose: 'Layer', dailyEggYieldPct: 78.5 },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: barnSwine.id,
      speciesId: speciesMap.get('pig')!,
      breedId: breedMap.get('pig:Landrace')!,
      batchCode: 'BAT-SWN-2609',
      qrCode: 'FARMA-BAT-SWN-2609',
      name: 'Swine Grower Batch S1',
      arrivalDate: '2026-09-10',
      initialPopulation: 320,
      currentPopulation: 312,
      mortalityCount: 8,
      averageWeightKg: 74.5,
      productionCycle: 'Batch S1-26',
      cycleStage: 'Grower-Finisher',
      healthStatus: 'Observation',
      status: 'Active',
      speciesAttributes: { swineStage: 'Finisher', sowCount: 42 },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      locationId: pondShrimp.id,
      speciesId: speciesMap.get('aquaculture_shrimp')!,
      breedId: breedMap.get('aquaculture_shrimp:Litopenaeus vannamei')!,
      batchCode: 'BAT-SHP-2610',
      qrCode: 'FARMA-BAT-SHP-2610',
      name: 'Vannamei Pond P-01 DOC 58',
      arrivalDate: '2026-10-14',
      initialPopulation: 120000,
      currentPopulation: 114200,
      mortalityCount: 5800,
      averageWeightKg: 0.014,
      productionCycle: 'Cycle 2026-C3',
      cycleStage: 'DOC 58 Grow-Out',
      healthStatus: 'Healthy',
      status: 'Active',
      speciesAttributes: { stockingDensity: 120, waterSalinityPpt: 24, docDays: 58 },
      createdBy: 'system@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      locationId: pondFish.id,
      speciesId: speciesMap.get('aquaculture_fish')!,
      breedId: breedMap.get('aquaculture_fish:Nila Merah (Red Tilapia)')!,
      batchCode: 'BAT-FSH-2609',
      qrCode: 'FARMA-BAT-FSH-2609',
      name: 'Red Tilapia Biofloc T-02',
      arrivalDate: '2026-09-05',
      initialPopulation: 38000,
      currentPopulation: 36800,
      mortalityCount: 1200,
      averageWeightKg: 0.28,
      productionCycle: 'Biofloc C2',
      cycleStage: 'Pre-Harvest',
      healthStatus: 'Healthy',
      status: 'Active',
      speciesAttributes: { stockingDensity: 85, waterSalinityPpt: 2 },
      createdBy: 'system@farma.id',
    },
  ];

  const insertedBatches = await db.insert(animalBatches).values(batchSeeds).returning();
  const batchBroiler = insertedBatches[0];
  const batchLayer = insertedBatches[1];
  const batchShrimp = insertedBatches[4];

  // Transfer history
  await db.insert(animalTransfers).values({
    companyId: prodCompany.id,
    animalId: bullBima.id,
    fromFarmId: farmPangrango.id,
    fromLocationId: barnDairy1.id,
    toFarmId: farmPangrango.id,
    toLocationId: barnBeef1.id,
    quantity: 1,
    reason: 'Transition from grower pen to final feedlot finisher barn',
    transferredBy: 'Hendra Wijaya',
    transferDate: '2026-10-01',
  });

  // 6. Suppliers, Feed Types & Formulations
  const [supFeed] = await db
    .insert(suppliers)
    .values({
      companyId: prodCompany.id,
      name: 'PT Charoen Pokphand Agro Feed',
      category: 'Feed & Nutrition',
      contactPerson: 'Gunawan Susanto',
      phone: '+62-21-555-8821',
      email: 'orders@agrofeed.co.id',
      address: 'Kawasan Industri Cikande, Banten',
    })
    .returning();

  const [supVet] = await db
    .insert(suppliers)
    .values({
      companyId: prodCompany.id,
      name: 'PT Medion Farma Veteriner',
      category: 'Medicine & Vaccines',
      contactPerson: 'Drh. Adi Nugroho',
      phone: '+62-22-603-0612',
      email: 'supply@medionvet.co.id',
      address: 'Jl. Babakan Ciparay No. 282, Bandung',
    })
    .returning();

  const [feedDairy] = await db
    .insert(feedTypes)
    .values({
      companyId: prodCompany.id,
      name: 'LactaPro Dairy Concentrate 18%',
      category: 'Concentrate',
      proteinPct: 18.5,
      energyKcal: 2850,
      unit: 'kg',
      costPerKg: 5800,
      stockKg: 6400,
      minStockKg: 1500,
      supplierId: supFeed.id,
    })
    .returning();

  const [feedBroiler] = await db
    .insert(feedTypes)
    .values({
      companyId: prodCompany.id,
      name: 'BR-2 Finisher Crumble',
      category: 'Poultry Pellet',
      proteinPct: 20.5,
      energyKcal: 3150,
      unit: 'kg',
      costPerKg: 9200,
      stockKg: 11200,
      minStockKg: 3000,
      supplierId: supFeed.id,
    })
    .returning();

  const [feedAqua] = await db
    .insert(feedTypes)
    .values({
      companyId: prodCompany.id,
      name: 'Vannamei Pro 38% Sinking Pellet',
      category: 'Aquaculture Pellet',
      proteinPct: 38.0,
      energyKcal: 3400,
      unit: 'kg',
      costPerKg: 16500,
      stockKg: 820,
      minStockKg: 1000, // Low stock trigger!
      supplierId: supFeed.id,
    })
    .returning();

  await db.insert(feedFormulations).values([
    {
      companyId: prodCompany.id,
      speciesId: speciesMap.get('cattle_dairy')!,
      name: 'High-Yield Lactation TMR',
      targetStage: 'Peak Lactation',
      composition: [
        { ingredient: 'Corn Silage', pct: 48 },
        { ingredient: 'LactaPro Concentrate 18%', pct: 36 },
        { ingredient: 'Alfalfa / King Grass', pct: 14 },
        { ingredient: 'Mineral Premix', pct: 2 },
      ],
      costPerKg: 4150,
    },
    {
      companyId: prodCompany.id,
      speciesId: speciesMap.get('poultry_broiler')!,
      name: 'Broiler Finisher Program D22-35',
      targetStage: 'Finisher',
      composition: [
        { ingredient: 'Yellow Corn Meal', pct: 58 },
        { ingredient: 'Soybean Meal 46%', pct: 30 },
        { ingredient: 'Palm Oil & Amino Premix', pct: 12 },
      ],
      costPerKg: 9200,
    },
  ]);

  await db.insert(feedingRecords).values([
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: barnDairy1.id,
      animalId: cowMelati.id,
      feedTypeId: feedDairy.id,
      quantityKg: 18.5,
      costAmount: 18.5 * 5800,
      feedingDate: '2026-12-10',
      recordedBy: 'Agus Setiawan',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseBroiler.id,
      batchId: batchBroiler.id,
      feedTypeId: feedBroiler.id,
      quantityKg: 1640,
      costAmount: 1640 * 9200,
      feedingDate: '2026-12-10',
      recordedBy: 'Rudi Hartono',
    },
    {
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      locationId: pondShrimp.id,
      batchId: batchShrimp.id,
      feedTypeId: feedAqua.id,
      quantityKg: 215,
      costAmount: 215 * 16500,
      feedingDate: '2026-12-10',
      recordedBy: 'Dewi Lestari',
    },
  ]);

  // 7. Health & Veterinary Records
  await db.insert(healthRecords).values([
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      animalId: cowKenanga.id,
      recordType: 'Treatment',
      symptoms: 'Elevated udder temperature, slight milk clot',
      observationNotes: 'Clinical sub-acute mastitis isolated in right-rear quarter. Milk discarded during withdrawal period.',
      diseaseName: 'Sub-acute Mastitis (Suspected)',
      severity: 'Moderate',
      treatmentPlan: 'Intramammary antibiotic infusion + anti-inflammatory',
      medicationName: 'Amoxicillin-Clavulanate Intramammary',
      dosage: '1 syringe / 12h x 3 days',
      withdrawalDays: 5,
      withdrawalEndDate: '2026-12-15',
      nextDueDate: '2026-12-12',
      veterinarianName: 'Drh. Ratna Sari',
      status: 'Active',
      recordedBy: 'Drh. Ratna Sari',
      recordedDate: '2026-12-10',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      batchId: batchLayer.id,
      recordType: 'Vaccination',
      symptoms: 'None (Scheduled Preventive)',
      observationNotes: 'ND-IB booster via drinking water line; 100% flock uptake within 90 minutes.',
      diseaseName: 'Preventive ND-IB Booster',
      severity: 'Routine',
      treatmentPlan: 'Oral vaccine booster',
      medicationName: 'Medivac ND-IB Live',
      dosage: '1 dose / bird (9,740 doses)',
      withdrawalDays: 0,
      nextDueDate: '2026-12-18',
      veterinarianName: 'Drh. Ratna Sari',
      status: 'Completed',
      recordedBy: 'Rudi Hartono',
      recordedDate: '2026-12-08',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      animalId: cowMelati.id,
      recordType: 'Vitamin',
      symptoms: 'Routine mid-lactation metabolic check',
      observationNotes: 'Appetite strong, rumination normal, mineral bolus administered.',
      severity: 'Routine',
      medicationName: 'ADEK + Selenium Injection',
      dosage: '10 ml IM',
      withdrawalDays: 0,
      nextDueDate: '2027-01-10',
      veterinarianName: 'Drh. Ratna Sari',
      status: 'Completed',
      recordedBy: 'Drh. Ratna Sari',
      recordedDate: '2026-12-05',
    },
  ]);

  // 8. Breeding & Reproduction
  await db.insert(breedingRecords).values([
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      damId: cowMelati.id,
      sireId: bullBima.id,
      speciesId: speciesMap.get('cattle_dairy')!,
      method: 'Artificial Insemination',
      matingDate: '2026-04-18',
      pregnancyStatus: 'Confirmed Pregnant',
      examDate: '2026-06-22',
      expectedBirthDate: '2027-01-25',
      notes: 'Sexed Holstein semen straw #FH-884; ultrasound confirmed single fetus.',
      createdBy: 'Drh. Ratna Sari',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      damId: insertedAnimals[3].id, // Srikandi Goat
      speciesId: speciesMap.get('goat')!,
      method: 'Natural Mating',
      matingDate: '2026-07-04',
      pregnancyStatus: 'Delivered',
      examDate: '2026-08-18',
      expectedBirthDate: '2026-12-01',
      actualBirthDate: '2026-12-02',
      offspringCount: 2,
      weaningDate: '2027-02-15',
      notes: 'Healthy twin kids (1M, 1F), colostrum intake verified within 2 hours.',
      createdBy: 'Agus Setiawan',
    },
  ]);

  // 9. Production Records (Multi-day history for trend charts & KPI calculations)
  const prodSeedRows = [];
  const dates = [
    '2026-12-05',
    '2026-12-06',
    '2026-12-07',
    '2026-12-08',
    '2026-12-09',
    '2026-12-10',
    '2026-12-11',
  ];
  const milkQty = [1920, 1985, 2010, 1960, 2045, 2090, 2115];
  const eggQty = [8750, 8820, 8910, 8860, 8940, 8980, 9015];
  const meatGainQty = [680, 710, 725, 740, 760, 790, 810];

  for (let i = 0; i < dates.length; i++) {
    prodSeedRows.push({
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: barnDairy1.id,
      animalId: cowMelati.id,
      speciesId: speciesMap.get('cattle_dairy')!,
      metricType: 'Milk',
      quantity: milkQty[i],
      unit: 'Liters',
      qualityGrade: 'Grade A (SCC < 200k)',
      mortalityCount: 0,
      recordedDate: dates[i],
      recordedBy: 'Hendra Wijaya',
      notes: 'Morning & afternoon milking totals',
    });
    prodSeedRows.push({
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseLayer.id,
      batchId: batchLayer.id,
      speciesId: speciesMap.get('poultry_layer')!,
      metricType: 'Eggs',
      quantity: eggQty[i],
      unit: 'Eggs',
      qualityGrade: 'Grade A',
      mortalityCount: i === 2 ? 3 : 2,
      recordedDate: dates[i],
      recordedBy: 'Rudi Hartono',
      notes: 'Automated belt egg count',
    });
    prodSeedRows.push({
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseBroiler.id,
      batchId: batchBroiler.id,
      speciesId: speciesMap.get('poultry_broiler')!,
      metricType: 'Weight Gain',
      quantity: meatGainQty[i],
      unit: 'kg',
      qualityGrade: 'Standard Uniform',
      mortalityCount: i === 4 ? 12 : 8,
      recordedDate: dates[i],
      recordedBy: 'Siti Rahmawati',
      notes: 'Daily flock biomass gain sample',
    });
  }
  await db.insert(productionRecords).values(prodSeedRows);

  // 10. Inventory Items (All 8 categories), Stock Movements, Purchase Orders
  const invRows = await db
    .insert(inventoryItems)
    .values([
      {
        companyId: prodCompany.id,
        farmId: farmPangrango.id,
        sku: 'INV-FD-001',
        name: 'LactaPro Dairy Concentrate 18%',
        category: 'Feed',
        unit: 'kg',
        currentStock: 6400,
        minThreshold: 1500,
        unitCost: 5800,
        lotNumber: 'LOT-FD-2611A',
        expirationDate: '2027-03-15',
        supplierId: supFeed.id,
      },
      {
        companyId: prodCompany.id,
        farmId: farmPangrango.id,
        sku: 'INV-MED-014',
        name: 'Amoxicillin-Clavulanate Intramammary',
        category: 'Medicine',
        unit: 'syringe',
        currentStock: 42,
        minThreshold: 20,
        unitCost: 48500,
        lotNumber: 'MED-AX-908',
        expirationDate: '2027-08-30',
        supplierId: supVet.id,
      },
      {
        companyId: prodCompany.id,
        farmId: farmSubang.id,
        sku: 'INV-VAC-003',
        name: 'Medivac ND-IB Live Vaccine (1000 ds)',
        category: 'Vaccines',
        unit: 'vial',
        currentStock: 8,
        minThreshold: 15, // Low stock!
        unitCost: 135000,
        lotNumber: 'VAC-ND-204',
        expirationDate: '2027-01-20',
        supplierId: supVet.id,
      },
      {
        companyId: prodCompany.id,
        farmId: farmKarawang.id,
        sku: 'INV-VIT-009',
        name: 'AquaBoost Vitamin C & Probiotic',
        category: 'Vitamins',
        unit: 'kg',
        currentStock: 120,
        minThreshold: 40,
        unitCost: 95000,
        lotNumber: 'VIT-AQ-77',
        expirationDate: '2027-06-15',
        supplierId: supVet.id,
      },
      {
        companyId: prodCompany.id,
        farmId: farmKarawang.id,
        sku: 'INV-EQP-021',
        name: 'Paddlewheel Aerator Impeller Kit',
        category: 'Equipment',
        unit: 'set',
        currentStock: 6,
        minThreshold: 3,
        unitCost: 1450000,
        lotNumber: 'EQP-PW-12',
      },
      {
        companyId: prodCompany.id,
        farmId: farmSubang.id,
        sku: 'INV-CLN-005',
        name: 'BioGuard Glutaraldehyde Disinfectant',
        category: 'Cleaning supplies',
        unit: 'liter',
        currentStock: 240,
        minThreshold: 100,
        unitCost: 62000,
        lotNumber: 'CLN-BG-301',
        expirationDate: '2028-01-01',
      },
      {
        companyId: prodCompany.id,
        farmId: farmPangrango.id,
        sku: 'INV-TLS-011',
        name: 'RFID Ear Tag Applicator & Pliers',
        category: 'Farm tools',
        unit: 'unit',
        currentStock: 12,
        minThreshold: 4,
        unitCost: 385000,
        lotNumber: 'TLS-RF-09',
      },
      {
        companyId: prodCompany.id,
        farmId: farmSubang.id,
        sku: 'INV-PKG-018',
        name: 'Recycled 30-Egg Pulp Trays',
        category: 'Packaging materials',
        unit: 'bundle (100 pcs)',
        currentStock: 190,
        minThreshold: 60,
        unitCost: 85000,
        lotNumber: 'PKG-EG-55',
      },
    ])
    .returning();

  await db.insert(stockMovements).values([
    {
      companyId: prodCompany.id,
      inventoryItemId: invRows[0].id,
      movementType: 'Goods Receiving',
      quantity: 5000,
      unitCost: 5800,
      referenceCode: 'PO-2026-104',
      notes: 'Monthly concentrate restock',
      performedBy: 'Agus Setiawan',
      movementDate: '2026-12-03',
    },
    {
      companyId: prodCompany.id,
      inventoryItemId: invRows[2].id,
      movementType: 'Stock Out',
      quantity: 10,
      unitCost: 135000,
      referenceCode: 'VAC-LOG-88',
      notes: 'Issued for Layer Flock Isa-B2 booster',
      performedBy: 'Rudi Hartono',
      movementDate: '2026-12-08',
    },
  ]);

  await db.insert(purchaseOrders).values([
    {
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      supplierId: supFeed.id,
      poNumber: 'PO-2026-112',
      category: 'Feed',
      items: [{ itemName: 'Vannamei Pro 38% Sinking Pellet', qty: 3000, unit: 'kg', unitCost: 16500 }],
      totalAmount: 49500000,
      status: 'Ordered',
      expectedDate: '2026-12-14',
      createdBy: 'Bambang Kusumo',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      supplierId: supVet.id,
      poNumber: 'PO-2026-115',
      category: 'Vaccines',
      items: [{ inventoryItemId: invRows[2].id, itemName: 'Medivac ND-IB Live Vaccine (1000 ds)', qty: 30, unit: 'vial', unitCost: 135000 }],
      totalAmount: 4050000,
      status: 'Pending Approval',
      expectedDate: '2026-12-13',
      createdBy: 'Siti Rahmawati',
    },
  ]);

  // 11. Financial Transactions (IDR)
  await db.insert(financialTransactions).values([
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      txType: 'Revenue',
      category: 'Milk & Dairy Sales',
      amount: 142500000,
      currency: 'IDR',
      description: 'Fresh Grade-A raw milk off-take (15,000 L @ Rp 9,500/L)',
      referenceCode: 'INV-MLK-2612-01',
      txDate: '2026-12-09',
      createdBy: 'finance@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      batchId: batchLayer.id,
      txType: 'Revenue',
      category: 'Egg Sales',
      amount: 186400000,
      currency: 'IDR',
      description: 'Commercial brown table eggs wholesale batch',
      referenceCode: 'INV-EGG-2612-04',
      txDate: '2026-12-08',
      createdBy: 'finance@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      batchId: batchShrimp.id,
      txType: 'Revenue',
      category: 'Aquaculture Harvest',
      amount: 245000000,
      currency: 'IDR',
      description: 'Partial shrimp harvest Size 45 (3.2 tons)',
      referenceCode: 'INV-SHP-2612-02',
      txDate: '2026-12-07',
      createdBy: 'finance@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      batchId: batchBroiler.id,
      txType: 'Expense',
      category: 'Feed',
      amount: 128500000,
      currency: 'IDR',
      description: 'BR-2 Finisher & Concentrate bulk delivery',
      referenceCode: 'EXP-FD-2612-11',
      txDate: '2026-12-06',
      createdBy: 'finance@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      txType: 'Expense',
      category: 'Labor',
      amount: 64000000,
      currency: 'IDR',
      description: 'Bi-weekly farm workforce payroll & veterinary retainer',
      referenceCode: 'PAY-2612-01',
      txDate: '2026-12-05',
      createdBy: 'finance@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      txType: 'Expense',
      category: 'Maintenance & Energy',
      amount: 34200000,
      currency: 'IDR',
      description: 'Pond aerator electricity & diesel backup generator',
      referenceCode: 'EXP-UTL-2612-03',
      txDate: '2026-12-04',
      createdBy: 'finance@farma.id',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      animalId: cowKenanga.id,
      txType: 'Expense',
      category: 'Medication',
      amount: 8750000,
      currency: 'IDR',
      description: 'Veterinary antibiotics, vaccines & cold-chain consumables',
      referenceCode: 'EXP-VET-2612-07',
      txDate: '2026-12-10',
      createdBy: 'finance@farma.id',
    },
  ]);

  // 12. Employees & Tasks
  const empRows = await db
    .insert(employees)
    .values([
      {
        companyId: prodCompany.id,
        farmId: farmPangrango.id,
        fullName: 'Hendra Wijaya',
        roleTitle: 'Estate Farm Manager',
        rbacRole: 'FARM_MANAGER',
        phone: '+62-812-9001-1122',
        shift: 'Day Shift (07:00-16:00)',
        attendanceToday: 'Present',
        performanceScore: 98,
        hiredDate: '2023-02-15',
      },
      {
        companyId: prodCompany.id,
        farmId: farmPangrango.id,
        fullName: 'Drh. Ratna Sari',
        roleTitle: 'Lead Livestock Veterinarian',
        rbacRole: 'VETERINARIAN',
        phone: '+62-813-4421-8890',
        shift: 'On-Call & Rounds',
        attendanceToday: 'Present',
        performanceScore: 99,
        hiredDate: '2023-06-01',
      },
      {
        companyId: prodCompany.id,
        farmId: farmSubang.id,
        fullName: 'Rudi Hartono',
        roleTitle: 'Poultry House Supervisor',
        rbacRole: 'SUPERVISOR',
        phone: '+62-811-7712-3344',
        shift: 'Morning (06:00-14:00)',
        attendanceToday: 'Present',
        performanceScore: 95,
        hiredDate: '2024-01-10',
      },
      {
        companyId: prodCompany.id,
        farmId: farmKarawang.id,
        fullName: 'Dewi Lestari',
        roleTitle: 'Aquaculture Field Technician',
        rbacRole: 'FARM_WORKER',
        phone: '+62-815-8823-9901',
        shift: 'Morning (06:00-14:00)',
        attendanceToday: 'Present',
        performanceScore: 93,
        hiredDate: '2024-08-20',
      },
    ])
    .returning();

  await db.insert(tasks).values([
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: barnDairy1.id,
      assignedToEmployeeId: empRows[1].id,
      title: 'Follow-up mastitis udder check on ID-FH-1002',
      category: 'Treatment',
      priority: 'High',
      status: 'In Progress',
      dueDate: '2026-12-11',
      notes: 'Verify milk discard compliance tag on stall #14',
      createdBy: 'Hendra Wijaya',
    },
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseBroiler.id,
      assignedToEmployeeId: empRows[2].id,
      title: 'Inspect tunnel cooling pads & ammonia sensor calibration',
      category: 'Barn Cleaning',
      priority: 'Critical',
      status: 'Pending',
      dueDate: '2026-12-11',
      notes: 'House 01 temp reached 29.8 C yesterday afternoon',
      createdBy: 'Siti Rahmawati',
    },
    {
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      locationId: pondShrimp.id,
      assignedToEmployeeId: empRows[3].id,
      title: 'Check paddlewheel aerators & dissolved oxygen at 05:00',
      category: 'Water Check',
      priority: 'High',
      status: 'Awaiting Approval',
      dueDate: '2026-12-11',
      completedAt: new Date(),
      notes: 'DO measured 5.8 mg/L, all 4 aerators nominal',
      createdBy: 'Bambang Kusumo',
    },
  ]);

  // 13. IoT Sensor Devices & Initial Readings
  const [devDairy] = await db
    .insert(sensorDevices)
    .values({
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: barnDairy1.id,
      deviceCode: 'IOT-PNG-DB01',
      name: 'Dairy Barn A Climate Node',
      deviceType: 'Climate & THI Sensor',
      status: 'Online',
      dataSource: 'simulator',
      minTemp: 16,
      maxTemp: 26,
      minHumidity: 50,
      maxHumidity: 78,
      maxAmmoniaPpm: 15,
      maxCo2Ppm: 2000,
    })
    .returning();

  const [devBroiler] = await db
    .insert(sensorDevices)
    .values({
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseBroiler.id,
      deviceCode: 'IOT-SBG-CH01',
      name: 'Closed House 01 Air Quality & Temp',
      deviceType: 'Ammonia/CO2 & Temp Probe',
      status: 'Online',
      dataSource: 'simulator',
      minTemp: 22,
      maxTemp: 29,
      minHumidity: 50,
      maxHumidity: 75,
      maxAmmoniaPpm: 20,
      maxCo2Ppm: 2500,
    })
    .returning();

  const [devPond] = await db
    .insert(sensorDevices)
    .values({
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      locationId: pondShrimp.id,
      deviceCode: 'IOT-KRW-SP01',
      name: 'Shrimp Pond P-01 Water Quality Buoy',
      deviceType: 'Aquaculture Water Buoy',
      status: 'Online',
      dataSource: 'simulator',
      minTemp: 26,
      maxTemp: 31,
      minWaterDo: 4.5,
      minPh: 7.4,
      maxPh: 8.5,
    })
    .returning();

  const now = Date.now();
  const readingSeed = [];
  for (let i = 7; i >= 0; i--) {
    const ts = new Date(now - i * 15 * 60 * 1000);
    readingSeed.push(
      {
        companyId: prodCompany.id,
        deviceId: devDairy.id,
        temperatureC: Number((22.4 + Math.sin(i) * 1.1).toFixed(1)),
        humidityPct: Number((66 + Math.cos(i) * 4).toFixed(1)),
        ammoniaPpm: Number((8.2 + (i % 3) * 0.6).toFixed(1)),
        co2Ppm: Math.round(920 + i * 25),
        lux: 380,
        waterLevelPct: 94,
        dataSource: 'simulator',
        recordedAt: ts,
      },
      {
        companyId: prodCompany.id,
        deviceId: devBroiler.id,
        temperatureC: Number((28.1 + (i === 0 ? 1.5 : Math.sin(i) * 0.8)).toFixed(1)),
        humidityPct: Number((69 + Math.sin(i) * 3).toFixed(1)),
        ammoniaPpm: Number((16.5 + (i === 0 ? 4.2 : i * 0.3)).toFixed(1)),
        co2Ppm: Math.round(1680 + i * 40),
        lux: 220,
        waterLevelPct: 88,
        dataSource: 'simulator',
        recordedAt: ts,
      },
      {
        companyId: prodCompany.id,
        deviceId: devPond.id,
        temperatureC: Number((28.8 + Math.cos(i) * 0.5).toFixed(1)),
        waterPh: Number((7.85 + Math.sin(i) * 0.12).toFixed(2)),
        waterDoMgL: Number((5.6 - (i === 0 ? 0.4 : 0)).toFixed(2)),
        waterLevelPct: 96,
        dataSource: 'simulator',
        recordedAt: ts,
      },
    );
  }
  await db.insert(sensorReadings).values(readingSeed);

  // 14. Alerts & Audit Log
  await db.insert(alerts).values([
    {
      companyId: prodCompany.id,
      farmId: farmSubang.id,
      locationId: houseBroiler.id,
      deviceId: devBroiler.id,
      category: 'Environmental',
      severity: 'Critical',
      title: 'House 01 Temperature & Ammonia Threshold Breached (Simulator)',
      message: 'Closed House Broiler 01 reached 29.6°C and 20.7 ppm NH3 (exceeds 29°C / 20 ppm configured limit).',
      status: 'Active',
      dataSource: 'simulator',
    },
    {
      companyId: prodCompany.id,
      farmId: farmPangrango.id,
      locationId: barnDairy1.id,
      category: 'Health',
      severity: 'Warning',
      title: 'Withdrawal Period Active: Cow ID-FH-1002',
      message: 'Kenanga 02 is under mastitis treatment. Milk withdrawal ends 2026-12-15.',
      status: 'Active',
      dataSource: 'system',
    },
    {
      companyId: prodCompany.id,
      farmId: farmKarawang.id,
      category: 'Inventory',
      severity: 'Warning',
      title: 'Low Feed & Vaccine Stock Alert',
      message: 'Vannamei Pro 38% Sinking Pellet (820 kg) and Medivac ND-IB (8 vials) are below minimum threshold.',
      status: 'Active',
      dataSource: 'system',
    },
  ]);

  await db.insert(auditLogs).values({
    companyId: prodCompany.id,
    userEmail: 'system@farma.id',
    action: 'DATABASE_SEEDED',
    entityType: 'company',
    entityId: String(prodCompany.id),
    details: { farmsSeeded: 3, speciesSeeded: speciesSeeds.length },
  });
}
