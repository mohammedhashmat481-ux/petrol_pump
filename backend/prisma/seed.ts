import { PrismaClient, UserRole, EmployeeDesignation, CommonStatus, TankStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🚀 Starting Petrol Pump Seed Process...');

  // 1. Station Profile
  const existingStation = await prisma.stationProfile.findFirst();
  if (!existingStation) {
    await prisma.stationProfile.create({
      data: {
        pumpName: 'Qelvora Bharat Petroleum Station',
        companyName: 'BPCL',
        dealerCode: 'BPCL-KOL-8921',
        gstin: '19AAACB1234F1Z8',
        vatTinNumber: '19012345678',
        addressLine: 'Plot 42, Grand Trunk Road, Durgapur Expressway',
        city: 'Kolkata',
        state: 'West Bengal',
        pincode: '700091',
        phone: '+91 98765 43210',
        email: 'station@qelvora.in',
        currency: 'INR',
        timezone: 'Asia/Kolkata'
      }
    });
    console.log('✅ Station profile created.');
  }

  // 2. Users & Employees
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash('Admin@123', salt);
  const managerPasswordHash = await bcrypt.hash('Manager@123', salt);
  const workerPasswordHash = await bcrypt.hash('Worker@123', salt);

  // Owner (Admin)
  const owner = await prisma.user.upsert({
    where: { phone: '+919999900001' },
    update: {},
    create: {
      email: 'admin@petrolpump.com',
      phone: '+919999900001',
      fullName: 'Rajesh Sharma (Owner)',
      passwordHash,
      role: UserRole.OWNER,
      designation: EmployeeDesignation.SUPERVISOR,
      status: CommonStatus.ACTIVE
    }
  });

  // Manager
  const manager = await prisma.user.upsert({
    where: { phone: '+919999900002' },
    update: { passwordHash: managerPasswordHash },
    create: {
      email: 'manager@petrolpump.com',
      phone: '+919999900002',
      fullName: 'Vikram Singh (Manager)',
      passwordHash: managerPasswordHash,
      role: UserRole.MANAGER,
      designation: EmployeeDesignation.SUPERVISOR,
      status: CommonStatus.ACTIVE
    }
  });

  // Workers
  const worker1 = await prisma.user.upsert({
    where: { phone: '+919999900003' },
    update: {},
    create: {
      email: 'attendant1@petrolpump.com',
      phone: '+919999900003',
      fullName: 'Rahul Verma (Attendant)',
      passwordHash: workerPasswordHash,
      role: UserRole.WORKER,
      designation: EmployeeDesignation.ATTENDANT,
      status: CommonStatus.ACTIVE
    }
  });

  const worker2 = await prisma.user.upsert({
    where: { phone: '+919999900004' },
    update: {},
    create: {
      email: 'attendant2@petrolpump.com',
      phone: '+919999900004',
      fullName: 'Amit Kumar (Attendant)',
      passwordHash: workerPasswordHash,
      role: UserRole.WORKER,
      designation: EmployeeDesignation.ATTENDANT,
      status: CommonStatus.ACTIVE
    }
  });

  console.log('✅ Staff accounts created.');

  // 3. Fuel Types
  const petrolFuel = await prisma.fuelType.upsert({
    where: { code: 'MS' },
    update: {},
    create: {
      code: 'MS',
      name: 'Petrol (Motor Spirit)',
      densityMin: 720.00,
      densityMax: 775.00,
      currentPrice: 104.95,
      colorHex: '#059669', // Emerald green
      status: CommonStatus.ACTIVE
    }
  });

  const dieselFuel = await prisma.fuelType.upsert({
    where: { code: 'HSD' },
    update: {},
    create: {
      code: 'HSD',
      name: 'Diesel (High Speed Diesel)',
      densityMin: 820.00,
      densityMax: 860.00,
      currentPrice: 91.80,
      colorHex: '#d97706', // Amber
      status: CommonStatus.ACTIVE
    }
  });

  console.log('✅ Fuel types created.');

  // 4. Initial Fuel Price Records
  const existingPriceHistory = await prisma.fuelPriceHistory.findFirst();
  if (!existingPriceHistory) {
    await prisma.fuelPriceHistory.createMany({
      data: [
        {
          fuelTypeId: petrolFuel.id,
          oldPrice: 103.50,
          newPrice: 104.95,
          effectiveTime: new Date(),
          updatedById: owner.id,
          reason: 'State VAT revision & OMC base rate adjustment'
        },
        {
          fuelTypeId: dieselFuel.id,
          oldPrice: 90.50,
          newPrice: 91.80,
          effectiveTime: new Date(),
          updatedById: owner.id,
          reason: 'Daily dynamic OMC pricing update'
        }
      ]
    });
    console.log('✅ Fuel price history initialized.');
  }

  // 5. Fuel Tanks
  const petrolTank = await prisma.tank.upsert({
    where: { identifier: 'T-01' },
    update: {},
    create: {
      name: 'Underground Petrol Tank 1',
      identifier: 'T-01',
      fuelTypeId: petrolFuel.id,
      capacityLiters: 20000.00,
      minimumStockLiters: 1500.00,
      currentStockLiters: 16800.00,
      status: TankStatus.ACTIVE,
      dipCalibrationChart: [
        { dipMm: 100, volumeLiters: 850 },
        { dipMm: 500, volumeLiters: 4800 },
        { dipMm: 1000, volumeLiters: 10200 },
        { dipMm: 1500, volumeLiters: 15600 },
        { dipMm: 1850, volumeLiters: 20000 }
      ]
    }
  });

  const dieselTank = await prisma.tank.upsert({
    where: { identifier: 'T-02' },
    update: {},
    create: {
      name: 'Underground Diesel Tank 1',
      identifier: 'T-02',
      fuelTypeId: dieselFuel.id,
      capacityLiters: 25000.00,
      minimumStockLiters: 2000.00,
      currentStockLiters: 21500.00,
      status: TankStatus.ACTIVE,
      dipCalibrationChart: [
        { dipMm: 100, volumeLiters: 1100 },
        { dipMm: 500, volumeLiters: 6200 },
        { dipMm: 1000, volumeLiters: 13000 },
        { dipMm: 1500, volumeLiters: 19800 },
        { dipMm: 1900, volumeLiters: 25000 }
      ]
    }
  });

  console.log('✅ Tanks created.');

  // 6. Dispensing Machines (2 Units)
  const machine1 = await prisma.dispenserUnit.upsert({
    where: { machineNumber: 'Machine 1' },
    update: {},
    create: {
      machineNumber: 'Machine 1',
      makeModel: 'Gilbarco Veeder-Root Horizon 2-Product 2-Nozzle',
      serialNumber: 'GVR-2026-H1-0981',
      status: CommonStatus.ACTIVE
    }
  });

  const machine2 = await prisma.dispenserUnit.upsert({
    where: { machineNumber: 'Machine 2' },
    update: {},
    create: {
      machineNumber: 'Machine 2',
      makeModel: 'Gilbarco Veeder-Root Horizon 2-Product 2-Nozzle',
      serialNumber: 'GVR-2026-H2-0982',
      status: CommonStatus.ACTIVE
    }
  });

  console.log('✅ Dispenser machines created.');

  // 7. Nozzles (4 Total: M1 has Petrol 1 & Diesel 1; M2 has Petrol 2 & Diesel 2)
  await prisma.nozzle.upsert({
    where: {
      dispenserId_nozzleNumber: {
        dispenserId: machine1.id,
        nozzleNumber: 'Petrol Nozzle 1'
      }
    },
    update: {},
    create: {
      dispenserId: machine1.id,
      nozzleNumber: 'Petrol Nozzle 1',
      fuelTypeId: petrolFuel.id,
      tankId: petrolTank.id,
      currentMeterReading: 12450.350,
      status: CommonStatus.ACTIVE
    }
  });

  await prisma.nozzle.upsert({
    where: {
      dispenserId_nozzleNumber: {
        dispenserId: machine1.id,
        nozzleNumber: 'Diesel Nozzle 1'
      }
    },
    update: {},
    create: {
      dispenserId: machine1.id,
      nozzleNumber: 'Diesel Nozzle 1',
      fuelTypeId: dieselFuel.id,
      tankId: dieselTank.id,
      currentMeterReading: 24890.120,
      status: CommonStatus.ACTIVE
    }
  });

  await prisma.nozzle.upsert({
    where: {
      dispenserId_nozzleNumber: {
        dispenserId: machine2.id,
        nozzleNumber: 'Petrol Nozzle 2'
      }
    },
    update: {},
    create: {
      dispenserId: machine2.id,
      nozzleNumber: 'Petrol Nozzle 2',
      fuelTypeId: petrolFuel.id,
      tankId: petrolTank.id,
      currentMeterReading: 8940.800,
      status: CommonStatus.ACTIVE
    }
  });

  await prisma.nozzle.upsert({
    where: {
      dispenserId_nozzleNumber: {
        dispenserId: machine2.id,
        nozzleNumber: 'Diesel Nozzle 2'
      }
    },
    update: {},
    create: {
      dispenserId: machine2.id,
      nozzleNumber: 'Diesel Nozzle 2',
      fuelTypeId: dieselFuel.id,
      tankId: dieselTank.id,
      currentMeterReading: 19430.550,
      status: CommonStatus.ACTIVE
    }
  });

  console.log('✅ 4 initial nozzles linked to machines, fuels, and tanks.');

  // 8. Flexible Shifts (Morning, Evening, Overnight Night Shift)
  const morningShift = await prisma.shiftMaster.upsert({
    where: { id: 'shift-morning' },
    update: {},
    create: {
      id: 'shift-morning',
      name: 'Morning Shift',
      startTime: '06:00',
      endTime: '14:00',
      gracePeriodMinutes: 15,
      breakDurationMinutes: 30,
      isOvernight: false,
      status: CommonStatus.ACTIVE
    }
  });

  const eveningShift = await prisma.shiftMaster.upsert({
    where: { id: 'shift-evening' },
    update: {},
    create: {
      id: 'shift-evening',
      name: 'Evening Shift',
      startTime: '14:00',
      endTime: '22:00',
      gracePeriodMinutes: 15,
      breakDurationMinutes: 30,
      isOvernight: false,
      status: CommonStatus.ACTIVE
    }
  });

  const nightShift = await prisma.shiftMaster.upsert({
    where: { id: 'shift-night' },
    update: {},
    create: {
      id: 'shift-night',
      name: 'Night Shift (Overnight)',
      startTime: '22:00',
      endTime: '06:00',
      gracePeriodMinutes: 20,
      breakDurationMinutes: 45,
      isOvernight: true,
      status: CommonStatus.ACTIVE
    }
  });

  // Shift employee assignments
  await prisma.shiftAssignment.deleteMany({});
  await prisma.shiftAssignment.createMany({
    data: [
      { shiftId: morningShift.id, employeeId: worker1.id },
      { shiftId: morningShift.id, employeeId: worker2.id },
      { shiftId: eveningShift.id, employeeId: worker1.id },
      { shiftId: nightShift.id, employeeId: worker2.id }
    ]
  });

  // 9. Initial Credit Customers & Fleet Vehicles (B2B Khata)
  const creditCustomer = await prisma.creditCustomer.upsert({
    where: { phone: '+919830011223' },
    update: {},
    create: {
      companyName: 'National Express Logistics Pvt Ltd',
      contactPerson: 'Suresh Pillai (Transport Head)',
      phone: '+919830011223',
      gstin: '19AABCN9988P1Z5',
      creditLimit: 150000.00,
      currentBalance: 32500.00,
      isActive: true
    }
  });

  await prisma.creditVehicle.upsert({
    where: {
      customerId_vehicleNumber: {
        customerId: creditCustomer.id,
        vehicleNumber: 'WB-02-AB-1234'
      }
    },
    update: {},
    create: {
      customerId: creditCustomer.id,
      vehicleNumber: 'WB-02-AB-1234',
      driverName: 'Manish Yadav',
      dailyLimitLiters: 150.00,
      isActive: true
    }
  });

  await prisma.creditVehicle.upsert({
    where: {
      customerId_vehicleNumber: {
        customerId: creditCustomer.id,
        vehicleNumber: 'WB-02-XY-9876'
      }
    },
    update: {},
    create: {
      customerId: creditCustomer.id,
      vehicleNumber: 'WB-02-XY-9876',
      driverName: 'Gurpreet Singh',
      dailyLimitLiters: 250.00,
      isActive: true
    }
  });

  console.log('✅ Credit customers and fleet vehicles initialized.');

  // 10. Suppliers (Oil Marketing Companies)
  const ioclSupplier = await prisma.supplier.upsert({
    where: { supplierCode: 'SUP-IOCL-01' },
    update: {},
    create: {
      name: 'Indian Oil Corporation Ltd (IOCL)',
      supplierCode: 'SUP-IOCL-01',
      contactPerson: 'Arun Mukherjee (Terminal Manager)',
      phone: '+919830022334',
      email: 'sales.kolkata@indianoil.in',
      gstin: '19AAACI1681G1ZM',
      address: 'IOCL Mourigram Terminal, Andul Road, Howrah, WB - 711302',
      status: CommonStatus.ACTIVE
    }
  });

  const bpclSupplier = await prisma.supplier.upsert({
    where: { supplierCode: 'SUP-BPCL-01' },
    update: {},
    create: {
      name: 'Bharat Petroleum Corporation Ltd (BPCL)',
      supplierCode: 'SUP-BPCL-01',
      contactPerson: 'Sanjay Sengupta (Supply Officer)',
      phone: '+919830033445',
      email: 'kolkata.terminal@bharatpetroleum.in',
      gstin: '19AAACB2902M1ZT',
      address: 'BPCL Budge Budge Installation, 24 Parganas South, WB - 700137',
      status: CommonStatus.ACTIVE
    }
  });

  console.log('✅ Suppliers (IOCL & BPCL) initialized.');

  // 11. Initial Stock Ledger Entries (Opening Balances)
  const existingLedgerPetrol = await prisma.stockLedger.findFirst({
    where: { tankId: petrolTank.id }
  });
  if (!existingLedgerPetrol) {
    await prisma.stockLedger.create({
      data: {
        tankId: petrolTank.id,
        fuelTypeId: petrolFuel.id,
        transactionType: 'OPENING',
        referenceType: 'INITIAL_SETUP',
        quantityIn: 16800.00,
        quantityOut: 0.00,
        balanceAfter: 16800.00,
        unitPrice: 104.95,
        description: 'Initial physical stock audit opening balance',
        recordedById: owner.id
      }
    });
  }

  const existingLedgerDiesel = await prisma.stockLedger.findFirst({
    where: { tankId: dieselTank.id }
  });
  if (!existingLedgerDiesel) {
    await prisma.stockLedger.create({
      data: {
        tankId: dieselTank.id,
        fuelTypeId: dieselFuel.id,
        transactionType: 'OPENING',
        referenceType: 'INITIAL_SETUP',
        quantityIn: 21500.00,
        quantityOut: 0.00,
        balanceAfter: 21500.00,
        unitPrice: 91.80,
        description: 'Initial physical stock audit opening balance',
        recordedById: owner.id
      }
    });
  }

  // 11. Currency Denominations
  const defaultDenominations = [
    { value: 500, type: 'NOTE' as const, label: 'Rs. 500 Note', displayOrder: 1 },
    { value: 200, type: 'NOTE' as const, label: 'Rs. 200 Note', displayOrder: 2 },
    { value: 100, type: 'NOTE' as const, label: 'Rs. 100 Note', displayOrder: 3 },
    { value: 50, type: 'NOTE' as const, label: 'Rs. 50 Note', displayOrder: 4 },
    { value: 20, type: 'NOTE' as const, label: 'Rs. 20 Note', displayOrder: 5 },
    { value: 10, type: 'NOTE' as const, label: 'Rs. 10 Note', displayOrder: 6 },
    { value: 20, type: 'COIN' as const, label: 'Rs. 20 Coin', displayOrder: 7 },
    { value: 10, type: 'COIN' as const, label: 'Rs. 10 Coin', displayOrder: 8 },
    { value: 5, type: 'COIN' as const, label: 'Rs. 5 Coin', displayOrder: 9 },
    { value: 2, type: 'COIN' as const, label: 'Rs. 2 Coin', displayOrder: 10 },
    { value: 1, type: 'COIN' as const, label: 'Rs. 1 Coin', displayOrder: 11 },
  ];

  for (const d of defaultDenominations) {
    await prisma.currencyDenomination.upsert({
      where: {
        value_type: { value: d.value, type: d.type }
      },
      update: { label: d.label, displayOrder: d.displayOrder, isActive: true },
      create: {
        value: d.value,
        type: d.type,
        label: d.label,
        displayOrder: d.displayOrder,
        isActive: true
      }
    });
  }
  console.log('✅ Standard currency denominations seeded.');

  // 12. Default Discrepancy Detection Thresholds
  const existingThresholds = await prisma.discrepancyThresholdConfig.findFirst();
  if (!existingThresholds) {
    await prisma.discrepancyThresholdConfig.create({
      data: {
        maxTestingLitersPerShift: 15.00,
        unusuallyHighSalesLiters: 3000.00,
        unusuallyLowSalesLiters: 5.00,
        cashVarianceWarningThreshold: 50.00,
        cashVarianceCriticalThreshold: 500.00,
        stockDipToleranceLiters: 50.00,
        purchaseQuantityToleranceLiters: 10.00,
        shiftClosingGraceHours: 2.00,
        priceCalculationTolerance: 1.00
      }
    });
    console.log('✅ Default discrepancy threshold configuration seeded.');
  }

  console.log('✅ Stock ledger initialized with opening balances.');
  console.log('✅ Shifts and employee assignments created.');
  console.log('🎉 Seed complete!');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
