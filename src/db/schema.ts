import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const companies = pgTable('companies', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  currency: text('currency').notNull().default('IDR'),
  timezone: text('timezone').notNull().default('Asia/Jakarta'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('COMPANY_OWNER'),
  companyId: integer('company_id').references(() => companies.id),
  assignedFarmIds: jsonb('assigned_farm_ids').$type<number[]>().default([]).notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id)
      .notNull(),
    role: text('role').notNull(),
    module: text('module').notNull(),
    canView: boolean('can_view').notNull().default(true),
    canCreate: boolean('can_create').notNull().default(false),
    canEdit: boolean('can_edit').notNull().default(false),
    canDelete: boolean('can_delete').notNull().default(false),
    canApprove: boolean('can_approve').notNull().default(false),
  },
  (table) => [
    uniqueIndex('role_perm_company_role_module_idx').on(table.companyId, table.role, table.module),
  ],
);

export const farms = pgTable('farms', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  region: text('region').notNull(),
  farmType: text('farm_type').notNull(),
  totalAreaHa: doublePrecision('total_area_ha').notNull().default(0),
  managerName: text('manager_name').notNull(),
  status: text('status').notNull().default('Active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const farmUnits = pgTable('farm_units', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  name: text('name').notNull(),
  unitType: text('unit_type').notNull(), // Dairy Wing, Broiler Sector, Pond Zone, Nursery
  supervisorName: text('supervisor_name').notNull(),
  capacity: integer('capacity').notNull().default(0),
  status: text('status').notNull().default('Operational'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const locations = pgTable('locations', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  farmUnitId: integer('farm_unit_id')
    .references(() => farmUnits.id)
    .notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  locationType: text('location_type').notNull(), // Barn, Pen, Pond, House, Pasture, Tank
  speciesFocus: text('species_focus').notNull(),
  capacity: integer('capacity').notNull().default(100),
  currentOccupancy: integer('current_occupancy').notNull().default(0),
  status: text('status').notNull().default('Active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const species = pgTable('species', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  categoryGroup: text('category_group').notNull(), // Ruminant, Avian, Swine, Equine/Lagomorph, Aquaculture, Custom
  managementMode: text('management_mode').notNull(), // Individual | Group
  moduleConfig: jsonb('module_config').$type<Record<string, unknown>>().default({}).notNull(),
  isCustom: boolean('is_custom').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const breeds = pgTable('breeds', {
  id: serial('id').primaryKey(),
  speciesId: integer('species_id')
    .references(() => species.id)
    .notNull(),
  name: text('name').notNull(),
  origin: text('origin').notNull().default('Standard'),
  traits: text('traits').notNull().default(''),
});

export const animalRecords = pgTable('animal_records', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  locationId: integer('location_id')
    .references(() => locations.id)
    .notNull(),
  speciesId: integer('species_id')
    .references(() => species.id)
    .notNull(),
  breedId: integer('breed_id').references(() => breeds.id),
  tagCode: text('tag_code').notNull(),
  qrCode: text('qr_code').notNull(),
  rfidCode: text('rfid_code'),
  name: text('name').notNull(),
  gender: text('gender').notNull(), // Male | Female
  dateOfBirth: text('date_of_birth').notNull(),
  origin: text('origin').notNull().default('Bred On-Farm'),
  acquisitionDate: text('acquisition_date').notNull(),
  initialWeightKg: doublePrecision('initial_weight_kg').notNull().default(0),
  currentWeightKg: doublePrecision('current_weight_kg').notNull().default(0),
  healthStatus: text('health_status').notNull().default('Healthy'), // Healthy, Observation, Sick, Under Treatment, Quarantine, Recovered
  reproductiveStatus: text('reproductive_status').notNull().default('Open'),
  productionStatus: text('production_status').notNull().default('Active'),
  ownershipStatus: text('ownership_status').notNull().default('Company Owned'),
  sireId: integer('sire_id'),
  damId: integer('dam_id'),
  speciesAttributes: jsonb('species_attributes').$type<Record<string, unknown>>().default({}).notNull(),
  notes: text('notes').default(''),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const animalBatches = pgTable('animal_batches', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  locationId: integer('location_id')
    .references(() => locations.id)
    .notNull(),
  speciesId: integer('species_id')
    .references(() => species.id)
    .notNull(),
  breedId: integer('breed_id').references(() => breeds.id),
  batchCode: text('batch_code').notNull(),
  qrCode: text('qr_code').notNull(),
  name: text('name').notNull(),
  arrivalDate: text('arrival_date').notNull(),
  initialPopulation: integer('initial_population').notNull(),
  currentPopulation: integer('current_population').notNull(),
  mortalityCount: integer('mortality_count').notNull().default(0),
  averageWeightKg: doublePrecision('average_weight_kg').notNull().default(0),
  productionCycle: text('production_cycle').notNull(),
  cycleStage: text('cycle_stage').notNull().default('Grow-Out'),
  healthStatus: text('health_status').notNull().default('Healthy'),
  status: text('status').notNull().default('Active'),
  speciesAttributes: jsonb('species_attributes').$type<Record<string, unknown>>().default({}).notNull(),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const animalTransfers = pgTable('animal_transfers', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  animalId: integer('animal_id').references(() => animalRecords.id),
  batchId: integer('batch_id').references(() => animalBatches.id),
  fromFarmId: integer('from_farm_id')
    .references(() => farms.id)
    .notNull(),
  fromLocationId: integer('from_location_id')
    .references(() => locations.id)
    .notNull(),
  toFarmId: integer('to_farm_id')
    .references(() => farms.id)
    .notNull(),
  toLocationId: integer('to_location_id')
    .references(() => locations.id)
    .notNull(),
  quantity: integer('quantity').notNull().default(1),
  reason: text('reason').notNull(),
  transferredBy: text('transferred_by').notNull(),
  transferDate: text('transfer_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const weightHistory = pgTable('weight_history', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  animalId: integer('animal_id').references(() => animalRecords.id),
  batchId: integer('batch_id').references(() => animalBatches.id),
  weightKg: doublePrecision('weight_kg').notNull(),
  recordedDate: text('recorded_date').notNull(),
  recordedBy: text('recorded_by').notNull(),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const healthRecords = pgTable('health_records', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  animalId: integer('animal_id').references(() => animalRecords.id),
  batchId: integer('batch_id').references(() => animalBatches.id),
  recordType: text('record_type').notNull(), // Examination, Vaccination, Treatment, Deworming, Vitamin, Quarantine
  symptoms: text('symptoms').default(''),
  observationNotes: text('observation_notes').notNull(),
  diseaseName: text('disease_name').default(''),
  severity: text('severity').notNull().default('Routine'), // Routine, Moderate, Critical
  treatmentPlan: text('treatment_plan').default(''),
  medicationName: text('medication_name').default(''),
  dosage: text('dosage').default(''),
  withdrawalDays: integer('withdrawal_days').notNull().default(0),
  withdrawalEndDate: text('withdrawal_end_date'),
  nextDueDate: text('next_due_date'),
  veterinarianName: text('veterinarian_name').notNull(),
  status: text('status').notNull().default('Active'), // Active, Completed, Quarantine, Recovered
  recordedBy: text('recorded_by').notNull(),
  recordedDate: text('recorded_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  contactPerson: text('contact_person').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  address: text('address').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feedTypes = pgTable('feed_types', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(), // Concentrate, Forage, Starter Mash, Layer Crumble, Floating Pellet, Milk Replacer
  proteinPct: doublePrecision('protein_pct').notNull().default(0),
  energyKcal: doublePrecision('energy_kcal').notNull().default(0),
  unit: text('unit').notNull().default('kg'),
  costPerKg: doublePrecision('cost_per_kg').notNull().default(0),
  stockKg: doublePrecision('stock_kg').notNull().default(0),
  minStockKg: doublePrecision('min_stock_kg').notNull().default(500),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feedFormulations = pgTable('feed_formulations', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  speciesId: integer('species_id')
    .references(() => species.id)
    .notNull(),
  name: text('name').notNull(),
  targetStage: text('target_stage').notNull(),
  composition: jsonb('composition').$type<Array<{ ingredient: string; pct: number }>>().default([]).notNull(),
  costPerKg: doublePrecision('cost_per_kg').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feedingRecords = pgTable('feeding_records', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  locationId: integer('location_id')
    .references(() => locations.id)
    .notNull(),
  animalId: integer('animal_id').references(() => animalRecords.id),
  batchId: integer('batch_id').references(() => animalBatches.id),
  feedTypeId: integer('feed_type_id')
    .references(() => feedTypes.id)
    .notNull(),
  quantityKg: doublePrecision('quantity_kg').notNull(),
  costAmount: doublePrecision('cost_amount').notNull(),
  feedingDate: text('feeding_date').notNull(),
  clientTxId: text('client_tx_id').unique(),
  recordedBy: text('recorded_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const breedingRecords = pgTable('breeding_records', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  damId: integer('dam_id')
    .references(() => animalRecords.id)
    .notNull(),
  sireId: integer('sire_id').references(() => animalRecords.id),
  speciesId: integer('species_id')
    .references(() => species.id)
    .notNull(),
  method: text('method').notNull(), // Natural Mating | Artificial Insemination
  matingDate: text('mating_date').notNull(),
  pregnancyStatus: text('pregnancy_status').notNull().default('Pending Check'), // Pending Check, Confirmed Pregnant, Open, Delivered
  examDate: text('exam_date'),
  expectedBirthDate: text('expected_birth_date'),
  actualBirthDate: text('actual_birth_date'),
  offspringCount: integer('offspring_count').default(0),
  weaningDate: text('weaning_date'),
  notes: text('notes').default(''),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productionRecords = pgTable('production_records', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  locationId: integer('location_id').references(() => locations.id),
  animalId: integer('animal_id').references(() => animalRecords.id),
  batchId: integer('batch_id').references(() => animalBatches.id),
  speciesId: integer('species_id')
    .references(() => species.id)
    .notNull(),
  metricType: text('metric_type').notNull(), // Milk, Eggs, Meat Harvest, Weight Gain, Aquaculture Harvest, Wool/Fiber
  quantity: doublePrecision('quantity').notNull(),
  unit: text('unit').notNull(), // Liters, Trays, Eggs, kg
  qualityGrade: text('quality_grade').default('Grade A'),
  mortalityCount: integer('mortality_count').notNull().default(0),
  recordedDate: text('recorded_date').notNull(),
  clientTxId: text('client_tx_id').unique(),
  recordedBy: text('recorded_by').notNull(),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inventoryItems = pgTable('inventory_items', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  sku: text('sku').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(), // Feed, Medicine, Vaccines, Vitamins, Equipment, Cleaning supplies, Farm tools, Packaging materials
  unit: text('unit').notNull(),
  currentStock: doublePrecision('current_stock').notNull().default(0),
  minThreshold: doublePrecision('min_threshold').notNull().default(10),
  unitCost: doublePrecision('unit_cost').notNull().default(0),
  lotNumber: text('lot_number').default(''),
  expirationDate: text('expiration_date'),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  inventoryItemId: integer('inventory_item_id')
    .references(() => inventoryItems.id)
    .notNull(),
  movementType: text('movement_type').notNull(), // Stock In, Stock Out, Adjustment, Goods Receiving
  quantity: doublePrecision('quantity').notNull(),
  unitCost: doublePrecision('unit_cost').notNull().default(0),
  referenceCode: text('reference_code').default(''),
  notes: text('notes').default(''),
  performedBy: text('performed_by').notNull(),
  movementDate: text('movement_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseOrders = pgTable('purchase_orders', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id)
    .notNull(),
  poNumber: text('po_number').notNull(),
  category: text('category').notNull(),
  items: jsonb('items')
    .$type<Array<{ inventoryItemId?: number; itemName: string; qty: number; unit: string; unitCost: number }>>()
    .default([])
    .notNull(),
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  status: text('status').notNull().default('Pending Approval'), // Draft, Pending Approval, Ordered, Received, Cancelled
  expectedDate: text('expected_date').notNull(),
  receivedDate: text('received_date'),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const financialTransactions = pgTable('financial_transactions', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  batchId: integer('batch_id').references(() => animalBatches.id),
  animalId: integer('animal_id').references(() => animalRecords.id),
  txType: text('tx_type').notNull(), // Revenue | Expense
  category: text('category').notNull(), // Livestock Sales, Milk/Egg Sales, Livestock Purchase, Feed, Medication, Labor, Equipment, Maintenance, Other
  amount: doublePrecision('amount').notNull(),
  currency: text('currency').notNull().default('IDR'),
  description: text('description').notNull(),
  referenceCode: text('reference_code').default(''),
  txDate: text('tx_date').notNull(),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  fullName: text('full_name').notNull(),
  roleTitle: text('role_title').notNull(),
  rbacRole: text('rbac_role').notNull().default('FARM_WORKER'),
  phone: text('phone').notNull(),
  shift: text('shift').notNull().default('Morning (06:00-14:00)'),
  status: text('status').notNull().default('Active'),
  attendanceToday: text('attendance_today').notNull().default('Present'),
  performanceScore: integer('performance_score').notNull().default(94),
  hiredDate: text('hired_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  locationId: integer('location_id').references(() => locations.id),
  assignedToEmployeeId: integer('assigned_to_employee_id').references(() => employees.id),
  title: text('title').notNull(),
  category: text('category').notNull(), // Feeding, Barn Cleaning, Water Check, Inspection, Production Log, Treatment
  priority: text('priority').notNull().default('Medium'), // Low, Medium, High, Critical
  status: text('status').notNull().default('Pending'), // Pending, In Progress, Awaiting Approval, Approved
  dueDate: text('due_date').notNull(),
  completedAt: timestamp('completed_at'),
  approvedBy: text('approved_by'),
  notes: text('notes').default(''),
  clientTxId: text('client_tx_id').unique(),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sensorDevices = pgTable('sensor_devices', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id')
    .references(() => farms.id)
    .notNull(),
  locationId: integer('location_id')
    .references(() => locations.id)
    .notNull(),
  deviceCode: text('device_code').notNull(),
  name: text('name').notNull(),
  deviceType: text('device_type').notNull(), // Climate Sensor, Ammonia/CO2 Probe, Water Quality Buoy, Smart Feeder/Vent
  status: text('status').notNull().default('Online'), // Online, Disconnected, Maintenance
  dataSource: text('data_source').notNull().default('simulator'), // simulator | hardware_mqtt_api
  minTemp: doublePrecision('min_temp').notNull().default(18),
  maxTemp: doublePrecision('max_temp').notNull().default(30),
  minHumidity: doublePrecision('min_humidity').notNull().default(45),
  maxHumidity: doublePrecision('max_humidity').notNull().default(80),
  maxAmmoniaPpm: doublePrecision('max_ammonia_ppm').notNull().default(20),
  maxCo2Ppm: doublePrecision('max_co2_ppm').notNull().default(2500),
  minWaterDo: doublePrecision('min_water_do').notNull().default(4.5),
  minPh: doublePrecision('min_ph').notNull().default(6.8),
  maxPh: doublePrecision('max_ph').notNull().default(8.4),
  lastSeenAt: timestamp('last_seen_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sensorReadings = pgTable('sensor_readings', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  deviceId: integer('device_id')
    .references(() => sensorDevices.id)
    .notNull(),
  temperatureC: doublePrecision('temperature_c'),
  humidityPct: doublePrecision('humidity_pct'),
  ammoniaPpm: doublePrecision('ammonia_ppm'),
  co2Ppm: doublePrecision('co2_ppm'),
  lux: doublePrecision('lux'),
  waterLevelPct: doublePrecision('water_level_pct'),
  waterPh: doublePrecision('water_ph'),
  waterDoMgL: doublePrecision('water_do_mg_l'),
  dataSource: text('data_source').notNull().default('simulator'), // simulator | hardware_mqtt_api
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const alerts = pgTable('alerts', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  farmId: integer('farm_id').references(() => farms.id),
  locationId: integer('location_id').references(() => locations.id),
  deviceId: integer('device_id').references(() => sensorDevices.id),
  category: text('category').notNull(), // Health, Environmental, Inventory, Production, Breeding, Financial, Task, Device
  severity: text('severity').notNull().default('Warning'), // Informational, Warning, Critical
  title: text('title').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('Active'), // Active, Acknowledged, Resolved
  dataSource: text('data_source').notNull().default('system'), // system | simulator | hardware_mqtt_api
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id)
    .notNull(),
  userId: integer('user_id').references(() => users.id),
  userEmail: text('user_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
