import { prisma } from '../../core/prisma.js';

export type ReportingPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export interface DateRange {
  startDate: Date;
  endDate: Date;
}

/**
 * Resolves date boundaries based on business period or custom bounds (Asia/Kolkata timezone friendly)
 */
export function getDateRange(
  period?: string,
  startDateStr?: string,
  endDateStr?: string
): DateRange {
  const now = new Date();

  if (period === 'custom' && startDateStr && endDateStr) {
    const start = new Date(startDateStr);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDateStr);
    end.setHours(23, 59, 59, 999);
    return { startDate: start, endDate: end };
  }

  if (period === 'weekly') {
    const start = new Date(now);
    start.setDate(now.getDate() - 7);
    start.setHours(0, 0, 0, 0);
    return { startDate: start, endDate: now };
  }

  if (period === 'monthly') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    start.setHours(0, 0, 0, 0);
    return { startDate: start, endDate: now };
  }

  if (period === 'yearly') {
    const start = new Date(now.getFullYear(), 0, 1);
    start.setHours(0, 0, 0, 0);
    return { startDate: start, endDate: now };
  }

  // Default: Daily (Today)
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return { startDate: start, endDate: end };
}

// ----------------------------------------------------
// 1. DAILY SALES REPORT
// ----------------------------------------------------
export async function getDailySalesReport(
  dateRange: DateRange,
  filters?: { machineId?: string; fuelTypeId?: string; employeeId?: string }
) {
  const where: any = {
    shiftSession: {
      shiftDate: {
        gte: dateRange.startDate,
        lte: dateRange.endDate
      }
    }
  };

  if (filters?.employeeId) {
    where.attendantId = filters.employeeId;
  }
  if (filters?.machineId) {
    where.nozzle = { dispenserId: filters.machineId };
  }
  if (filters?.fuelTypeId) {
    where.nozzle = { ...(where.nozzle || {}), fuelTypeId: filters.fuelTypeId };
  }

  const [aggregates, readings] = await Promise.all([
    prisma.nozzleShiftReading.aggregate({
      where,
      _sum: {
        testingLiters: true,
        meterDifference: true,
        netDispensedLiters: true,
        grossAmount: true
      }
    }),
    prisma.nozzleShiftReading.findMany({
      where,
      take: 1000,
      orderBy: [{ shiftSession: { shiftDate: 'desc' } }, { nozzle: { nozzleNumber: 'asc' } }],
      include: {
        shiftSession: {
          include: {
            shiftMaster: true,
            openedBy: { select: { id: true, fullName: true } }
          }
        },
        attendant: { select: { id: true, fullName: true } },
        nozzle: {
          include: {
            dispenser: true,
            fuelType: true
          }
        }
      }
    })
  ]);

  const totalTestingLiters = Number(aggregates._sum.testingLiters || 0);
  const totalMeterDifference = Number(aggregates._sum.meterDifference || 0);
  const totalNetLitresSold = Number(aggregates._sum.netDispensedLiters || 0);
  const totalSalesAmount = Number(aggregates._sum.grossAmount || 0);

  const records = readings.map((r) => ({
    id: r.id,
    date: r.shiftSession.shiftDate,
    shiftName: r.shiftSession.shiftMaster.name,
    sessionStatus: r.shiftSession.status,
    employeeName: r.attendant?.fullName || r.shiftSession.openedBy.fullName,
    machineNumber: r.nozzle.dispenser.machineNumber,
    nozzleNumber: r.nozzle.nozzleNumber,
    fuelType: r.nozzle.fuelType.name,
    fuelCode: r.nozzle.fuelType.code,
    openingReading: Number(r.openingMeter),
    closingReading: Number(r.closingMeter),
    meterDifference: Number(r.meterDifference),
    testingLiters: Number(r.testingLiters),
    netLitresSold: Number(r.netDispensedLiters),
    fuelRate: Number(r.pricePerLiter),
    salesAmount: Number(r.grossAmount)
  }));

  return {
    dateRange,
    summary: {
      totalRecords: records.length,
      totalTestingLiters: Math.round(totalTestingLiters * 1000) / 1000,
      totalMeterDifference: Math.round(totalMeterDifference * 1000) / 1000,
      totalNetLitresSold: Math.round(totalNetLitresSold * 1000) / 1000,
      totalSalesAmount: Math.round(totalSalesAmount * 100) / 100
    },
    records
  };
}

// ----------------------------------------------------
// 2. FINANCIAL REPORT (Parallel DB aggregations)
// ----------------------------------------------------
export async function getFinancialReport(dateRange: DateRange) {
  const [
    readings,
    paymentGroups,
    creditPaymentsAgg,
    expensesAgg,
    purchasesAgg,
    creditCustomersAgg,
    settlementsAgg
  ] = await Promise.all([
    prisma.nozzleShiftReading.findMany({
      where: {
        shiftSession: {
          shiftDate: { gte: dateRange.startDate, lte: dateRange.endDate }
        }
      },
      select: {
        grossAmount: true,
        netDispensedLiters: true,
        nozzle: {
          select: {
            fuelType: { select: { code: true } }
          }
        }
      }
    }),
    prisma.shiftPaymentTransaction.groupBy({
      by: ['paymentMode'],
      where: {
        createdAt: { gte: dateRange.startDate, lte: dateRange.endDate }
      },
      _sum: { amount: true }
    }),
    prisma.creditPayment.aggregate({
      where: {
        paymentDate: { gte: dateRange.startDate, lte: dateRange.endDate }
      },
      _sum: { amountPaid: true }
    }),
    prisma.expense.aggregate({
      where: {
        createdAt: { gte: dateRange.startDate, lte: dateRange.endDate },
        status: 'APPROVED'
      },
      _sum: { amount: true }
    }),
    prisma.purchaseOrder.aggregate({
      where: {
        purchaseDate: { gte: dateRange.startDate, lte: dateRange.endDate },
        status: 'APPROVED'
      },
      _sum: { totalInvoiceAmount: true }
    }),
    prisma.creditCustomer.aggregate({
      _sum: { currentBalance: true }
    }),
    prisma.shiftSettlement.aggregate({
      where: {
        reconciledAt: { gte: dateRange.startDate, lte: dateRange.endDate }
      },
      _sum: { varianceAmount: true }
    })
  ]);

  let petrolRevenue = 0;
  let petrolLitres = 0;
  let dieselRevenue = 0;
  let dieselLitres = 0;
  let otherFuelRevenue = 0;
  let otherFuelLitres = 0;

  readings.forEach((r) => {
    const code = r.nozzle.fuelType.code;
    const amount = Number(r.grossAmount);
    const litres = Number(r.netDispensedLiters);

    if (code === 'MS' || code === 'SPEED' || code === 'PETROL') {
      petrolRevenue += amount;
      petrolLitres += litres;
    } else if (code === 'HSD' || code === 'DIESEL') {
      dieselRevenue += amount;
      dieselLitres += litres;
    } else {
      otherFuelRevenue += amount;
      otherFuelLitres += litres;
    }
  });

  const totalFuelRevenue = petrolRevenue + dieselRevenue + otherFuelRevenue;
  const totalFuelLitres = petrolLitres + dieselLitres + otherFuelLitres;

  let cashCollection = 0;
  let upiCollection = 0;
  let debitCardCollection = 0;
  let creditCardCollection = 0;
  let fleetCardCollection = 0;
  let creditSalesAmount = 0;
  let otherPayments = 0;

  for (const p of paymentGroups) {
    const amt = Number(p._sum.amount || 0);
    if (p.paymentMode === 'CASH') cashCollection += amt;
    else if (p.paymentMode === 'UPI') upiCollection += amt;
    else if (p.paymentMode === 'DEBIT_CARD') debitCardCollection += amt;
    else if (p.paymentMode === 'CREDIT_CARD') creditCardCollection += amt;
    else if (p.paymentMode === 'FLEET_CARD') fleetCardCollection += amt;
    else if (p.paymentMode === 'CREDIT_UDHAAR') creditSalesAmount += amt;
    else otherPayments += amt;
  }

  const cardCollection = debitCardCollection + creditCardCollection;
  const totalCreditCollectionsRecovered = Number(creditPaymentsAgg._sum.amountPaid || 0);
  const totalExpenses = Number(expensesAgg._sum.amount || 0);
  const totalPurchaseCost = Number(purchasesAgg._sum.totalInvoiceAmount || 0);
  const totalOutstandingCredit = Number(creditCustomersAgg._sum.currentBalance || 0);
  const netReconciliationDifference = Number(settlementsAgg._sum.varianceAmount || 0);

  return {
    dateRange,
    revenueByFuel: {
      petrolRevenue: Math.round(petrolRevenue * 100) / 100,
      petrolLitres: Math.round(petrolLitres * 1000) / 1000,
      dieselRevenue: Math.round(dieselRevenue * 100) / 100,
      dieselLitres: Math.round(dieselLitres * 1000) / 1000,
      otherFuelRevenue: Math.round(otherFuelRevenue * 100) / 100,
      otherFuelLitres: Math.round(otherFuelLitres * 1000) / 1000,
      totalFuelRevenue: Math.round(totalFuelRevenue * 100) / 100,
      totalFuelLitres: Math.round(totalFuelLitres * 1000) / 1000
    },
    paymentCollections: {
      cash: Math.round(cashCollection * 100) / 100,
      upi: Math.round(upiCollection * 100) / 100,
      card: Math.round(cardCollection * 100) / 100,
      fleetCard: Math.round(fleetCardCollection * 100) / 100,
      creditSales: Math.round(creditSalesAmount * 100) / 100,
      other: Math.round(otherPayments * 100) / 100,
      totalCollected: Math.round(
        (cashCollection + upiCollection + cardCollection + fleetCardCollection + otherPayments) * 100
      ) / 100
    },
    cashFlowAndPnL: {
      totalCreditCollectionsRecovered: Math.round(totalCreditCollectionsRecovered * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      totalPurchaseCost: Math.round(totalPurchaseCost * 100) / 100,
      totalOutstandingCredit: Math.round(totalOutstandingCredit * 100) / 100,
      netReconciliationDifference: Math.round(netReconciliationDifference * 100) / 100,
      netCashFlow: Math.round(
        (cashCollection + upiCollection + cardCollection + totalCreditCollectionsRecovered - totalExpenses - totalPurchaseCost) * 100
      ) / 100
    }
  };
}

// ----------------------------------------------------
// 3. EMPLOYEE PERFORMANCE REPORT
// ----------------------------------------------------
export async function getEmployeeReport(dateRange: DateRange) {
  const users = await prisma.user.findMany({
    orderBy: { fullName: 'asc' },
    include: {
      attendanceRecords: {
        where: {
          attendanceDate: { gte: dateRange.startDate, lte: dateRange.endDate }
        }
      },
      meterReadings: {
        where: {
          shiftSession: {
            shiftDate: { gte: dateRange.startDate, lte: dateRange.endDate }
          }
        }
      },
      openedShifts: {
        where: {
          shiftDate: { gte: dateRange.startDate, lte: dateRange.endDate }
        },
        include: {
          settlement: true,
          payments: true,
          creditSales: true
        }
      }
    }
  });

  const employeeStats = users.map((u) => {
    const shiftsCount = u.openedShifts.length;

    // Working hours
    let totalWorkingHours = 0;
    u.attendanceRecords.forEach((att) => {
      if (att.checkInTime && att.checkOutTime) {
        const diffMs = new Date(att.checkOutTime).getTime() - new Date(att.checkInTime).getTime();
        totalWorkingHours += Math.max(0, diffMs / (1000 * 60 * 60));
      } else if (att.status === 'PRESENT') {
        totalWorkingHours += 8; // Default standard shift duration
      }
    });

    // Sales volume and revenue
    let totalLitres = 0;
    let totalSales = 0;
    u.meterReadings.forEach((r) => {
      totalLitres += Number(r.netDispensedLiters);
      totalSales += Number(r.grossAmount);
    });

    // Payments collected
    let cashCollection = 0;
    let upiCollection = 0;
    let creditSales = 0;
    let varianceAmount = 0;

    u.openedShifts.forEach((s) => {
      s.payments.forEach((p) => {
        if (p.paymentMode === 'CASH') cashCollection += Number(p.amount);
        else if (p.paymentMode === 'UPI') upiCollection += Number(p.amount);
      });
      s.creditSales.forEach((cs) => {
        creditSales += Number(cs.totalAmount);
      });
      if (s.settlement) {
        varianceAmount += Number(s.settlement.varianceAmount);
      }
    });

    return {
      employeeId: u.id,
      fullName: u.fullName,
      role: u.role,
      designation: u.designation || 'ATTENDANT',
      status: u.status,
      numberOfShifts: shiftsCount,
      workingHours: Math.round(totalWorkingHours * 10) / 10,
      totalLitres: Math.round(totalLitres * 1000) / 1000,
      totalSales: Math.round(totalSales * 100) / 100,
      cashCollection: Math.round(cashCollection * 100) / 100,
      upiCollection: Math.round(upiCollection * 100) / 100,
      creditSales: Math.round(creditSales * 100) / 100,
      shortageAndExcess: Math.round(varianceAmount * 100) / 100
    };
  });

  return {
    dateRange,
    employees: employeeStats
  };
}

// ----------------------------------------------------
// 4. STOCK RECONCILIATION REPORT (1 groupBy query, zero N+1)
// ----------------------------------------------------
export async function getStockReport(dateRange: DateRange) {
  const [tanks, groupedMovements] = await Promise.all([
    prisma.tank.findMany({
      orderBy: { identifier: 'asc' },
      select: {
        id: true,
        identifier: true,
        name: true,
        capacityLiters: true,
        currentStockLiters: true,
        fuelType: { select: { code: true, name: true } },
        dipReadings: {
          where: {
            readingDate: { gte: dateRange.startDate, lte: dateRange.endDate }
          },
          orderBy: { readingDate: 'desc' },
          take: 1,
          select: { actualPhysicalStock: true, dipMm: true }
        }
      }
    }),
    prisma.stockLedger.groupBy({
      by: ['tankId', 'transactionType'],
      where: {
        transactionDate: { gte: dateRange.startDate, lte: dateRange.endDate }
      },
      _sum: { quantityIn: true, quantityOut: true }
    })
  ]);

  const movementMap = new Map<
    string,
    { purchases: number; sales: number; testing: number; adjustments: number }
  >();

  for (const row of groupedMovements) {
    let m = movementMap.get(row.tankId);
    if (!m) {
      m = { purchases: 0, sales: 0, testing: 0, adjustments: 0 };
      movementMap.set(row.tankId, m);
    }
    const qtyIn = Number(row._sum.quantityIn || 0);
    const qtyOut = Number(row._sum.quantityOut || 0);

    if (row.transactionType === 'PURCHASE_RECEIPT') m.purchases += qtyIn;
    else if (row.transactionType === 'SALES_DISPENSED') m.sales += qtyOut;
    else if (row.transactionType === 'TESTING_RETURN') m.testing += qtyIn;
    else if (row.transactionType === 'ADJUSTMENT_GAIN') m.adjustments += qtyIn;
    else if (row.transactionType === 'ADJUSTMENT_LOSS') m.adjustments -= qtyOut;
  }

  const tankReports = tanks.map((tank) => {
    const mov = movementMap.get(tank.id) || { purchases: 0, sales: 0, testing: 0, adjustments: 0 };
    const currentStock = Number(tank.currentStockLiters);
    const openingStock = Math.max(0, currentStock - mov.purchases + mov.sales - mov.adjustments);
    const expectedClosing = openingStock + mov.purchases - mov.sales + mov.adjustments;

    const latestDip = tank.dipReadings[0] || null;
    const physicalStock = latestDip ? Number(latestDip.actualPhysicalStock) : currentStock;
    const difference = physicalStock - expectedClosing;

    return {
      tankId: tank.id,
      tankIdentifier: tank.identifier,
      tankName: tank.name,
      fuelCode: tank.fuelType.code,
      fuelName: tank.fuelType.name,
      capacityLiters: Number(tank.capacityLiters),
      openingStock: Math.round(openingStock * 1000) / 1000,
      purchases: Math.round(mov.purchases * 1000) / 1000,
      sales: Math.round(mov.sales * 1000) / 1000,
      testing: Math.round(mov.testing * 1000) / 1000,
      adjustments: Math.round(mov.adjustments * 1000) / 1000,
      expectedClosing: Math.round(expectedClosing * 1000) / 1000,
      physicalStock: Math.round(physicalStock * 1000) / 1000,
      difference: Math.round(difference * 1000) / 1000,
      latestDipMm: latestDip ? Number(latestDip.dipMm) : null
    };
  });

  return {
    dateRange,
    tanks: tankReports
  };
}

// ----------------------------------------------------
// 5. TARGETED SUB-REPORTS
// ----------------------------------------------------

export async function getMachineReport(dateRange: DateRange) {
  const machines = await prisma.dispenserUnit.findMany({
    orderBy: { machineNumber: 'asc' },
    include: {
      nozzles: {
        include: {
          readings: {
            where: {
              shiftSession: {
                shiftDate: { gte: dateRange.startDate, lte: dateRange.endDate }
              }
            }
          }
        }
      }
    }
  });

  return machines.map((m: any) => {
    let totalLitres = 0;
    let totalRevenue = 0;
    let totalReadings = 0;

    m.nozzles.forEach((n: any) => {
      n.readings.forEach((r: any) => {
        totalLitres += Number(r.netDispensedLiters);
        totalRevenue += Number(r.grossAmount);
        totalReadings++;
      });
    });

    return {
      machineId: m.id,
      machineNumber: m.machineNumber,
      makeModel: m.makeModel,
      activeNozzles: m.nozzles.length,
      totalLitres: Math.round(totalLitres * 1000) / 1000,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalReadingsCount: totalReadings
    };
  });
}

export async function getNozzleReport(dateRange: DateRange) {
  const nozzles = await prisma.nozzle.findMany({
    orderBy: [{ dispenser: { machineNumber: 'asc' } }, { nozzleNumber: 'asc' }],
    include: {
      dispenser: true,
      fuelType: true,
      readings: {
        where: {
          shiftSession: {
            shiftDate: { gte: dateRange.startDate, lte: dateRange.endDate }
          }
        }
      }
    }
  });

  return nozzles.map((n: any) => {
    let litres = 0;
    let revenue = 0;
    let testing = 0;

    n.readings.forEach((r: any) => {
      litres += Number(r.netDispensedLiters);
      revenue += Number(r.grossAmount);
      testing += Number(r.testingLiters);
    });

    return {
      nozzleId: n.id,
      nozzleNumber: n.nozzleNumber,
      machineNumber: n.dispenser.machineNumber,
      fuelName: n.fuelType.name,
      fuelCode: n.fuelType.code,
      totalLitres: Math.round(litres * 1000) / 1000,
      testingLitres: Math.round(testing * 1000) / 1000,
      totalRevenue: Math.round(revenue * 100) / 100,
      readingsCount: n.readings.length
    };
  });
}

export async function getFuelReport(dateRange: DateRange) {
  const fuelTypes = await prisma.fuelType.findMany({
    orderBy: { code: 'asc' },
    include: {
      nozzles: {
        include: {
          readings: {
            where: {
              shiftSession: {
                shiftDate: { gte: dateRange.startDate, lte: dateRange.endDate }
              }
            }
          }
        }
      }
    }
  });

  return fuelTypes.map((f: any) => {
    let litres = 0;
    let revenue = 0;

    f.nozzles.forEach((n: any) => {
      n.readings.forEach((r: any) => {
        litres += Number(r.netDispensedLiters);
        revenue += Number(r.grossAmount);
      });
    });

    return {
      fuelTypeId: f.id,
      code: f.code,
      name: f.name,
      currentPrice: Number(f.currentPrice),
      colorHex: f.colorHex,
      totalLitres: Math.round(litres * 1000) / 1000,
      totalRevenue: Math.round(revenue * 100) / 100
    };
  });
}

export async function getSupplierReport(dateRange: DateRange) {
  const suppliers = await prisma.supplier.findMany({
    orderBy: { name: 'asc' },
    include: {
      purchases: {
        where: {
          purchaseDate: { gte: dateRange.startDate, lte: dateRange.endDate },
          status: 'APPROVED'
        }
      }
    }
  });

  return suppliers.map((s) => {
    let totalInvoiceQty = 0;
    let totalReceivedQty = 0;
    let totalShortage = 0;
    let totalAmount = 0;

    s.purchases.forEach((p) => {
      totalInvoiceQty += Number(p.totalInvoiceQuantity);
      totalReceivedQty += Number(p.totalReceivedQuantity);
      totalShortage += Number(p.totalShortageQuantity);
      totalAmount += Number(p.totalInvoiceAmount);
    });

    return {
      supplierId: s.id,
      name: s.name,
      supplierCode: s.supplierCode,
      purchasesCount: s.purchases.length,
      totalInvoiceQuantity: Math.round(totalInvoiceQty * 1000) / 1000,
      totalReceivedQuantity: Math.round(totalReceivedQty * 1000) / 1000,
      totalShortageQuantity: Math.round(totalShortage * 1000) / 1000,
      totalAmount: Math.round(totalAmount * 100) / 100
    };
  });
}

export async function getCustomerCreditReport(dateRange: DateRange) {
  const customers = await prisma.creditCustomer.findMany({
    orderBy: { companyName: 'asc' },
    include: {
      creditSales: {
        where: {
          shiftSession: {
            shiftDate: { gte: dateRange.startDate, lte: dateRange.endDate }
          }
        }
      },
      payments: {
        where: {
          paymentDate: { gte: dateRange.startDate, lte: dateRange.endDate }
        }
      }
    }
  });

  return customers.map((c) => {
    const periodSales = c.creditSales.reduce((acc, s) => acc + Number(s.totalAmount), 0);
    const periodPayments = c.payments.reduce((acc, p) => acc + Number(p.amountPaid), 0);
    const limit = Number(c.creditLimit);
    const balance = Number(c.currentBalance);
    const utilization = limit > 0 ? Math.round((balance / limit) * 10000) / 100 : 0;

    return {
      customerId: c.id,
      companyName: c.companyName,
      contactPerson: c.contactPerson,
      phone: c.phone,
      creditLimit: limit,
      currentBalance: balance,
      utilizationPercentage: utilization,
      periodSales: Math.round(periodSales * 100) / 100,
      periodPayments: Math.round(periodPayments * 100) / 100
    };
  });
}

export async function getExpenseReport(dateRange: DateRange) {
  const expenses = await prisma.expense.findMany({
    where: {
      createdAt: { gte: dateRange.startDate, lte: dateRange.endDate }
    },
    orderBy: { createdAt: 'desc' },
    include: {
      recordedBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } }
    }
  });

  const categoryTotals: Record<string, number> = {};
  let totalAmount = 0;

  expenses.forEach((e) => {
    const amt = Number(e.amount);
    categoryTotals[e.category] = (categoryTotals[e.category] || 0) + amt;
    totalAmount += amt;
  });

  return {
    dateRange,
    totalAmount: Math.round(totalAmount * 100) / 100,
    categoryTotals,
    expenses
  };
}

export async function getAttendanceReport(dateRange: DateRange) {
  const records = await prisma.employeeAttendance.findMany({
    where: {
      attendanceDate: { gte: dateRange.startDate, lte: dateRange.endDate }
    },
    orderBy: [{ attendanceDate: 'desc' }, { employee: { fullName: 'asc' } }],
    include: {
      employee: { select: { id: true, fullName: true, role: true, designation: true } },
      verifiedBy: { select: { fullName: true } }
    }
  });

  return {
    dateRange,
    totalRecords: records.length,
    records
  };
}

// ----------------------------------------------------
// 6. SEARCHABLE HISTORICAL AUDIT LOGS
// ----------------------------------------------------
export async function getAuditHistory(filters: {
  search?: string;
  entityName?: string;
  action?: string;
  userId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
  maxLimit?: number;
}) {
  const where: any = {};

  if (filters.entityName) where.entityName = filters.entityName;
  if (filters.action) where.action = filters.action;
  if (filters.userId) where.userId = filters.userId;

  if (filters.startDate || filters.endDate) {
    where.createdAt = {};
    if (filters.startDate) where.createdAt.gte = new Date(filters.startDate);
    if (filters.endDate) where.createdAt.lte = new Date(filters.endDate);
  }

  if (filters.search) {
    where.OR = [
      { entityName: { contains: filters.search, mode: 'insensitive' } },
      { action: { contains: filters.search, mode: 'insensitive' } },
      { user: { fullName: { contains: filters.search, mode: 'insensitive' } } }
    ];
  }

  const page = Math.max(1, filters.page || 1);
  const cap = filters.maxLimit || 100;
  const limit = Math.min(cap, Math.max(1, filters.limit || 50));
  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        user: { select: { id: true, fullName: true, role: true, email: true } }
      }
    }),
    prisma.auditLog.count({ where })
  ]);

  return {
    logs,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    }
  };
}

// ----------------------------------------------------
// 7. CSV EXPORT UTILITY
// ----------------------------------------------------
export function generateCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const escapeCsv = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return '""';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return `"${str}"`;
  };

  const headerLine = headers.map(escapeCsv).join(',');
  const rowLines = rows.map((row) => row.map(escapeCsv).join(','));
  return [headerLine, ...rowLines].join('\r\n');
}
