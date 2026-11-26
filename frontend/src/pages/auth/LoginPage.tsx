import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Fuel, Lock, Phone, AlertCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { api } from '../../api/client.js';

export const LoginPage: React.FC = () => {
  const [identifier, setIdentifier] = useState('admin@petrolpump.com');
  const [password, setPassword] = useState('Admin@123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const data: any = await api.post('/auth/login', { identifier, password });
      login(data.token, data.user);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const setDemoAccount = (id: string, pass: string) => {
    setIdentifier(id);
    setPassword(pass);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-sky-600 rounded-2xl mx-auto flex items-center justify-center text-white shadow-lg shadow-sky-600/30 mb-3">
            <Fuel className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">
            Petrol Pump Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Enterprise Forecourt Retail & Station Administration Platform
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200/80 p-8">
          <div className="mb-6">
            <h2 className="text-base font-semibold text-slate-800">Account Sign In</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter your authorized phone number or email to access the station portal
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email or Mobile Number
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin@petrolpump.com or +919999900001"
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600 focus:bg-white transition-all"
                />
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600 focus:bg-white transition-all"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs rounded-xl shadow-md shadow-sky-600/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 mt-2"
            >
              {loading ? (
                <span>Authenticating...</span>
              ) : (
                <>
                  <span>Sign In to Station Console</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Access Roles */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              <span>Quick Role Selector (One-Click Testing)</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDemoAccount('admin@petrolpump.com', 'Admin@123')}
                className="p-2 text-left rounded-lg border border-sky-100 bg-sky-50/50 hover:bg-sky-100/70 transition-colors"
              >
                <div className="text-[11px] font-bold text-sky-900">Owner</div>
                <div className="text-[10px] text-sky-600 truncate">Full Admin</div>
              </button>
              <button
                type="button"
                onClick={() => setDemoAccount('manager@petrolpump.com', 'Manager@123')}
                className="p-2 text-left rounded-lg border border-amber-100 bg-amber-50/50 hover:bg-amber-100/70 transition-colors"
              >
                <div className="text-[11px] font-bold text-amber-900">Manager</div>
                <div className="text-[10px] text-amber-600 truncate">Station Lead</div>
              </button>
              <button
                type="button"
                onClick={() => setDemoAccount('attendant1@petrolpump.com', 'Worker@123')}
                className="p-2 text-left rounded-lg border border-emerald-100 bg-emerald-50/50 hover:bg-emerald-100/70 transition-colors"
              >
                <div className="text-[11px] font-bold text-emerald-900">Worker</div>
                <div className="text-[10px] text-emerald-600 truncate">Attendant</div>
              </button>
            </div>
          </div>
        </div>

        {/* Security Footer */}
        <div className="text-center mt-6 text-xs text-slate-400">
          Strict Audit Trail &copy; {new Date().getFullYear()} Petrol Pump Management System. All rights reserved.
        </div>
      </div>
    </div>
  );
};
