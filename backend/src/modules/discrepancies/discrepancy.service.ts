import {
  PrismaClient,
  DiscrepancyCategory,
  DiscrepancyType,
  DiscrepancySeverity,
  DiscrepancyStatus,
  UserRole
} from '@prisma/client';
import { prisma } from '../../core/prisma.js';

export interface ScanOptions {
  shiftSessionId?: string;
  nozzleId?: string;
  tankId?: string;
  purchaseOrderId?: string;
}

export interface DiscrepancyCreateInput {
  category: DiscrepancyCategory;
  type: DiscrepancyType;
  severity: DiscrepancySeverity;
  title: string;
  description: string;
  expectedValue: string;
  actualValue: string;
  difference?: string;
  shiftSessionId?: string;
  workerId?: string;
  dispenserId?: string;
  nozzleId?: string;
  tankId?: string;
  purchaseOrderId?: string;
}

export class DiscrepancyService {
  /**
   * Fetch current station discrepancy thresholds or fallback to standard defaults
   */
  static async getThresholds() {
    let thresholds = await prisma.discrepancyThresholdConfig.findFirst();
    if (!thresholds) {
      thresholds = await prisma.discrepancyThresholdConfig.create({
        data: {
          maxTestingLitersPerShift: 15.0,
          unusuallyHighSalesLiters: 3000.0,
          unusuallyLowSalesLiters: 5.0,
          cashVarianceWarningThreshold: 50.0,
          cashVarianceCriticalThreshold: 500.0,
          stockDipToleranceLiters: 50.0,
          purchaseQuantityToleranceLiters: 10.0,
          shiftClosingGraceHours: 2.0,
          priceCalculationTolerance: 1.0
        }
      });
    }
    return {
      id: thresholds.id,
      maxTestingLitersPerShift: Number(thresholds.maxTestingLitersPerShift),
      unusuallyHighSalesLiters: Number(thresholds.unusuallyHighSalesLiters),
      unusuallyLowSalesLiters: Number(thresholds.unusuallyLowSalesLiters),
      cashVarianceWarningThreshold: Number(thresholds.cashVarianceWarningThreshold),
      cashVarianceCriticalThreshold: Number(thresholds.cashVarianceCriticalThreshold),
      stockDipToleranceLiters: Number(thresholds.stockDipToleranceLiters),
      purchaseQuantityToleranceLiters: Number(thresholds.purchaseQuantityToleranceLiters),
      shiftClosingGraceHours: Number(thresholds.shiftClosingGraceHours),
      priceCalculationTolerance: Number(thresholds.priceCalculationTolerance)
    };
  }

  /**
   * Record a newly detected discrepancy if not already open for the same entity
   */
  static async recordDiscrepancy(input: DiscrepancyCreateInput) {
    // Prevent duplicate open alerts for the exact same event/session/nozzle
    const existing = await prisma.discrepancyRecord.findFirst({
      where: {
        type: input.type,
        status: { in: ['DETECTED', 'ASSIGNED', 'UNDER_REVIEW'] },
        ...(input.shiftSessionId ? { shiftSessionId: input.shiftSessionId } : {}),
        ...(input.nozzleId ? { nozzleId: input.nozzleId } : {}),
        ...(input.tankId ? { tankId: input.tankId } : {}),
        ...(input.purchaseOrderId ? { purchaseOrderId: input.purchaseOrderId } : {})
      }
    });

    if (existing) {
      return existing;
    }

    const count = await prisma.discrepancyRecord.count();
    const year = new Date().getFullYear();
    const discrepancyNumber = `DISC-${year}-${String(count + 1).padStart(4, '0')}`;

    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.discrepancyRecord.create({
        data: {
          discrepancyNumber,
          category: input.category,
          type: input.type,
          severity: input.severity,
          title: input.title,
          description: input.description,
          expectedValue: input.expectedValue,
          actualValue: input.actualValue,
          difference: input.difference || null,
          status: 'DETECTED',
          shiftSessionId: input.shiftSessionId || null,
          workerId: input.workerId || null,
          dispenserId: input.dispenserId || null,
          nozzleId: input.nozzleId || null,
          tankId: input.tankId || null,
          purchaseOrderId: input.purchaseOrderId || null,
          detectedAt: new Date()
        }
      });

      // Find system bot or admin user for logging
      const adminUser = await tx.user.findFirst({
        where: { role: { in: ['OWNER', 'MANAGER'] } },
        orderBy: { createdAt: 'asc' }
      });

      if (adminUser) {
        await tx.discrepancyResolutionLog.create({
          data: {
            discrepancyId: created.id,
            action: 'SYSTEM_DETECTED',
            toStatus: 'DETECTED',
            remarks: `Discrepancy automatically flagged by intelligent detection engine: ${input.title}`,
            performedById: adminUser.id
          }
        });

        // Generate in-app notifications for all Managers and Owners
        const recipients = await tx.user.findMany({
          where: { role: { in: ['OWNER', 'MANAGER'] }, status: 'ACTIVE' }
        });

        for (const r of recipients) {
          await tx.discrepancyNotification.create({
            data: {
              discrepancyId: created.id,
              recipientId: r.id,
              title: `[${input.severity}] ${input.title}`,
              message: `${input.description} (Expected: ${input.expectedValue}, Actual: ${input.actualValue})`,
              severity: input.severity
            }
          });
        }
      }

      return created;
    });

    return record;
  }

  /**
   * Run the complete automatic discrepancy scan across meter readings, finance, stock, and operational events
   */
  static async runFullDiscrepancyScan(options?: ScanOptions) {
    const thresholds = await this.getThresholds();
    const createdAlerts: any[] = [];

    // =================================================================
    // 1. METER READINGS & SALES CALCULATIONS
    // =================================================================
    const readings = await prisma.nozzleShiftReading.findMany({
      where: {
        ...(options?.shiftSessionId ? { shiftSessionId: options.shiftSessionId } : {}),
        ...(options?.nozzleId ? { nozzleId: options.nozzleId } : {})
      },
      include: {
        nozzle: { include: { dispenser: true, fuelType: true } },
        shiftSession: { include: { shiftMaster: true } },
        attendant: true
      },
      take: 200,
      orderBy: { createdAt: 'desc' }
    });

    for (const r of readings) {
      const opening = Number(r.openingMeter);
      const closing = Number(r.closingMeter);
      const testing = Number(r.testingLiters);
      const net = Number(r.netDispensedLiters);
      const gross = Number(r.grossAmount);
      const price = Number(r.pricePerLiter);

      // Check 1: Opening reading does not match previous approved closing reading
      const lastApproved = await prisma.nozzleShiftReading.findFirst({
        where: {
          nozzleId: r.nozzleId,
          shiftSessionId: { not: r.shiftSessionId },
          shiftSession: { status: { in: ['APPROVED', 'CLOSED'] } }
        },
        orderBy: [{ shiftSession: { approvedAt: 'desc' } }, { createdAt: 'desc' }]
      });

      if (lastApproved) {
        const expectedOpening = Number(lastApproved.closingMeter);
        const openingDiff = Math.round((opening - expectedOpening) * 1000) / 1000;
        if (Math.abs(openingDiff) > 0.001 && !r.isRolloverApproved) {
          const alert = await this.recordDiscrepancy({
            category: 'METER_READING',
            type: 'OPENING_MISMATCH',
            severity: Math.abs(openingDiff) >= 10.0 ? 'CRITICAL' : 'WARNING',
            title: `Opening Meter Mismatch on ${r.nozzle.nozzleNumber}`,
            description: `Nozzle ${r.nozzle.nozzleNumber} opening reading (${opening.toFixed(3)}) differs from previous approved closing reading (${expectedOpening.toFixed(3)}).`,
            expectedValue: `${expectedOpening.toFixed(3)} L`,
            actualValue: `${opening.toFixed(3)} L`,
            difference: `${openingDiff > 0 ? '+' : ''}${openingDiff.toFixed(3)} L`,
            shiftSessionId: r.shiftSessionId,
            workerId: r.attendantId,
            dispenserId: r.nozzle.dispenserId,
            nozzleId: r.nozzleId
          });
          createdAlerts.push(alert);
        }
      }

      // Check 2: Closing reading lower than opening without approved rollover
      if (closing > 0 && closing < opening && !r.isRolloverApproved) {
        const alert = await this.recordDiscrepancy({
          category: 'METER_READING',
          type: 'CLOSING_LOWER_THAN_OPENING',
          severity: 'CRITICAL',
          title: `Closing Counter Below Opening on ${r.nozzle.nozzleNumber}`,
          description: `Closing meter reading (${closing.toFixed(3)}) is lower than opening (${opening.toFixed(3)}) without authorized mechanical totalizer rollover approval.`,
          expectedValue: `>= ${opening.toFixed(3)} L`,
          actualValue: `${closing.toFixed(3)} L`,
          difference: `${(closing - opening).toFixed(3)} L`,
          shiftSessionId: r.shiftSessionId,
          workerId: r.attendantId,
          dispenserId: r.nozzle.dispenserId,
          nozzleId: r.nozzleId
        });
        createdAlerts.push(alert);
      }

      // Check 3: Unusually high litres sold
      if (net > thresholds.unusuallyHighSalesLiters) {
        const alert = await this.recordDiscrepancy({
          category: 'METER_READING',
          type: 'UNUSUALLY_HIGH_SALES',
          severity: 'WARNING',
          title: `Unusually High Volume Dispensed on ${r.nozzle.nozzleNumber}`,
          description: `Dispensed volume (${net.toFixed(3)} L) exceeds high volume threshold (${thresholds.unusuallyHighSalesLiters} L) for a single shift.`,
          expectedValue: `<= ${thresholds.unusuallyHighSalesLiters.toFixed(2)} L`,
          actualValue: `${net.toFixed(3)} L`,
          difference: `+${(net - thresholds.unusuallyHighSalesLiters).toFixed(3)} L`,
          shiftSessionId: r.shiftSessionId,
          workerId: r.attendantId,
          dispenserId: r.nozzle.dispenserId,
          nozzleId: r.nozzleId
        });
        createdAlerts.push(alert);
      }

      // Check 4: Unusually low litres sold on a finalized shift
      if (['SUBMITTED', 'APPROVED', 'CLOSED'].includes(r.shiftSession.status) && net < thresholds.unusuallyLowSalesLiters && net >= 0) {
        const alert = await this.recordDiscrepancy({
          category: 'METER_READING',
          type: 'UNUSUALLY_LOW_SALES',
          severity: 'INFORMATIONAL',
          title: `Unusually Low Sales Recorded on ${r.nozzle.nozzleNumber}`,
          description: `Completed shift recorded only ${net.toFixed(3)} liters dispensed, which is below the active nozzle threshold (${thresholds.unusuallyLowSalesLiters} L).`,
          expectedValue: `>= ${thresholds.unusuallyLowSalesLiters.toFixed(2)} L`,
          actualValue: `${net.toFixed(3)} L`,
          difference: `-${(thresholds.unusuallyLowSalesLiters - net).toFixed(3)} L`,
          shiftSessionId: r.shiftSessionId,
          workerId: r.attendantId,
          dispenserId: r.nozzle.dispenserId,
          nozzleId: r.nozzleId
        });
        createdAlerts.push(alert);
      }

      // Check 5: Testing quantity exceeds configured limit
      if (testing > thresholds.maxTestingLitersPerShift) {
        const alert = await this.recordDiscrepancy({
          category: 'METER_READING',
          type: 'EXCESSIVE_TESTING',
          severity: 'WARNING',
          title: `Excessive Calibration Testing on ${r.nozzle.nozzleNumber}`,
          description: `Recorded testing measures (${testing.toFixed(3)} L) exceed authorized shift limit (${thresholds.maxTestingLitersPerShift} L).`,
          expectedValue: `<= ${thresholds.maxTestingLitersPerShift.toFixed(2)} L`,
          actualValue: `${testing.toFixed(3)} L`,
          difference: `+${(testing - thresholds.maxTestingLitersPerShift).toFixed(3)} L`,
          shiftSessionId: r.shiftSessionId,
          workerId: r.attendantId,
          dispenserId: r.nozzle.dispenserId,
          nozzleId: r.nozzleId
        });
        createdAlerts.push(alert);
      }

      // Check 6: Sales amount does not match fuel price calculations
      const calculatedGross = Math.round(net * price * 100) / 100;
      const priceDiff = Math.round(Math.abs(gross - calculatedGross) * 100) / 100;
      if (priceDiff > thresholds.priceCalculationTolerance) {
        const alert = await this.recordDiscrepancy({
          category: 'FINANCIAL',
          type: 'PRICE_CALCULATION_MISMATCH',
          severity: 'CRITICAL',
          title: `Fuel Price Math Discrepancy on ${r.nozzle.nozzleNumber}`,
          description: `Recorded gross revenue (INR ${gross.toFixed(2)}) differs from Net Liters (${net.toFixed(3)}) x Rate (INR ${price.toFixed(2)}) = INR ${calculatedGross.toFixed(2)}.`,
          expectedValue: `INR ${calculatedGross.toFixed(2)}`,
          actualValue: `INR ${gross.toFixed(2)}`,
          difference: `INR ${priceDiff.toFixed(2)}`,
          shiftSessionId: r.shiftSessionId,
          workerId: r.attendantId,
          dispenserId: r.nozzle.dispenserId,
          nozzleId: r.nozzleId
        });
        createdAlerts.push(alert);
      }
    }

    // =================================================================
    // 2. FINANCIAL, CASH & PAYMENT SETTLEMENTS
    // =================================================================
    const sessions = await prisma.shiftSession.findMany({
      where: {
        ...(options?.shiftSessionId ? { id: options.shiftSessionId } : {}),
        status: { in: ['SUBMITTED', 'UNDER_VERIFICATION', 'APPROVED', 'CLOSED'] }
      },
      include: {
        settlement: true,
        cashReconciliation: true,
        readings: true,
        payments: true,
        creditSales: true,
        expenses: true,
        openedBy: true
      },
      take: 100,
      orderBy: { createdAt: 'desc' }
    });

    for (const session of sessions) {
      if (session.settlement) {
        const gross = Number(session.settlement.grossRevenue);
        const accounted = Number(session.settlement.totalAccounted);
        const cashExp = Number(session.settlement.cashExpected);
        const cashCollected = Number(session.settlement.cashCollected);
        const variance = Number(session.settlement.varianceAmount);

        // Check 7: Payment collection does not match sales
        const settlementDiff = Math.abs(gross - accounted);
        if (settlementDiff > 1.0) {
          const alert = await this.recordDiscrepancy({
            category: 'FINANCIAL',
            type: 'PAYMENT_COLLECTION_MISMATCH',
            severity: 'CRITICAL',
            title: `Payment & Revenue Imbalance on Shift ${session.sessionNumber}`,
            description: `Total accounted drops (Cash + Digital + Credit + Expenses = INR ${accounted.toFixed(2)}) does not match Gross Fuel Sales (INR ${gross.toFixed(2)}).`,
            expectedValue: `INR ${gross.toFixed(2)}`,
            actualValue: `INR ${accounted.toFixed(2)}`,
            difference: `INR ${(accounted - gross).toFixed(2)}`,
            shiftSessionId: session.id,
            workerId: session.openedById
          });
          createdAlerts.push(alert);
        }

        // Check 8: Physical cash differs from expected cash
        if (Math.abs(variance) >= thresholds.cashVarianceWarningThreshold) {
          const alert = await this.recordDiscrepancy({
            category: 'FINANCIAL',
            type: 'CASH_VARIANCE',
            severity: Math.abs(variance) >= thresholds.cashVarianceCriticalThreshold ? 'CRITICAL' : 'WARNING',
            title: `Cash ${variance < 0 ? 'Shortage' : 'Surplus'} Alert on Shift ${session.sessionNumber}`,
            description: `Physical cash drawer count (INR ${cashCollected.toFixed(2)}) differs from Expected Cash (INR ${cashExp.toFixed(2)}) by INR ${variance.toFixed(2)} (${session.settlement.varianceStatus}).`,
            expectedValue: `INR ${cashExp.toFixed(2)}`,
            actualValue: `INR ${cashCollected.toFixed(2)}`,
            difference: `INR ${variance.toFixed(2)}`,
            shiftSessionId: session.id,
            workerId: session.openedById
          });
          createdAlerts.push(alert);
        }
      }

      // Check 9: Cash denomination total differs from physical cash entered
      if (session.cashReconciliation && session.settlement) {
        const reconPhysical = Number(session.cashReconciliation.actualPhysicalCash);
        const settlementCash = Number(session.settlement.cashCollected);
        if (Math.abs(reconPhysical - settlementCash) > 1.0) {
          const alert = await this.recordDiscrepancy({
            category: 'FINANCIAL',
            type: 'DENOMINATION_MISMATCH',
            severity: 'CRITICAL',
            title: `Denomination Count Mismatch on Shift ${session.sessionNumber}`,
            description: `Sum of physical currency notes and coins (INR ${reconPhysical.toFixed(2)}) differs from total cash submitted in drawer settlement (INR ${settlementCash.toFixed(2)}).`,
            expectedValue: `INR ${settlementCash.toFixed(2)}`,
            actualValue: `INR ${reconPhysical.toFixed(2)}`,
            difference: `INR ${(reconPhysical - settlementCash).toFixed(2)}`,
            shiftSessionId: session.id,
            workerId: session.openedById
          });
          createdAlerts.push(alert);
        }
      }
    }

    // =================================================================
    // 3. PHYSICAL STOCK & TANK DIP AUDITING
    // =================================================================
    const dips = await prisma.tankDipReading.findMany({
      where: {
        ...(options?.tankId ? { tankId: options.tankId } : {})
      },
      include: {
        tank: { include: { fuelType: true } },
        enteredBy: true
      },
      take: 100,
      orderBy: { createdAt: 'desc' }
    });

    for (const dip of dips) {
      const expStock = Number(dip.expectedClosingStock);
      const actStock = Number(dip.actualPhysicalStock);
      const diff = Number(dip.varianceLiters);

      // Check 10: Stock ledger differs from physical stock beyond threshold
      if (Math.abs(diff) >= thresholds.stockDipToleranceLiters) {
        const alert = await this.recordDiscrepancy({
          category: 'STOCK',
          type: 'STOCK_VARIANCE',
          severity: Math.abs(diff) >= thresholds.stockDipToleranceLiters * 3 ? 'CRITICAL' : 'WARNING',
          title: `Underground Tank Stock Variance on ${dip.tank.identifier}`,
          description: `Tank ${dip.tank.name} physical DIP volume (${actStock.toFixed(2)} L) differs from Book Expected Stock (${expStock.toFixed(2)} L) by ${diff.toFixed(2)} Liters.`,
          expectedValue: `${expStock.toFixed(2)} L`,
          actualValue: `${actStock.toFixed(2)} L`,
          difference: `${diff > 0 ? '+' : ''}${diff.toFixed(2)} L`,
          tankId: dip.tankId,
          workerId: dip.enteredById
        });
        createdAlerts.push(alert);
      }
    }

    // =================================================================
    // 4. PURCHASE ORDER & DECANTATION VARIANCES
    // =================================================================
    const purchases = await prisma.purchaseOrder.findMany({
      where: {
        ...(options?.purchaseOrderId ? { id: options.purchaseOrderId } : {}),
        status: { in: ['VERIFIED', 'APPROVED'] }
      },
      include: {
        supplier: true,
        items: true,
        createdBy: true
      },
      take: 50,
      orderBy: { createdAt: 'desc' }
    });

    for (const po of purchases) {
      const invQty = Number(po.totalInvoiceQuantity);
      const recQty = Number(po.totalReceivedQuantity);
      const shortage = Number(po.totalShortageQuantity);

      // Check 11: Purchase invoice quantity differs from received quantity
      if (Math.abs(shortage) > thresholds.purchaseQuantityToleranceLiters) {
        const alert = await this.recordDiscrepancy({
          category: 'PURCHASE',
          type: 'PURCHASE_QUANTITY_MISMATCH',
          severity: Math.abs(shortage) >= 100.0 ? 'CRITICAL' : 'WARNING',
          title: `Tanker Decantation Shortage on Invoice ${po.invoiceNumber}`,
          description: `OMC Supplier (${po.supplier.name}) invoice quantity (${invQty.toFixed(2)} L) exceeds actual physical decanted fuel (${recQty.toFixed(2)} L) by ${shortage.toFixed(2)} Litres.`,
          expectedValue: `${invQty.toFixed(2)} L`,
          actualValue: `${recQty.toFixed(2)} L`,
          difference: `-${shortage.toFixed(2)} L`,
          purchaseOrderId: po.id,
          workerId: po.createdById
        });
        createdAlerts.push(alert);
      }
    }

    // =================================================================
    // 5. DUPLICATE TRANSACTIONS & SHIFT SUBMISSIONS
    // =================================================================
    // Check 12: Duplicate credit bill numbers
    const duplicateBills = await prisma.creditSaleTransaction.groupBy({
      by: ['billNumber'],
      _count: { billNumber: true },
      having: { billNumber: { _count: { gt: 1 } } }
    });

    for (const dup of duplicateBills) {
      const dupRecord = await prisma.creditSaleTransaction.findFirst({
        where: { billNumber: dup.billNumber },
        include: { shiftSession: true, customer: true }
      });
      if (dupRecord) {
        const alert = await this.recordDiscrepancy({
          category: 'FINANCIAL',
          type: 'DUPLICATE_TRANSACTION',
          severity: 'CRITICAL',
          title: `Duplicate Invoice / Bill Number: ${dup.billNumber}`,
          description: `Credit sale invoice number '${dup.billNumber}' has been recorded ${dup._count.billNumber} times in the system.`,
          expectedValue: '1 unique transaction',
          actualValue: `${dup._count.billNumber} duplicate entries`,
          difference: `${dup._count.billNumber - 1} duplicates`,
          shiftSessionId: dupRecord.shiftSessionId,
          workerId: dupRecord.workerId
        });
        createdAlerts.push(alert);
      }
    }

    // Check 13: Duplicate shift submission (Multiple sessions for same master on same day with submitted status)
    const duplicateShifts = await prisma.shiftSession.groupBy({
      by: ['shiftMasterId', 'shiftDate', 'sessionNumber'],
      _count: { id: true },
      having: { id: { _count: { gt: 1 } } }
    });

    for (const dup of duplicateShifts) {
      const session = await prisma.shiftSession.findFirst({
        where: {
          shiftMasterId: dup.shiftMasterId,
          shiftDate: dup.shiftDate,
          sessionNumber: dup.sessionNumber
        },
        include: { shiftMaster: true }
      });
      if (session) {
        const alert = await this.recordDiscrepancy({
          category: 'OPERATIONAL',
          type: 'DUPLICATE_SHIFT_SUBMISSION',
          severity: 'CRITICAL',
          title: `Duplicate Operational Shift Sessions for ${session.shiftMaster.name}`,
          description: `Multiple simultaneous shift sessions exist for shift '${session.shiftMaster.name}' on date ${session.shiftDate.toISOString().split('T')[0]}.`,
          expectedValue: '1 session',
          actualValue: `${dup._count.id} sessions`,
          shiftSessionId: session.id,
          workerId: session.openedById
        });
        createdAlerts.push(alert);
      }
    }

    // =================================================================
    // 6. MISSING SHIFT CLOSING (ELAPSED SHIFTS UNCLOSED)
    // =================================================================
    // Check 14: Shift started but not closed past expected duration + grace hours
    const now = new Date();
    const activeUnclosedSessions = await prisma.shiftSession.findMany({
      where: {
        status: { in: ['SCHEDULED', 'STARTED'] }
      },
      include: { shiftMaster: true, openedBy: true }
    });

    for (const s of activeUnclosedSessions) {
      const hoursElapsed = (now.getTime() - new Date(s.startedAt).getTime()) / (1000 * 60 * 60);
      const maxAllowedHours = 12.0 + thresholds.shiftClosingGraceHours; // standard 8-12h shift + grace
      if (hoursElapsed > maxAllowedHours) {
        const alert = await this.recordDiscrepancy({
          category: 'OPERATIONAL',
          type: 'MISSING_SHIFT_CLOSING',
          severity: 'WARNING',
          title: `Overdue / Missing Shift Closing: ${s.shiftMaster.name}`,
          description: `Shift was initiated ${hoursElapsed.toFixed(1)} hours ago by ${s.openedBy.fullName} and has exceeded max shift operational duration (${maxAllowedHours} h) without closing.`,
          expectedValue: `< ${maxAllowedHours.toFixed(1)} hours`,
          actualValue: `${hoursElapsed.toFixed(1)} hours elapsed`,
          difference: `+${(hoursElapsed - maxAllowedHours).toFixed(1)} h`,
          shiftSessionId: s.id,
          workerId: s.openedById
        });
        createdAlerts.push(alert);
      }
    }

    // =================================================================
    // 7. UNAPPROVED HISTORICAL CHANGES
    // =================================================================
    // Check 15: Meter reading revisions or stock adjustments modified without manager sign-off
    const unapprovedRevisions = await prisma.readingRevision.findMany({
      where: {
        reading: { isVerified: false }
      },
      include: {
        reading: { include: { nozzle: true, shiftSession: true } },
        changedBy: true
      },
      take: 20
    });

    for (const rev of unapprovedRevisions) {
      const alert = await this.recordDiscrepancy({
        category: 'SECURITY',
        type: 'UNAPPROVED_HISTORICAL_CHANGE',
        severity: 'CRITICAL',
        title: `Unapproved Meter Reading Modification on ${rev.reading.nozzle.nozzleNumber}`,
        description: `Field '${rev.fieldName}' was altered from '${rev.oldValue}' to '${rev.newValue}' by ${rev.changedBy.fullName} without supervisor authorization. Reason: ${rev.reason}`,
        expectedValue: `Original: ${rev.oldValue}`,
        actualValue: `Modified: ${rev.newValue}`,
        shiftSessionId: rev.reading.shiftSessionId,
        nozzleId: rev.reading.nozzleId,
        workerId: rev.changedById
      });
      createdAlerts.push(alert);
    }

    return {
      totalScanned: readings.length + sessions.length + dips.length + purchases.length,
      discrepanciesFlagged: createdAlerts.length,
      alerts: createdAlerts
    };
  }
}
