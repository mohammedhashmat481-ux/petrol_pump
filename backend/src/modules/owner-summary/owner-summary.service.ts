import { prisma } from '../../core/prisma.js';
import { NotFoundError, BadRequestError } from '../../core/errors.js';
import * as XLSX from 'xlsx';

export class OwnerSummaryService {
  /**
   * Helper: Normalize date to midnight UTC for @db.Date
   */
  public normalizeDate(d?: Date | string): Date {
    const date = d ? new Date(d) : new Date();
    return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  }

  /**
   * Retrieve Station Configuration for Owner Summary
   */
  public async getConfig() {
    let profile = await prisma.stationProfile.findFirst();
    if (!profile) {
      profile = await prisma.stationProfile.create({
        data: {
          pumpName: 'City Fuel Station',
          companyName: 'BPCL',
          dealerCode: 'DEALER-001',
          gstin: '07AAAAA0000A1Z5',
          addressLine: 'Forecourt Highway Road',
          city: 'Delhi',
          state: 'Delhi',
          pincode: '110001',
          phone: '+91 9876543210',
          currency: 'INR',
          timezone: 'Asia/Kolkata',
          summaryGenerationTime: '23:59',
          autoFinalizeBusinessDay: true
        }
      });
    }
    return {
      pumpName: profile.pumpName,
      companyName: profile.companyName,
      dealerCode: profile.dealerCode,
      currency: profile.currency,
      timezone: profile.timezone,
      summaryGenerationTime: profile.summaryGenerationTime,
      autoFinalizeBusinessDay: profile.autoFinalizeBusinessDay
    };
  }

  /**
   * Update Owner Summary Configuration
   */
  public async updateConfig(data: { summaryGenerationTime?: string; autoFinalizeBusinessDay?: boolean }) {
    const profile = await prisma.stationProfile.findFirst();
    if (!profile) {
      throw new NotFoundError('Station profile not found');
    }
    return await prisma.stationProfile.update({
      where: { id: profile.id },
      data: {
        summaryGenerationTime: data.summaryGenerationTime || undefined,
        autoFinalizeBusinessDay: data.autoFinalizeBusinessDay !== undefined ? data.autoFinalizeBusinessDay : undefined
      }
    });
  }

  /**
   * Generate or Refresh Owner Daily Business Summary
   * Idempotent: If already finalized, returns finalized record unless explicitly requested with finalize=true.
   */
  public async generateDailySummary(dateInput?: string | Date, options?: { finalize?: boolean; userId?: string }) {
    const targetDate = this.normalizeDate(dateInput);

    // 1. Check existing summary
    const existing = await prisma.ownerDailySummary.findUnique({
      where: { summaryDate: targetDate },
      include: { finalizedBy: { select: { id: true, fullName: true, role: true } } }
    });

    if (existing && existing.isFinalized && !options?.finalize) {
      return existing;
    }

    // Date range bounds for relational lookups
    const nextDay = new Date(targetDate);
    nextDay.setDate(nextDay.getDate() + 1);

    // 2. Run all independent business summary queries concurrently with DB aggregations
    const [
      fuelTypes,
      shiftSessions,
      creditSalesAgg,
      creditPaymentsAgg,
      outstandingCreditAgg,
      expenseGroups,
      purchaseItems,
      tanks,
      dipReadings,
      attendanceGroups,
      openDiscrepancies
    ] = await Promise.all([
      prisma.fuelType.findMany({ select: { id: true, code: true, name: true } }),
      prisma.shiftSession.findMany({
        where: { shiftDate: targetDate },
        include: {
          readings: {
            include: {
              nozzle: {
                include: {
                  fuelType: { select: { id: true, code: true, name: true } },
                  dispenser: { select: { id: true, machineNumber: true } }
                }
              }
            }
          },
          payments: { select: { paymentMode: true, amount: true } },
          cashReconciliation: { select: { varianceAmount: true } }
        }
      }),
      prisma.creditSaleTransaction.aggregate({
        where: { createdAt: { gte: targetDate, lt: nextDay } },
        _sum: { totalAmount: true }
      }),
      prisma.creditPayment.aggregate({
        where: { paymentDate: { gte: targetDate, lt: nextDay } },
        _sum: { amountPaid: true }
      }),
      prisma.creditCustomer.aggregate({
        where: { isActive: true },
        _sum: { currentBalance: true }
      }),
      prisma.expense.groupBy({
        by: ['category'],
        where: { createdAt: { gte: targetDate, lt: nextDay } },
        _sum: { amount: true }
      }),
      prisma.purchaseOrderItem.findMany({
        where: {
          purchaseOrder: {
            purchaseDate: { gte: targetDate, lt: nextDay },
            status: 'APPROVED'
          }
        },
        select: {
          fuelTypeId: true,
          actualReceivedQuantity: true,
          fuelType: { select: { code: true } }
        }
      }),
      prisma.tank.findMany({
        select: {
          id: true,
          fuelTypeId: true,
          currentStockLiters: true,
          fuelType: { select: { code: true } }
        }
      }),
      prisma.tankDipReading.findMany({
        where: { readingDate: { gte: targetDate, lt: nextDay } },
        select: { tankId: true, convertedVolumeLiters: true }
      }),
      prisma.employeeAttendance.groupBy({
        by: ['status'],
        where: { attendanceDate: targetDate },
        _count: { id: true }
      }),
      prisma.discrepancyRecord.count({
        where: { status: { in: ['DETECTED', 'ASSIGNED', 'UNDER_REVIEW'] } }
      })
    ]);

    const msFuel = fuelTypes.find((f) => f.code === 'MS' || f.name.toLowerCase().includes('petrol'));
    const hsdFuel = fuelTypes.find((f) => f.code === 'HSD' || f.name.toLowerCase().includes('diesel'));

    // 3. FUEL SALES & NOZZLE READINGS
    let petrolLitersSold = 0;
    let petrolRevenue = 0;
    let dieselLitersSold = 0;
    let dieselRevenue = 0;

    const machineMap = new Map<string, { machineNumber: string; totalLiters: number; totalAmount: number; nozzles: any[] }>();
    const nozzleReadingsList: any[] = [];

    for (const session of shiftSessions) {
      for (const reading of session.readings) {
        const netLiters = Number(reading.netDispensedLiters || 0);
        const amount = Number(reading.grossAmount || 0);
        const isPetrol = reading.nozzle.fuelTypeId === msFuel?.id || reading.nozzle.fuelType?.code === 'MS';
        const isDiesel = reading.nozzle.fuelTypeId === hsdFuel?.id || reading.nozzle.fuelType?.code === 'HSD';

        if (isPetrol) {
          petrolLitersSold += netLiters;
          petrolRevenue += amount;
        } else if (isDiesel) {
          dieselLitersSold += netLiters;
          dieselRevenue += amount;
        }

        const machineId = reading.nozzle.dispenserId;
        const machineNum = reading.nozzle.dispenser.machineNumber;
        if (!machineMap.has(machineId)) {
          machineMap.set(machineId, { machineNumber: machineNum, totalLiters: 0, totalAmount: 0, nozzles: [] });
        }
        const mEntry = machineMap.get(machineId)!;
        mEntry.totalLiters += netLiters;
        mEntry.totalAmount += amount;
        mEntry.nozzles.push({
          nozzleNumber: reading.nozzle.nozzleNumber,
          fuelCode: reading.nozzle.fuelType?.code || 'FUEL',
          opening: Number(reading.openingMeter),
          closing: Number(reading.closingMeter || 0),
          testing: Number(reading.testingLiters || 0),
          netLiters,
          amount
        });

        nozzleReadingsList.push({
          sessionId: session.id,
          machineNumber: machineNum,
          nozzleNumber: reading.nozzle.nozzleNumber,
          fuelCode: reading.nozzle.fuelType?.code || 'FUEL',
          openingReading: Number(reading.openingMeter),
          closingReading: Number(reading.closingMeter || 0),
          testingLiters: Number(reading.testingLiters || 0),
          netLiters,
          ratePerLiter: Number(reading.pricePerLiter || 0),
          totalAmount: amount
        });
      }
    }

    const totalLitersSold = petrolLitersSold + dieselLitersSold;
    const totalFuelSalesAmount = petrolRevenue + dieselRevenue;

    // 4. PAYMENT COLLECTIONS (Cash vs Digital)
    let cashCollection = 0;
    let upiCollection = 0;
    let cardCollection = 0;
    let otherDigitalCollection = 0;

    for (const session of shiftSessions) {
      for (const p of session.payments) {
        const amt = Number(p.amount);
        const mode = p.paymentMode;
        if (mode === 'CASH') {
          cashCollection += amt;
        } else if (mode === 'UPI') {
          upiCollection += amt;
        } else if (mode === 'DEBIT_CARD' || mode === 'CREDIT_CARD' || mode === 'FLEET_CARD') {
          cardCollection += amt;
        } else {
          otherDigitalCollection += amt;
        }
      }
    }

    const totalCollections = cashCollection + upiCollection + cardCollection + otherDigitalCollection;

    // 5. CREDIT (UDHAAR) SALES & PAYMENTS
    const creditSalesAmount = Number(creditSalesAgg._sum.totalAmount || 0);
    const creditPaymentsReceived = Number(creditPaymentsAgg._sum.amountPaid || 0);
    const totalOutstandingCredit = Number(outstandingCreditAgg._sum.currentBalance || 0);

    // 6. EXPENSES
    let employeeExpenses = 0;
    let officeExpenses = 0;
    let otherExpenses = 0;

    for (const grp of expenseGroups) {
      const amt = Number(grp._sum.amount || 0);
      if (grp.category === 'EMPLOYEE_EXPENSE') employeeExpenses += amt;
      else if (grp.category === 'OFFICE_EXPENSE') officeExpenses += amt;
      else otherExpenses += amt;
    }
    const totalExpenses = employeeExpenses + officeExpenses + otherExpenses;

    // 7. STOCK AUDIT (Petrol MS & Diesel HSD)
    let petrolPurchases = 0;
    let dieselPurchases = 0;
    for (const item of purchaseItems) {
      const isPetrol = item.fuelTypeId === msFuel?.id || item.fuelType?.code === 'MS';
      const isDiesel = item.fuelTypeId === hsdFuel?.id || item.fuelType?.code === 'HSD';
      if (isPetrol) petrolPurchases += Number(item.actualReceivedQuantity);
      if (isDiesel) dieselPurchases += Number(item.actualReceivedQuantity);
    }

    const msTanks = tanks.filter((t) => t.fuelTypeId === msFuel?.id || t.fuelType?.code === 'MS');
    const hsdTanks = tanks.filter((t) => t.fuelTypeId === hsdFuel?.id || t.fuelType?.code === 'HSD');

    const msCurrentStockSum = msTanks.reduce((acc, t) => acc + Number(t.currentStockLiters), 0);
    const hsdCurrentStockSum = hsdTanks.reduce((acc, t) => acc + Number(t.currentStockLiters), 0);

    const petrolOpeningStock = Math.max(0, msCurrentStockSum - petrolPurchases + petrolLitersSold);
    const dieselOpeningStock = Math.max(0, hsdCurrentStockSum - dieselPurchases + dieselLitersSold);

    const petrolExpectedClosing = Math.max(0, petrolOpeningStock + petrolPurchases - petrolLitersSold);
    const dieselExpectedClosing = Math.max(0, dieselOpeningStock + dieselPurchases - dieselLitersSold);

    let petrolPhysicalStock: number | null = null;
    let dieselPhysicalStock: number | null = null;

    for (const dip of dipReadings) {
      const isPetrol = msTanks.some((t) => t.id === dip.tankId);
      const isDiesel = hsdTanks.some((t) => t.id === dip.tankId);
      if (isPetrol) {
        petrolPhysicalStock = (petrolPhysicalStock || 0) + Number(dip.convertedVolumeLiters);
      }
      if (isDiesel) {
        dieselPhysicalStock = (dieselPhysicalStock || 0) + Number(dip.convertedVolumeLiters);
      }
    }

    const petrolStockVariance = petrolPhysicalStock !== null ? petrolPhysicalStock - petrolExpectedClosing : null;
    const dieselStockVariance = dieselPhysicalStock !== null ? dieselPhysicalStock - dieselExpectedClosing : null;

    // 8. STAFF & SHIFTS
    let employeesScheduled = 0;
    let employeesPresent = 0;
    let employeesAbsent = 0;
    for (const grp of attendanceGroups) {
      const cnt = grp._count.id;
      employeesScheduled += cnt;
      if (['PRESENT', 'LATE', 'HALF_DAY'].includes(grp.status)) employeesPresent += cnt;
      if (grp.status === 'ABSENT') employeesAbsent += cnt;
    }

    const shiftsCompleted = shiftSessions.filter((s) => ['APPROVED', 'CLOSED'].includes(s.status)).length;
    const shiftsPending = shiftSessions.filter((s) => ['SCHEDULED', 'STARTED', 'SUBMITTED', 'UNDER_VERIFICATION'].includes(s.status)).length;
    const pendingApprovals = shiftSessions.filter((s) => ['SUBMITTED', 'UNDER_VERIFICATION'].includes(s.status)).length;

    // 9. FINANCIAL RECONCILIATION & DISCREPANCIES
    let cashDifference = 0;
    let pendingReconciliations = 0;

    for (const session of shiftSessions) {
      if (session.cashReconciliation) {
        cashDifference += Number(session.cashReconciliation.varianceAmount || 0);
      } else {
        pendingReconciliations++;
      }
    }

    // 10. UPSERT IDEMPOTENT SUMMARY RECORD
    const isFinalizing = Boolean(options?.finalize);
    const summaryStatus = isFinalizing ? 'FINALIZED' : (existing?.status || 'PROVISIONAL');

    const summary = await prisma.ownerDailySummary.upsert({
      where: { summaryDate: targetDate },
      update: {
        status: summaryStatus,
        petrolLitersSold,
        petrolRevenue,
        dieselLitersSold,
        dieselRevenue,
        totalLitersSold,
        totalFuelSalesAmount,

        cashCollection,
        upiCollection,
        cardCollection,
        otherDigitalCollection,
        totalCollections,

        creditSalesAmount,
        creditPaymentsReceived,
        totalOutstandingCredit,

        employeeExpenses,
        officeExpenses,
        otherExpenses,
        totalExpenses,

        petrolOpeningStock,
        petrolPurchases,
        petrolSalesStock: petrolLitersSold,
        petrolExpectedClosing,
        petrolPhysicalStock,
        petrolStockVariance,

        dieselOpeningStock,
        dieselPurchases,
        dieselSalesStock: dieselLitersSold,
        dieselExpectedClosing,
        dieselPhysicalStock,
        dieselStockVariance,

        employeesScheduled,
        employeesPresent,
        employeesAbsent,
        shiftsCompleted,
        shiftsPending,
        pendingApprovals,

        cashDifference,
        pendingReconciliations,
        unresolvedDiscrepancies: openDiscrepancies,

        machineBreakdown: Array.from(machineMap.values()),
        nozzleReadings: nozzleReadingsList,

        isFinalized: isFinalizing || existing?.isFinalized || false,
        finalizedAt: isFinalizing ? new Date() : existing?.finalizedAt,
        finalizedById: isFinalizing ? options?.userId : existing?.finalizedById
      },
      create: {
        summaryDate: targetDate,
        status: summaryStatus,
        petrolLitersSold,
        petrolRevenue,
        dieselLitersSold,
        dieselRevenue,
        totalLitersSold,
        totalFuelSalesAmount,

        cashCollection,
        upiCollection,
        cardCollection,
        otherDigitalCollection,
        totalCollections,

        creditSalesAmount,
        creditPaymentsReceived,
        totalOutstandingCredit,

        employeeExpenses,
        officeExpenses,
        otherExpenses,
        totalExpenses,

        petrolOpeningStock,
        petrolPurchases,
        petrolSalesStock: petrolLitersSold,
        petrolExpectedClosing,
        petrolPhysicalStock,
        petrolStockVariance,

        dieselOpeningStock,
        dieselPurchases,
        dieselSalesStock: dieselLitersSold,
        dieselExpectedClosing,
        dieselPhysicalStock,
        dieselStockVariance,

        employeesScheduled,
        employeesPresent,
        employeesAbsent,
        shiftsCompleted,
        shiftsPending,
        pendingApprovals,

        cashDifference,
        pendingReconciliations,
        unresolvedDiscrepancies: openDiscrepancies,

        machineBreakdown: Array.from(machineMap.values()),
        nozzleReadings: nozzleReadingsList,

        isFinalized: isFinalizing,
        finalizedAt: isFinalizing ? new Date() : null,
        finalizedById: isFinalizing ? options?.userId : null
      },
      include: {
        finalizedBy: { select: { id: true, fullName: true, role: true } }
      }
    });

    return summary;
  }

  /**
   * Finalize a business day summary
   */
  public async finalizeDay(dateStr: string, userId: string) {
    return await this.generateDailySummary(dateStr, { finalize: true, userId });
  }

  /**
   * Get latest summary or specific date
   */
  public async getSummary(dateStr?: string) {
    const targetDate = dateStr ? this.normalizeDate(dateStr) : this.normalizeDate();

    let summary = await prisma.ownerDailySummary.findUnique({
      where: { summaryDate: targetDate },
      include: { finalizedBy: { select: { id: true, fullName: true, role: true } } }
    });

    // If summary doesn't exist or is still provisional, refresh it with live forecourt metrics
    if (!summary || !summary.isFinalized) {
      summary = await this.generateDailySummary(targetDate);
    }

    return summary;
  }

  /**
   * History of past business summaries
   */
  public async getHistory(limit = 30) {
    return await prisma.ownerDailySummary.findMany({
      orderBy: { summaryDate: 'desc' },
      take: limit,
      include: {
        finalizedBy: { select: { id: true, fullName: true, role: true } }
      }
    });
  }

  /**
   * Export Owner Daily Summary to Excel (.xlsx)
   */
  public async exportToExcel(dateStr?: string): Promise<Buffer> {
    const summary = await this.getSummary(dateStr);
    const dateFormatted = new Date(summary.summaryDate).toLocaleDateString('en-IN');

    const workbook = XLSX.utils.book_new();

    // Sheet 1: Executive KPI Summary
    const executiveData = [
      { Metric: 'Petrol Pump Business Day Summary', Value: dateFormatted },
      { Metric: 'Status', Value: summary.status },
      { Metric: 'Generated At', Value: new Date(summary.generatedAt).toLocaleString('en-IN') },
      { Metric: '', Value: '' },
      { Metric: '--- FUEL SALES ---', Value: '' },
      { Metric: 'Petrol (MS) Litres Sold', Value: Number(summary.petrolLitersSold) },
      { Metric: 'Petrol Revenue (₹)', Value: Number(summary.petrolRevenue) },
      { Metric: 'Diesel (HSD) Litres Sold', Value: Number(summary.dieselLitersSold) },
      { Metric: 'Diesel Revenue (₹)', Value: Number(summary.dieselRevenue) },
      { Metric: 'Total Fuel Volume (Litres)', Value: Number(summary.totalLitersSold) },
      { Metric: 'Total Fuel Revenue (₹)', Value: Number(summary.totalFuelSalesAmount) },
      { Metric: '', Value: '' },
      { Metric: '--- PAYMENT COLLECTIONS ---', Value: '' },
      { Metric: 'Physical Cash Collection (₹)', Value: Number(summary.cashCollection) },
      { Metric: 'UPI & QR Digital Collection (₹)', Value: Number(summary.upiCollection) },
      { Metric: 'Card / POS Collection (₹)', Value: Number(summary.cardCollection) },
      { Metric: 'Other Digital Collection (₹)', Value: Number(summary.otherDigitalCollection) },
      { Metric: 'Total Collections (₹)', Value: Number(summary.totalCollections) },
      { Metric: '', Value: '' },
      { Metric: '--- CREDIT & RECOVERY ---', Value: '' },
      { Metric: 'Credit (Udhaar) Sales Today (₹)', Value: Number(summary.creditSalesAmount) },
      { Metric: 'Credit Payments Recovered (₹)', Value: Number(summary.creditPaymentsReceived) },
      { Metric: 'Total Outstanding Customer Credit (₹)', Value: Number(summary.totalOutstandingCredit) },
      { Metric: '', Value: '' },
      { Metric: '--- EXPENSES ---', Value: '' },
      { Metric: 'Staff / Employee Expenses (₹)', Value: Number(summary.employeeExpenses) },
      { Metric: 'Office Expenses (₹)', Value: Number(summary.officeExpenses) },
      { Metric: 'Other Forecourt Expenses (₹)', Value: Number(summary.otherExpenses) },
      { Metric: 'Total Daily Expenses (₹)', Value: Number(summary.totalExpenses) },
      { Metric: '', Value: '' },
      { Metric: '--- FINANCIAL RECONCILIATION ---', Value: '' },
      { Metric: 'Cash Difference / Variance (₹)', Value: Number(summary.cashDifference) },
      { Metric: 'Pending Shift Reconciliations', Value: summary.pendingReconciliations },
      { Metric: 'Unresolved Discrepancies', Value: summary.unresolvedDiscrepancies }
    ];
    const wsExecutive = XLSX.utils.json_to_sheet(executiveData);
    XLSX.utils.book_append_sheet(workbook, wsExecutive, 'Executive Summary');

    // Sheet 2: Stock Audit
    const stockData = [
      {
        Fuel: 'Petrol (Motor Spirit)',
        'Opening Stock (L)': Number(summary.petrolOpeningStock),
        'Purchases Received (L)': Number(summary.petrolPurchases),
        'Dispensed Sales (L)': Number(summary.petrolSalesStock),
        'Expected Closing Stock (L)': Number(summary.petrolExpectedClosing),
        'Physical DIP Stock (L)': summary.petrolPhysicalStock ? Number(summary.petrolPhysicalStock) : 'Not Recorded',
        'Stock Variance (L)': summary.petrolStockVariance !== null ? Number(summary.petrolStockVariance) : 'N/A'
      },
      {
        Fuel: 'Diesel (High Speed Diesel)',
        'Opening Stock (L)': Number(summary.dieselOpeningStock),
        'Purchases Received (L)': Number(summary.dieselPurchases),
        'Dispensed Sales (L)': Number(summary.dieselSalesStock),
        'Expected Closing Stock (L)': Number(summary.dieselExpectedClosing),
        'Physical DIP Stock (L)': summary.dieselPhysicalStock ? Number(summary.dieselPhysicalStock) : 'Not Recorded',
        'Stock Variance (L)': summary.dieselStockVariance !== null ? Number(summary.dieselStockVariance) : 'N/A'
      }
    ];
    const wsStock = XLSX.utils.json_to_sheet(stockData);
    XLSX.utils.book_append_sheet(workbook, wsStock, 'Stock & Tank Audit');

    // Sheet 3: Nozzle Readings Breakdown
    const nozzleReadings = Array.isArray(summary.nozzleReadings) ? (summary.nozzleReadings as any[]) : [];
    if (nozzleReadings.length > 0) {
      const nozzleData = nozzleReadings.map((n) => ({
        Machine: n.machineNumber,
        Nozzle: n.nozzleNumber,
        Fuel: n.fuelCode,
        'Opening Reading': n.openingReading,
        'Closing Reading': n.closingReading,
        'Testing Litres': n.testingLiters,
        'Net Litres Sold': n.netLiters,
        'Rate/L (₹)': n.ratePerLiter,
        'Sales Amount (₹)': n.totalAmount
      }));
      const wsNozzles = XLSX.utils.json_to_sheet(nozzleData);
      XLSX.utils.book_append_sheet(workbook, wsNozzles, 'Forecourt Meter Readings');
    }

    // Sheet 4: Staff & Shifts
    const staffData = [
      { Metric: 'Employees Scheduled', Count: summary.employeesScheduled },
      { Metric: 'Employees Present', Count: summary.employeesPresent },
      { Metric: 'Employees Absent', Count: summary.employeesAbsent },
      { Metric: 'Shifts Completed', Count: summary.shiftsCompleted },
      { Metric: 'Shifts In-Progress / Pending', Count: summary.shiftsPending },
      { Metric: 'Shifts Awaiting Manager Approval', Count: summary.pendingApprovals }
    ];
    const wsStaff = XLSX.utils.json_to_sheet(staffData);
    XLSX.utils.book_append_sheet(workbook, wsStaff, 'Staff & Operations');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    return buffer as Buffer;
  }
}

export const ownerSummaryService = new OwnerSummaryService();
