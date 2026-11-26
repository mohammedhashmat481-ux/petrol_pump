export type UserRole = 'OWNER' | 'MANAGER' | 'WORKER';

export type EmployeeDesignation = 'SUPERVISOR' | 'CASHIER' | 'ATTENDANT' | 'OPERATOR' | 'ACCOUNTANT';

export type CommonStatus = 'ACTIVE' | 'INACTIVE';

export type TankStatus = 'ACTIVE' | 'INACTIVE' | 'CALIBRATING';

export type ShiftStatus =
  | 'SCHEDULED'
  | 'STARTED'
  | 'SUBMITTED'
  | 'UNDER_VERIFICATION'
  | 'APPROVED'
  | 'CLOSED'
  | 'REJECTED';

export type PaymentMode =
  | 'CASH'
  | 'UPI'
  | 'DEBIT_CARD'
  | 'CREDIT_CARD'
  | 'FLEET_CARD'
  | 'CREDIT_UDHAAR'
  | 'OTHER';

export type ExpenseCategory =
  | 'EMPLOYEE_EXPENSE'
  | 'OFFICE_EXPENSE'
  | 'GENERATOR_DIESEL'
  | 'TEA_SNACKS'
  | 'STATIONERY'
  | 'MAINTENANCE'
  | 'OTHER';

export type ExpenseStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface User {
  id: string;
  email: string | null;
  phone: string;
  fullName: string;
  role: UserRole;
  designation?: EmployeeDesignation | null;
  status: CommonStatus;
  createdAt: string;
  updatedAt?: string;
  shiftAssignments?: Array<{
    id?: string;
    userId?: string;
    shiftMasterId?: string;
    shift?: { id: string; name: string };
    shiftMaster?: ShiftMaster;
  }>;
}

export interface StationProfile {
  id: string;
  pumpName: string;
  companyName: string;
  dealerCode: string;
  gstin: string;
  vatTinNumber?: string | null;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email?: string | null;
  currency: string;
  timezone: string;
}

export interface FuelType {
  id: string;
  code: string;
  name: string;
  densityMin: number;
  densityMax: number;
  currentPrice: number;
  colorHex: string;
  status: CommonStatus;
  _count?: {
    tanks?: number;
    nozzles?: number;
    priceHistories?: number;
  };
}

export interface FuelPriceHistory {
  id: string;
  fuelTypeId: string;
  fuelType?: FuelType;
  previousPrice?: number;
  oldPrice?: number;
  newPrice: number;
  effectiveAt?: string;
  effectiveTime?: string;
  reason?: string | null;
  changedById?: string;
  changedBy?: { fullName: string };
  updatedBy?: { fullName: string };
  createdAt: string;
}

export interface TankDipCalibration {
  dipMm: number;
  volumeLiters: number;
}

export interface Tank {
  id: string;
  name: string;
  identifier: string;
  fuelTypeId: string;
  capacityLiters: number;
  minimumStockLiters: number;
  currentStockLiters: number;
  status: TankStatus;
  dipCalibrationChart?: Array<{ dipMm: number; volumeLiters: number }> | null;
  fuelType?: FuelType;
  fillPercentage?: number;
  isLowStock?: boolean;
  nozzles?: Nozzle[];
}

export interface DispenserUnit {
  id: string;
  machineNumber: string;
  makeModel?: string | null;
  serialNumber?: string | null;
  status: CommonStatus;
  nozzles?: Nozzle[];
}

export interface Nozzle {
  id: string;
  dispenserId: string;
  nozzleNumber: string;
  fuelTypeId: string;
  tankId: string;
  currentMeterReading: number;
  status: CommonStatus;
  dispenser?: DispenserUnit;
  fuelType?: FuelType;
  tank?: Tank;
}

export interface ShiftMaster {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  gracePeriodMinutes: number;
  breakDurationMinutes: number;
  isOvernight: boolean;
  status: CommonStatus;
  assignedEmployees?: Array<{
    id?: string;
    shiftMasterId?: string;
    userId?: string;
    employee: {
      id: string;
      fullName: string;
      email?: string | null;
      phone?: string;
    };
    user?: User;
  }>;
}

export interface NozzleShiftReading {
  id: string;
  shiftSessionId: string;
  nozzleId: string;
  attendantId: string;
  openingMeter: number;
  openingConfirmed: boolean;
  openingConfirmedAt: string;
  closingMeter: number;
  closingRecordedAt?: string | null;
  testingLiters: number;
  meterDifference: number;
  netDispensedLiters: number;
  pricePerLiter: number;
  grossAmount: number;
  isRolloverApproved: boolean;
  isVerified: boolean;
  nozzle?: Nozzle;
  revisions?: Array<{
    id: string;
    fieldName: string;
    oldValue: string;
    newValue: string;
    reason: string;
    changedBy: { fullName: string };
    createdAt: string;
  }>;
}

export interface ShiftPaymentTransaction {
  id: string;
  shiftSessionId: string;
  paymentMode: PaymentMode;
  amount: number;
  referenceNumber?: string | null;
  notes?: string | null;
  recordedById: string;
  recordedBy?: { fullName: string };
  createdAt: string;
}

export interface CreditCustomer {
  id: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  gstin?: string | null;
  creditLimit: number;
  currentBalance: number;
  isActive: boolean;
  vehicles?: CreditVehicle[];
  _count?: {
    creditSales: number;
    payments: number;
  };
}

export interface CreditVehicle {
  id: string;
  customerId: string;
  vehicleNumber: string;
  driverName?: string | null;
  dailyLimitLiters?: number | null;
  isActive: boolean;
}

export interface CreditSaleTransaction {
  id: string;
  shiftSessionId: string;
  customerId: string;
  vehicleId?: string | null;
  nozzleId: string;
  fuelTypeId: string;
  liters: number;
  ratePerLiter: number;
  totalAmount: number;
  billNumber: string;
  workerId: string;
  createdAt: string;
  customer?: CreditCustomer;
  vehicle?: CreditVehicle | null;
  fuelType?: FuelType;
  worker?: { fullName: string };
}

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  entryType: 'CREDIT_SALE' | 'PAYMENT_RECEIVED' | 'ADJUSTMENT';
  amount: number;
  runningBalance: number;
  referenceNumber?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface CreditPayment {
  id: string;
  customerId: string;
  amountPaid: number;
  paymentMode: PaymentMode;
  referenceNumber?: string | null;
  notes?: string | null;
  paymentDate: string;
  recordedBy?: { fullName: string };
}

export interface Expense {
  id: string;
  shiftSessionId?: string | null;
  category: ExpenseCategory;
  amount: number;
  description: string;
  remarks?: string | null;
  status: ExpenseStatus;
  recordedById: string;
  recordedBy?: { fullName: string };
  approvedBy?: { fullName: string };
  approvedAt?: string | null;
  createdAt: string;
}

export interface ShiftSettlement {
  id: string;
  shiftSessionId: string;
  totalFuelSalesAmount: number;
  grossRevenue: number;
  cashCollected: number;
  upiCollected: number;
  debitCardCollected: number;
  creditCardCollected: number;
  fleetCardCollected: number;
  creditSalesAmount: number;
  expensesDeducted: number;
  totalAccounted: number;
  cashExpected: number;
  varianceAmount: number;
  varianceStatus: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
  remarks?: string | null;
  reconciledAt: string;
}

export type DenominationType = 'NOTE' | 'COIN';
export type CashReconciliationStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';

export interface CurrencyDenomination {
  id: string;
  value: number;
  type: DenominationType;
  label: string;
  displayOrder: number;
  isActive: boolean;
}

export interface DenominationCountItem {
  value: number;
  type: DenominationType;
  count: number;
  total: number;
}

export interface ShiftCashReconciliation {
  id: string;
  shiftSessionId: string;
  openingFloat: number;
  cashSales: number;
  cashRefunds: number;
  cashExpenses: number;
  cashDrops: number;
  expectedCash: number;
  actualPhysicalCash: number;
  varianceAmount: number;
  varianceStatus: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
  workerRemarks?: string | null;
  managerRemarks?: string | null;
  status: CashReconciliationStatus;
  enteredById: string;
  enteredAt: string;
  verifiedById?: string | null;
  verifiedAt?: string | null;
  denominations: DenominationCountItem[];
  enteredBy?: { id?: string; fullName: string; role?: UserRole };
  verifiedBy?: { id?: string; fullName: string; role?: UserRole } | null;
  shiftSession?: ShiftSession;
}

export interface ShiftSession {
  id: string;
  shiftMasterId: string;
  shiftDate: string;
  sessionNumber: number;
  status: ShiftStatus;
  startedAt: string;
  submittedAt?: string | null;
  verifiedAt?: string | null;
  approvedAt?: string | null;
  closedAt?: string | null;
  openedById: string;
  supervisorNotes?: string | null;
  rejectionReason?: string | null;
  shiftMaster?: ShiftMaster;
  openedBy?: User;
  submittedBy?: User | null;
  approvedBy?: User | null;
  closedBy?: User | null;
  readings?: NozzleShiftReading[];
  payments?: ShiftPaymentTransaction[];
  creditSales?: CreditSaleTransaction[];
  expenses?: Expense[];
  settlement?: ShiftSettlement | null;
  cashReconciliation?: ShiftCashReconciliation | null;
  _count?: {
    readings: number;
    payments: number;
    creditSales: number;
    expenses: number;
  };
}

export interface NozzleHandoverData {
  previousWorkerId?: string | null;
  previousWorkerName: string;
  previousShiftId?: string | null;
  previousShiftName: string;
  previousShiftStatus?: ShiftStatus | null;
  previousClosingReading: number;
  suggestedOpeningReading: number;
  currentWorkerId: string;
  currentWorkerName: string;
  currentShiftName: string;
  isPreviousShiftPendingApproval: boolean;
  pendingShiftSessionId?: string | null;
  pendingShiftName?: string | null;
  pendingWorkerName?: string | null;
  lastApprovedAt?: string | null;
}

export interface ShiftHandoverLog {
  id: string;
  nozzleId: string;
  fromSessionId?: string | null;
  toSessionId: string;
  outgoingWorkerId?: string | null;
  incomingWorkerId: string;
  previousClosingMeter: number;
  suggestedOpeningMeter: number;
  actualOpeningMeter: number;
  isMismatch: boolean;
  mismatchDiff?: number | null;
  mismatchReason?: string | null;
  isMeterReset: boolean;
  resetReason?: string | null;
  managerOverrideId?: string | null;
  overrideReason?: string | null;
  handoverTimestamp: string;
  nozzle?: Nozzle;
  outgoingWorker?: { id: string; fullName: string; role: UserRole } | null;
  incomingWorker?: { id: string; fullName: string; role: UserRole };
  managerOverride?: { id: string; fullName: string; role: UserRole } | null;
  fromSession?: { shiftMaster?: { name: string } } | null;
  toSession?: { shiftMaster?: { name: string } } | null;
}

export interface WorkerShiftContext {
  employee: {
    id: string;
    fullName: string;
    role: UserRole;
    designation?: string | null;
  };
  shiftSession: ShiftSession;
  attendanceStatus: 'PRESENT' | 'LATE' | 'ABSENT' | 'NOT_MARKED';
  checkInTime?: string | null;
  assignedNozzles: Array<{
    nozzleId: string;
    nozzleNumber: string;
    machineNumber: string;
    dispenserId: string;
    fuelName: string;
    fuelCode: string;
    fuelPrice: number;
    tankName: string;
    tankIdentifier: string;
    suggestedOpeningMeter: number;
    openingConfirmed: boolean;
    openingConfirmedAt?: string | null;
    currentClosingMeter: number;
    testingLiters: number;
    meterDifference: number;
    netDispensedLiters: number;
    grossAmount: number;
    handover?: NozzleHandoverData;
  }>;
}

export interface DashboardStats {
  station: StationProfile;
  machines: { total: number; active: number; list: DispenserUnit[] };
  nozzles: { total: number; active: number; list: Nozzle[] };
  tanks: {
    total: number;
    totalCapacityLiters: number;
    totalCurrentStockLiters: number;
    overallFillPercentage: number;
    lowStockAlertCount: number;
    items: Tank[];
  };
  fuels: Array<{
    id: string;
    code: string;
    name: string;
    price: number;
    colorHex: string;
    status: CommonStatus;
  }>;
  staff: {
    total: number;
    active: number;
    owners: number;
    managers: number;
    workers: number;
  };
  shifts: {
    total: number;
    active: number;
    currentActiveShift: ShiftMaster | null;
    currentTimeIST: string;
  };
  recentPriceChanges: Array<{
    id: string;
    oldPrice: number;
    newPrice: number;
    effectiveTime: string;
    reason?: string | null;
    fuelType?: { name: string; colorHex: string };
    updatedBy?: { fullName: string };
  }>;
}

// ----------------------------------------------------
// PHASE 3 - STOCK & PURCHASE TYPES
// ----------------------------------------------------

export type PurchaseStatus = 'DRAFT' | 'SUBMITTED' | 'VERIFIED' | 'APPROVED' | 'REJECTED';

export type StockMovementType =
  | 'OPENING'
  | 'PURCHASE_RECEIPT'
  | 'SALES_DISPENSED'
  | 'TESTING_RETURN'
  | 'ADJUSTMENT_GAIN'
  | 'ADJUSTMENT_LOSS'
  | 'DIP_RECONCILIATION';

export type DipReadingSource = 'MANUAL_DIP' | 'ATG_AUTOMATED';

export type AdjustmentType = 'GAIN' | 'LOSS';

export type AdjustmentStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface Supplier {
  id: string;
  name: string;
  supplierCode: string;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  status: CommonStatus;
  createdAt: string;
  updatedAt?: string;
  _count?: {
    purchases: number;
  };
}

export interface PurchaseOrderItem {
  id: string;
  purchaseOrderId: string;
  fuelTypeId: string;
  tankId: string;
  invoiceQuantity: number;
  actualReceivedQuantity: number;
  shortageQuantity: number;
  purchaseRate: number;
  totalAmount: number;
  densityObserved?: number | null;
  temperatureObserved?: number | null;
  chamberNumber?: string | null;
  tankDipBeforeMm?: number | null;
  tankDipAfterMm?: number | null;
  remarks?: string | null;
  fuelType?: FuelType;
  tank?: Tank;
}

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  purchaseDate: string;
  indentNumber: string;
  invoiceNumber: string;
  tankerNumber: string;
  driverName?: string | null;
  driverPhone?: string | null;
  deliveryTime?: string | null;
  status: PurchaseStatus;
  totalInvoiceAmount: number;
  totalInvoiceQuantity: number;
  totalReceivedQuantity: number;
  totalShortageQuantity: number;
  remarks?: string | null;
  invoiceDocumentUrl?: string | null;
  isStockUpdated: boolean;
  stockUpdatedAt?: string | null;
  createdById: string;
  verifiedById?: string | null;
  approvedById?: string | null;
  rejectedById?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt?: string;
  supplier?: Supplier;
  createdBy?: { id: string; fullName: string; role: UserRole };
  verifiedBy?: { id: string; fullName: string };
  approvedBy?: { id: string; fullName: string };
  rejectedBy?: { id: string; fullName: string };
  items?: PurchaseOrderItem[];
}

export interface StockLedgerEntry {
  id: string;
  tankId: string;
  fuelTypeId: string;
  transactionType: StockMovementType;
  referenceType?: string | null;
  referenceId?: string | null;
  quantityIn: number;
  quantityOut: number;
  balanceAfter: number;
  unitPrice?: number | null;
  description: string;
  recordedById: string;
  transactionDate: string;
  createdAt: string;
  tank?: Tank;
  fuelType?: FuelType;
  recordedBy?: { id: string; fullName: string; role: UserRole };
  purchaseOrder?: { invoiceNumber: string; tankerNumber: string };
}

export interface TankDipReading {
  id: string;
  tankId: string;
  readingDate: string;
  dipMm: number;
  waterDipMm?: number | null;
  convertedVolumeLiters: number;
  bookOpeningStock: number;
  bookReceipts: number;
  bookSales: number;
  bookTesting: number;
  bookAdjustments: number;
  expectedClosingStock: number;
  actualPhysicalStock: number;
  varianceLiters: number;
  readingSource: DipReadingSource;
  atgDeviceId?: string | null;
  atgTemperature?: number | null;
  remarks?: string | null;
  enteredById: string;
  verifiedById?: string | null;
  verifiedAt?: string | null;
  isAdjustmentApplied: boolean;
  createdAt: string;
  tank?: Tank;
  enteredBy?: { id: string; fullName: string; role?: UserRole };
  verifiedBy?: { id: string; fullName: string };
}

export interface StockAdjustment {
  id: string;
  tankId: string;
  fuelTypeId: string;
  adjustmentType: AdjustmentType;
  volumeLiters: number;
  reason: string;
  status: AdjustmentStatus;
  requestedById: string;
  approvedById?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  tank?: Tank;
  fuelType?: FuelType;
  requestedBy?: { id: string; fullName: string };
  approvedBy?: { id: string; fullName: string };
}

export interface TankStockSummary {
  tankId: string;
  tankName: string;
  identifier: string;
  fuelType?: FuelType;
  capacityLiters: number;
  minimumStockLiters: number;
  currentStockLiters: number;
  fillPercentage: number;
  isLowStock: boolean;
  openingStock: number;
  purchasedQuantity: number;
  netFuelSold: number;
  testingQuantity: number;
  approvedAdjustments: number;
  expectedClosingStock: number;
  actualPhysicalStock: number;
  stockVariance: number;
  latestDipReading?: TankDipReading | null;
}

// ----------------------------------------------------
// PHASE 4 - REPORTS & ANALYTICS TYPES
// ----------------------------------------------------

export interface DailySalesReportRecord {
  id: string;
  date: string;
  shiftName: string;
  sessionStatus: ShiftStatus;
  employeeName: string;
  machineNumber: string;
  nozzleNumber: string;
  fuelType: string;
  fuelCode: string;
  openingReading: number;
  closingReading: number;
  meterDifference: number;
  testingLiters: number;
  netLitresSold: number;
  fuelRate: number;
  salesAmount: number;
}

export interface DailySalesReportResponse {
  dateRange: { startDate: string; endDate: string };
  summary: {
    totalRecords: number;
    totalTestingLiters: number;
    totalMeterDifference: number;
    totalNetLitresSold: number;
    totalSalesAmount: number;
  };
  records: DailySalesReportRecord[];
}

export interface FinancialReportResponse {
  dateRange: { startDate: string; endDate: string };
  revenueByFuel: {
    petrolRevenue: number;
    petrolLitres: number;
    dieselRevenue: number;
    dieselLitres: number;
    otherFuelRevenue: number;
    otherFuelLitres: number;
    totalFuelRevenue: number;
    totalFuelLitres: number;
  };
  paymentCollections: {
    cash: number;
    upi: number;
    card: number;
    fleetCard: number;
    creditSales: number;
    other: number;
    totalCollected: number;
  };
  cashFlowAndPnL: {
    totalCreditCollectionsRecovered: number;
    totalExpenses: number;
    totalPurchaseCost: number;
    totalOutstandingCredit: number;
    netReconciliationDifference: number;
    netCashFlow: number;
  };
}

export interface EmployeeReportRecord {
  employeeId: string;
  fullName: string;
  role: UserRole;
  designation: string;
  status: CommonStatus;
  numberOfShifts: number;
  workingHours: number;
  totalLitres: number;
  totalSales: number;
  cashCollection: number;
  upiCollection: number;
  creditSales: number;
  shortageAndExcess: number;
}

export interface EmployeeReportResponse {
  dateRange: { startDate: string; endDate: string };
  employees: EmployeeReportRecord[];
}

export interface StockReportRecord {
  tankId: string;
  tankIdentifier: string;
  tankName: string;
  fuelCode: string;
  fuelName: string;
  capacityLiters: number;
  openingStock: number;
  purchases: number;
  sales: number;
  testing: number;
  adjustments: number;
  expectedClosing: number;
  physicalStock: number;
  difference: number;
  latestDipMm: number | null;
}

export interface StockReportResponse {
  dateRange: { startDate: string; endDate: string };
  tanks: StockReportRecord[];
}

export interface AuditLogEntry {
  id: string;
  entityName: string;
  entityId: string;
  action: string;
  previousData?: any;
  newData?: any;
  userId: string;
  ipAddress?: string | null;
  createdAt: string;
  user?: {
    id: string;
    fullName: string;
    role: UserRole;
    email?: string | null;
  };
}

export interface AuditLogResponse {
  logs: AuditLogEntry[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// ----------------------------------------------------
// AUTOMATIC DISCREPANCY DETECTION & ALERT SYSTEM
// ----------------------------------------------------

export type DiscrepancyCategory =
  | 'METER_READING'
  | 'FINANCIAL'
  | 'STOCK'
  | 'PURCHASE'
  | 'OPERATIONAL'
  | 'SECURITY';

export type DiscrepancyType =
  | 'OPENING_MISMATCH'
  | 'CLOSING_LOWER_THAN_OPENING'
  | 'UNUSUALLY_HIGH_SALES'
  | 'UNUSUALLY_LOW_SALES'
  | 'EXCESSIVE_TESTING'
  | 'PRICE_CALCULATION_MISMATCH'
  | 'PAYMENT_COLLECTION_MISMATCH'
  | 'CASH_VARIANCE'
  | 'DENOMINATION_MISMATCH'
  | 'STOCK_VARIANCE'
  | 'PURCHASE_QUANTITY_MISMATCH'
  | 'DUPLICATE_TRANSACTION'
  | 'DUPLICATE_SHIFT_SUBMISSION'
  | 'MISSING_SHIFT_CLOSING'
  | 'UNAPPROVED_HISTORICAL_CHANGE';

export type DiscrepancySeverity = 'INFORMATIONAL' | 'WARNING' | 'CRITICAL';

export type DiscrepancyStatus =
  | 'DETECTED'
  | 'ASSIGNED'
  | 'UNDER_REVIEW'
  | 'RESOLVED'
  | 'REJECTED';

export interface DiscrepancyThresholdConfig {
  id: string;
  maxTestingLitersPerShift: number;
  unusuallyHighSalesLiters: number;
  unusuallyLowSalesLiters: number;
  cashVarianceWarningThreshold: number;
  cashVarianceCriticalThreshold: number;
  stockDipToleranceLiters: number;
  purchaseQuantityToleranceLiters: number;
  shiftClosingGraceHours: number;
  priceCalculationTolerance: number;
  updatedById?: string | null;
  updatedAt: string;
}

export interface DiscrepancyResolutionLog {
  id: string;
  discrepancyId: string;
  action: string;
  fromStatus?: DiscrepancyStatus | null;
  toStatus: DiscrepancyStatus;
  remarks: string;
  performedById: string;
  performedAt: string;
  performedBy?: {
    id: string;
    fullName: string;
    role: UserRole;
  };
}

export interface DiscrepancyNotification {
  id: string;
  discrepancyId: string;
  recipientId: string;
  title: string;
  message: string;
  severity: DiscrepancySeverity;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
  discrepancy?: {
    id: string;
    discrepancyNumber: string;
    category: DiscrepancyCategory;
    severity: DiscrepancySeverity;
    status: DiscrepancyStatus;
  };
}

export interface DiscrepancyRecord {
  id: string;
  discrepancyNumber: string;
  category: DiscrepancyCategory;
  type: DiscrepancyType;
  severity: DiscrepancySeverity;
  title: string;
  description: string;
  expectedValue: string;
  actualValue: string;
  difference?: string | null;
  status: DiscrepancyStatus;
  shiftSessionId?: string | null;
  workerId?: string | null;
  dispenserId?: string | null;
  nozzleId?: string | null;
  tankId?: string | null;
  purchaseOrderId?: string | null;
  assignedManagerId?: string | null;
  detectedAt: string;
  resolvedAt?: string | null;
  resolvedById?: string | null;
  resolutionRemarks?: string | null;
  resolutionAction?: string | null;
  worker?: { id: string; fullName: string; role: UserRole; phone?: string } | null;
  assignedManager?: { id: string; fullName: string; role?: UserRole } | null;
  resolvedBy?: { id: string; fullName: string; role?: UserRole } | null;
  shiftSession?: {
    id: string;
    shiftMaster?: { name: string };
    settlement?: ShiftSettlement | null;
    cashReconciliation?: ShiftCashReconciliation | null;
  } | null;
  dispenser?: { id: string; machineNumber: string } | null;
  nozzle?: { id: string; nozzleNumber: string; fuelType?: FuelType } | null;
  tank?: { id: string; identifier: string; name: string; fuelType?: FuelType } | null;
  purchaseOrder?: { id: string; invoiceNumber: string; supplier?: Supplier } | null;
  history?: DiscrepancyResolutionLog[];
  notifications?: DiscrepancyNotification[];
}

export interface DiscrepancyStats {
  totalOpen: number;
  criticalAlerts: number;
  pendingReview: number;
  resolvedAlerts: number;
  rejectedAlerts: number;
  totalCount: number;
  categoryBreakdown: Record<string, number>;
}

// ----------------------------------------------------
// EMPLOYEE ATTENDANCE & SHIFT TRACKING TYPES
// ----------------------------------------------------

export type AttendanceStatus =
  | 'PRESENT'
  | 'LATE'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'LEAVE'
  | 'ON_LEAVE'
  | 'WEEKLY_OFF';

export type LeaveType = 'CASUAL' | 'SICK' | 'EARNED' | 'UNPAID' | 'OTHER';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface EmployeeAttendanceRecord {
  id: string;
  shiftSessionId?: string | null;
  shiftMasterId?: string | null;
  employeeId: string;
  attendanceDate: string;
  scheduledStartTime?: string | null;
  scheduledEndTime?: string | null;
  checkInTime: string;
  checkOutTime?: string | null;
  workingDurationMinutes?: number | null;
  isLate: boolean;
  lateMinutes: number;
  isEarlyDeparture: boolean;
  earlyDepartureMinutes: number;
  status: AttendanceStatus;
  overtimeMinutes: number;
  approvedOvertimeMinutes: number;
  overtimeApprovedById?: string | null;
  overtimeApprovedAt?: string | null;
  verifiedById?: string | null;
  verifiedAt?: string | null;
  remarks?: string | null;
  createdAt: string;
  updatedAt: string;
  employee: {
    id: string;
    fullName: string;
    phone: string;
    role: string;
    designation?: string | null;
  };
  shiftMaster?: ShiftMaster | null;
  shiftSession?: {
    id: string;
    status: string;
    shiftDate: string;
  } | null;
  verifiedBy?: { id: string; fullName: string } | null;
  overtimeApprovedBy?: { id: string; fullName: string } | null;
  corrections?: AttendanceCorrectionLog[];
}

export interface AttendanceCorrectionLog {
  id: string;
  attendanceId: string;
  correctedById: string;
  previousStatus: AttendanceStatus;
  newStatus: AttendanceStatus;
  previousCheckIn?: string | null;
  newCheckIn?: string | null;
  previousCheckOut?: string | null;
  newCheckOut?: string | null;
  previousOvertimeMinutes?: number | null;
  newOvertimeMinutes?: number | null;
  reason: string;
  createdAt: string;
  correctedBy: { fullName: string };
}

export interface AttendanceDailyResponse {
  records: EmployeeAttendanceRecord[];
  stats: {
    totalRecords: number;
    present: number;
    late: number;
    absent: number;
    halfDay: number;
    leave: number;
    weeklyOff: number;
    totalWorkingHours: number;
    totalOvertimeHours: number;
  };
  date: string;
}

export interface MonthlyEmployeeSummary {
  employee: {
    id: string;
    fullName: string;
    phone: string;
    role: string;
    designation?: string | null;
  };
  days: Record<number, {
    status: AttendanceStatus | 'NOT_MARKED';
    workingDurationMinutes: number;
    lateMinutes?: number;
    overtimeMinutes?: number;
    approvedOvertimeMinutes?: number;
    shiftName?: string;
  }>;
  metrics: {
    daysInMonth: number;
    workingDays: number;
    presentDays: number;
    lateDays: number;
    absentDays: number;
    halfDays: number;
    leaveDays: number;
    weeklyOffDays: number;
    totalWorkingHours: number;
    totalOvertimeHours: number;
    approvedOvertimeHours: number;
    attendancePercentage: number;
  };
}

export interface AttendanceMonthlyResponse {
  month: number;
  year: number;
  daysInMonth: number;
  employees: MonthlyEmployeeSummary[];
}

export interface EmployeeScheduleRecord {
  id: string;
  employeeId: string;
  shiftMasterId: string;
  effectiveDate: string;
  endDate?: string | null;
  dayOfWeek?: number | null;
  isRotational: boolean;
  rotationFrequency?: string | null;
  status: string;
  assignedById: string;
  createdAt: string;
  employee: { id: string; fullName: string; role: string };
  shiftMaster: ShiftMaster;
  assignedBy: { id: string; fullName: string };
}

export interface LeaveRequestRecord {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: LeaveStatus;
  appliedAt: string;
  approvedById?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  employee: { id: string; fullName: string; phone: string; role: string };
  approvedBy?: { id: string; fullName: string } | null;
}

// ----------------------------------------------------
// OWNER DAILY BUSINESS SUMMARY TYPES
// ----------------------------------------------------

export type DailySummaryStatus = 'PROVISIONAL' | 'FINALIZED';

export interface OwnerDailySummary {
  id: string;
  summaryDate: string;
  status: DailySummaryStatus;

  // Fuel Sales
  petrolLitersSold: number;
  petrolRevenue: number;
  dieselLitersSold: number;
  dieselRevenue: number;
  totalLitersSold: number;
  totalFuelSalesAmount: number;

  // Payments
  cashCollection: number;
  upiCollection: number;
  cardCollection: number;
  otherDigitalCollection: number;
  totalCollections: number;

  // Credit
  creditSalesAmount: number;
  creditPaymentsReceived: number;
  totalOutstandingCredit: number;

  // Expenses
  employeeExpenses: number;
  officeExpenses: number;
  otherExpenses: number;
  totalExpenses: number;

  // Stock
  petrolOpeningStock: number;
  petrolPurchases: number;
  petrolSalesStock: number;
  petrolExpectedClosing: number;
  petrolPhysicalStock?: number | null;
  petrolStockVariance?: number | null;

  dieselOpeningStock: number;
  dieselPurchases: number;
  dieselSalesStock: number;
  dieselExpectedClosing: number;
  dieselPhysicalStock?: number | null;
  dieselStockVariance?: number | null;

  // Staff & Shifts
  employeesScheduled: number;
  employeesPresent: number;
  employeesAbsent: number;
  shiftsCompleted: number;
  shiftsPending: number;
  pendingApprovals: number;

  // Financial Verification
  cashDifference: number;
  pendingReconciliations: number;
  unresolvedDiscrepancies: number;

  // Breakdowns
  machineBreakdown?: Array<{
    machineNumber: string;
    totalLiters: number;
    totalAmount: number;
    nozzles: Array<{
      nozzleNumber: string;
      fuelCode: string;
      opening: number;
      closing: number;
      testing: number;
      netLiters: number;
      amount: number;
    }>;
  }> | null;

  nozzleReadings?: Array<{
    machineNumber: string;
    nozzleNumber: string;
    fuelCode: string;
    openingReading: number;
    closingReading: number;
    testingLiters: number;
    netLiters: number;
    ratePerLiter: number;
    totalAmount: number;
  }> | null;

  // Audit
  isFinalized: boolean;
  finalizedAt?: string | null;
  finalizedById?: string | null;
  finalizedBy?: { id: string; fullName: string; role: string } | null;
  generatedAt: string;
  updatedAt: string;

  whatsappDispatched?: boolean;
  emailDispatched?: boolean;
}

export interface OwnerSummaryConfig {
  pumpName: string;
  companyName: string;
  dealerCode: string;
  currency: string;
  timezone: string;
  summaryGenerationTime: string;
  autoFinalizeBusinessDay: boolean;
}
