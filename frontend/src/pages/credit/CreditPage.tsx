import React, { useState, useEffect } from 'react';
import {
  Receipt,
  Plus,
  RefreshCw,
  AlertCircle,
  Truck,
  IndianRupee,
  FileText,
  DollarSign
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.js';
import { CreditCustomer, CustomerLedgerEntry, PaymentMode } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CardSkeleton } from '../../components/common/Skeleton.js';

export const CreditPage: React.FC = () => {
  const { user } = useAuth();
  const isManagerOrOwner = user?.role === 'OWNER' || user?.role === 'MANAGER';
  const [customers, setCustomers] = useState<CreditCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Customer Modal
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [creditLimit, setCreditLimit] = useState('50000');

  // Vehicle Modal
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [targetCustomerId, setTargetCustomerId] = useState<string | null>(null);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [dailyLimit, setDailyLimit] = useState('100');

  // Ledger Statement Modal
  const [ledgerModalOpen, setLedgerModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<CreditCustomer | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<CustomerLedgerEntry[]>([]);

  // Payment Recovery Modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('CASH');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const fetchCustomers = async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<CreditCustomer[]>('/credit/customers', { force, signal });
      if (!signal?.aborted) setCustomers(data);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load credit customer accounts.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchCustomers(false, controller.signal);
    return () => controller.abort();
  }, []);

  const openCustomerModal = () => {
    setCompanyName('');
    setContactPerson('');
    setPhone('');
    setGstin('');
    setCreditLimit('50000');
    setCustomerModalOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/credit/customers', {
        companyName,
        contactPerson,
        phone,
        gstin: gstin || null,
        creditLimit: parseFloat(creditLimit)
      });
      setCustomerModalOpen(false);
      fetchCustomers();
    } catch (err: any) {
      alert(err.message || 'Failed to create customer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCustomerId) return;
    setSubmitting(true);
    try {
      await api.post(`/credit/customers/${targetCustomerId}/vehicles`, {
        vehicleNumber,
        driverName: driverName || null,
        dailyLimitLiters: dailyLimit ? parseFloat(dailyLimit) : null
      });
      setVehicleModalOpen(false);
      setVehicleNumber('');
      setDriverName('');
      fetchCustomers();
    } catch (err: any) {
      alert(err.message || 'Failed to register vehicle');
    } finally {
      setSubmitting(false);
    }
  };

  const openLedgerModal = async (cust: CreditCustomer) => {
    setSelectedCustomer(cust);
    try {
      const data: any = await api.get(`/credit/customers/${cust.id}/ledger`);
      setLedgerEntries(data.ledgerEntries || []);
      setLedgerModalOpen(true);
    } catch (err: any) {
      alert(err.message || 'Failed to fetch customer ledger');
    }
  };

  const handleRecordRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || !payAmount) return;
    setSubmitting(true);
    try {
      await api.post('/credit/payments', {
        customerId: selectedCustomer.id,
        amountPaid: parseFloat(payAmount),
        paymentMode: payMode,
        referenceNumber: payRef || null,
        notes: payNotes || null
      });
      setPaymentModalOpen(false);
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      openLedgerModal(selectedCustomer);
      fetchCustomers();
    } catch (err: any) {
      alert(err.message || 'Failed to log payment recovery');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && customers.length === 0) {
    return (
      <div className="space-y-4">
        <CardSkeleton count={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Credit Customers (Udhaar)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isManagerOrOwner
              ? 'Manage credit limits, vehicle lists, credit sales, and customer payments'
              : 'See customer credit balance, vehicles, and collect payment'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchCustomers(true)}
            className="p-2 min-h-[42px] min-w-[42px] flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4 text-slate-400" />
          </button>
          {isManagerOrOwner && (
            <button
              onClick={openCustomerModal}
              className="px-3.5 py-2 min-h-[42px] text-xs font-medium text-white bg-[#193653] rounded-lg hover:bg-[#315B80] shadow-sm flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Credit Customer</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* CUSTOMERS GRID */}
      {customers.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No Credit Accounts Registered"
          description="Click the button above to register your first institutional or fleet credit client."
          actionText="Register Customer"
          onAction={openCustomerModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {customers.map((cust) => {
            const bal = Number(cust.currentBalance);
            const limit = Number(cust.creditLimit);
            const pct = limit > 0 ? (bal / limit) * 100 : 0;

            return (
              <div
                key={cust.id}
                className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">{cust.companyName}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Contact: {cust.contactPerson} • {cust.phone}
                      </p>
                    </div>
                    <Badge variant={cust.isActive ? 'success' : 'neutral'}>
                      {cust.isActive ? 'Active' : 'Suspended'}
                    </Badge>
                  </div>

                  {/* Balance vs Limit */}
                  <div className="mt-4 p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="flex justify-between items-baseline mb-1">
                      <span className="text-[11px] text-slate-500 font-semibold">
                        Due Amount
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Limit: ₹{limit.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="text-xl font-bold font-mono text-amber-800">
                      ₹{bal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>

                    <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          pct > 90 ? 'bg-rose-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.min(pct, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Registered Vehicles */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5" />
                        <span>Vehicles ({cust.vehicles?.length || 0})</span>
                      </span>
                      <button
                        onClick={() => {
                          setTargetCustomerId(cust.id);
                          setVehicleNumber('');
                          setDriverName('');
                          setVehicleModalOpen(true);
                        }}
                        className="text-xs text-[#315B80] hover:text-[#193653] font-bold"
                      >
                        + Add Vehicle
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {cust.vehicles?.length === 0 ? (
                        <span className="text-xs text-slate-400">No vehicles added</span>
                      ) : (
                        cust.vehicles?.map((v) => (
                          <span
                            key={v.id}
                            className="px-2 py-0.5 bg-slate-100 text-slate-700 text-[11px] font-mono rounded border border-slate-200"
                          >
                            {v.vehicleNumber}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    onClick={() => openLedgerModal(cust)}
                    className="px-3 py-2 min-h-[42px] text-xs font-semibold text-slate-700 hover:text-[#193653] bg-slate-50 hover:bg-slate-100 rounded-lg flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View History</span>
                  </button>

                  <button
                    onClick={() => {
                      setSelectedCustomer(cust);
                      setPayAmount('');
                      setPaymentModalOpen(true);
                    }}
                    className="px-3 py-2 min-h-[42px] text-xs font-semibold text-[#16865B] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1.5"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>Collect Payment</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* REGISTER CUSTOMER MODAL */}
      <Modal
        isOpen={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title="Register B2B Fleet Credit Customer"
        subtitle="Establish credit limits and fleet billing terms for institutional accounts"
      >
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Company / Client Name *
            </label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. National Express Logistics Pvt Ltd"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Person *
              </label>
              <input
                type="text"
                required
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="e.g. Suresh Pillai"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number *
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98300 00000"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GSTIN Number (Optional)
              </label>
              <input
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="19AABCN9988P1Z5"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Credit Limit (₹) *
              </label>
              <input
                type="number"
                required
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="50000"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCustomerModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm"
            >
              {submitting ? 'Registering...' : 'Register Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ADD VEHICLE MODAL */}
      <Modal
        isOpen={vehicleModalOpen}
        onClose={() => setVehicleModalOpen(false)}
        title="Add Fleet Vehicle to Account"
        subtitle="Authorize specific transport vehicles to draw fuel against credit slips"
      >
        <form onSubmit={handleAddVehicle} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Vehicle Registration Number *
            </label>
            <input
              type="text"
              required
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
              placeholder="e.g. WB-02-AB-1234"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Driver Name
              </label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="e.g. Manish Yadav"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Daily Limit (Liters)
              </label>
              <input
                type="number"
                value={dailyLimit}
                onChange={(e) => setDailyLimit(e.target.value)}
                placeholder="100"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setVehicleModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm"
            >
              {submitting ? 'Adding...' : 'Add Vehicle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* LEDGER STATEMENT MODAL */}
      <Modal
        isOpen={ledgerModalOpen}
        onClose={() => setLedgerModalOpen(false)}
        title={`Ledger Statement: ${selectedCustomer?.companyName}`}
        subtitle={`Current Balance: ₹${Number(selectedCustomer?.currentBalance || 0).toFixed(2)} • Limit: ₹${Number(selectedCustomer?.creditLimit || 0).toFixed(2)}`}
        maxWidth="xl"
      >
        <div className="space-y-4">
          <div className="max-h-72 overflow-y-auto overflow-x-auto scroll-touch border border-[#E3E8EF] rounded-xl">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-50 text-slate-500 font-sans font-medium border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Reference / Slip</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3 text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {ledgerEntries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400 font-sans">
                      No transactions recorded in customer ledger yet.
                    </td>
                  </tr>
                ) : (
                  ledgerEntries.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 text-[11px] text-slate-500">
                        {new Date(l.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 font-sans font-bold">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded ${
                            l.entryType === 'CREDIT_SALE'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {l.entryType === 'CREDIT_SALE' ? 'DEBIT (FUEL)' : 'CREDIT (PAYMENT)'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{l.referenceNumber || 'N/A'}</td>
                      <td
                        className={`py-2.5 px-3 font-bold ${
                          l.entryType === 'CREDIT_SALE' ? 'text-amber-800' : 'text-emerald-700'
                        }`}
                      >
                        {l.entryType === 'CREDIT_SALE' ? '+' : '-'}₹{Number(l.amount).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                        ₹{Number(l.runningBalance).toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>

      {/* RECORD PAYMENT RECOVERY MODAL */}
      <Modal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title={`Collect Payment: ${selectedCustomer?.companyName}`}
        subtitle="Enter money received from customer to reduce due amount"
      >
        <form onSubmit={handleRecordRecovery} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Amount Received (₹) *
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="e.g. 5000"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-base font-mono font-bold"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Mode *
              </label>
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI / Bank Transfer</option>
                <option value="DEBIT_CARD">Cheque / Card</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Slip / Cheque / UTR No.
              </label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setPaymentModalOpen(false)}
              className="px-4 py-2.5 min-h-[44px] text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-[#16865B] hover:bg-emerald-700 rounded-lg shadow-sm"
            >
              {submitting ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
