import type { ModuleKey, ModulePermission, UserRole } from '../lib/rbac';

export interface Company {
  id: number;
  name: string;
  code: string;
  currency: string;
  timezone: string;
  isDemo: boolean;
}

export interface Farm {
  id: number;
  companyId: number;
  name: string;
  code: string;
  region: string;
  farmType: string;
  totalAreaHa: number;
  managerName: string;
  status: string;
}

export interface FarmUnit {
  id: number;
  companyId: number;
  farmId: number;
  name: string;
  unitType: string;
  supervisorName: string;
  capacity: number;
  status: string;
}

export interface FarmLocation {
  id: number;
  companyId: number;
  farmId: number;
  farmUnitId: number;
  name: string;
  code: string;
  locationType: string;
  speciesFocus: string;
  capacity: number;
  currentOccupancy: number;
  status: string;
}

export interface Species {
  id: number;
  slug: string;
  name: string;
  categoryGroup: string;
  managementMode: 'Individual' | 'Group';
  moduleConfig: {
    metrics?: string[];
    fields?: Array<{ key: string; label: string; type: string }>;
  };
  isCustom: boolean;
}

export interface Breed {
  id: number;
  speciesId: number;
  name: string;
  origin: string;
  traits: string;
}

export interface SessionPayload {
  user: {
    id: number;
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    companyId: number;
    assignedFarmIds: number[];
  };
  effectiveRole: UserRole;
  companies: Company[];
  activeCompany: Company;
  farms: Farm[];
  species: Species[];
  breeds: Breed[];
  permissions: Record<ModuleKey, ModulePermission>;
  simulatorRunning: boolean;
}

export interface AnimalRecord {
  id: number;
  companyId: number;
  farmId: number;
  locationId: number;
  speciesId: number;
  breedId: number | null;
  tagCode: string;
  qrCode: string;
  rfidCode: string | null;
  name: string;
  gender: string;
  dateOfBirth: string;
  origin: string;
  acquisitionDate: string;
  initialWeightKg: number;
  currentWeightKg: number;
  healthStatus: string;
  reproductiveStatus: string;
  productionStatus: string;
  ownershipStatus: string;
  speciesAttributes: Record<string, unknown>;
  notes: string;
}

export interface AnimalBatch {
  id: number;
  companyId: number;
  farmId: number;
  locationId: number;
  speciesId: number;
  breedId: number | null;
  batchCode: string;
  qrCode: string;
  name: string;
  arrivalDate: string;
  initialPopulation: number;
  currentPopulation: number;
  mortalityCount: number;
  averageWeightKg: number;
  productionCycle: string;
  cycleStage: string;
  healthStatus: string;
  status: string;
  speciesAttributes: Record<string, unknown>;
}
