import React, { useState, useEffect } from 'react';
import { Settings, Save, RefreshCw, AlertCircle, Building2 } from 'lucide-react';
import { api } from '../../api/client.js';
import { StationProfile } from '../../types/index.js';

export const SettingsPage: React.FC = () => {
  const [profile, setProfile] = useState<StationProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form Fields
  const [pumpName, setPumpName] = useState('');
  const [companyName, setCompanyName] = useState('BPCL');
  const [dealerCode, setDealerCode] = useState('');
  const [gstin, setGstin] = useState('');
  const [vatTinNumber, setVatTinNumber] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const fetchProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<StationProfile>('/station/profile');
      setProfile(data);
      setPumpName(data.pumpName);
      setCompanyName(data.companyName);
      setDealerCode(data.dealerCode);
      setGstin(data.gstin);
      setVatTinNumber(data.vatTinNumber || '');
      setAddressLine(data.addressLine);
      setCity(data.city);
      setState(data.state);
      setPincode(data.pincode);
      setPhone(data.phone);
      setEmail(data.email || '');
    } catch (err: any) {
      setError(err.message || 'Failed to load station profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await api.put<StationProfile>('/station/profile', {
        pumpName,
        companyName,
        dealerCode,
        gstin,
        vatTinNumber: vatTinNumber || null,
        addressLine,
        city,
        state,
        pincode,
        phone,
        email: email || null,
        currency: 'INR',
        timezone: 'Asia/Kolkata'
      });
      setProfile(updated);
      setSuccessMsg('Station profile and business parameters updated successfully.');
    } catch (err: any) {
      setError(err.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 gap-2">
        <RefreshCw className="w-5 h-5 animate-spin text-sky-600" />
        <span className="text-xs font-medium">Loading station settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* HEADER */}
      <div className="pb-4 border-b border-slate-200">
        <h1 className="text-xl font-bold text-slate-800">Station Profile & Business Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure OMC dealership credentials, legal GSTIN registration, retail invoice metadata, and operational parameters
        </p>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700">
          ✓ {successMsg}
        </div>
      )}

      {/* FORM CARD */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6">
        <form onSubmit={handleSaveProfile} className="space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 text-slate-800 font-bold text-sm">
            <Building2 className="w-4 h-4 text-sky-600" />
            <span>Retail Petroleum Outlet Particulars</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Petrol Pump Name *
              </label>
              <input
                type="text"
                required
                value={pumpName}
                onChange={(e) => setPumpName(e.target.value)}
                placeholder="e.g. Qelvora Bharat Petroleum Station"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Oil Marketing Company (OMC) *
              </label>
              <select
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              >
                <option value="BPCL">Bharat Petroleum Corporation Ltd (BPCL)</option>
                <option value="IOCL">Indian Oil Corporation Ltd (IOCL)</option>
                <option value="HPCL">Hindustan Petroleum Corporation Ltd (HPCL)</option>
                <option value="Nayara">Nayara Energy</option>
                <option value="Shell">Shell India</option>
                <option value="Jio-bp">Jio-bp (Reliance-BP)</option>
                <option value="Private">Private Retailer</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dealer SAP / Retail Code *
              </label>
              <input
                type="text"
                required
                value={dealerCode}
                onChange={(e) => setDealerCode(e.target.value)}
                placeholder="BPCL-KOL-8921"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GSTIN Registration *
              </label>
              <input
                type="text"
                required
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="19AAACB1234F1Z8"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                State VAT / TIN Number
              </label>
              <input
                type="text"
                value={vatTinNumber}
                onChange={(e) => setVatTinNumber(e.target.value)}
                placeholder="19012345678"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Station Address Line *
            </label>
            <input
              type="text"
              required
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              placeholder="Plot 42, Grand Trunk Road, Durgapur Expressway"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                City / Town *
              </label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Kolkata"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                State *
              </label>
              <input
                type="text"
                required
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="West Bengal"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Postal PIN Code *
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="700091"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Station Contact Number *
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Official Station Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="station@petrolpump.com"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          {/* Operational Localization */}
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1">
                Accounting Currency
              </span>
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-700">
                INR (₹) - Indian Rupee
              </div>
            </div>
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1">
                Forecourt Timezone
              </span>
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-700">
                Asia/Kolkata (UTC+05:30)
              </div>
            </div>
          </div>

          <div className="pt-4 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-medium shadow-sm flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Station Settings'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
