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
    if (loading) return;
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
    <div className="min-h-dvh bg-[#F5F7FA] flex flex-col justify-center items-center p-4 pt-safe pb-safe">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-5 sm:mb-6">
          <div className="w-14 h-14 bg-[#193653] rounded-2xl mx-auto flex items-center justify-center text-white shadow-md mb-3">
            <Fuel className="w-8 h-8" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#243447] tracking-tight">
            Petrol Pump Management
          </h1>
          <p className="text-xs text-[#718096] mt-1">
            Enterprise Forecourt Retail & Station Administration Platform
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl shadow-lg border border-[#E3E8EF] p-5 sm:p-8">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-[#243447]">Account Sign In</h2>
            <p className="text-xs text-[#718096] mt-0.5">
              Enter your authorized phone number or email to access the station portal
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-[#DC4545]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="login-identifier" className="block text-xs font-semibold text-[#243447] mb-1.5">
                Email or Mobile Number
              </label>
              <div className="relative">
                <input
                  id="login-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin@petrolpump.com or +919999900001"
                  className="w-full pl-10 pr-3 py-3 min-h-[46px] bg-[#F5F7FA] border border-[#E3E8EF] rounded-xl text-base sm:text-sm text-[#243447] placeholder-[#718096]/70 focus:outline-none focus:ring-2 focus:ring-[#315B80]/25 focus:border-[#193653] focus:bg-white transition-all"
                />
                <Phone className="w-4 h-4 text-[#718096] absolute left-3.5 top-3.5" />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-[#243447] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3 py-3 min-h-[46px] bg-[#F5F7FA] border border-[#E3E8EF] rounded-xl text-base sm:text-sm text-[#243447] placeholder-[#718096]/70 focus:outline-none focus:ring-2 focus:ring-[#315B80]/25 focus:border-[#193653] focus:bg-white transition-all"
                />
                <Lock className="w-4 h-4 text-[#718096] absolute left-3.5 top-3.5" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 min-h-[48px] bg-[#193653] hover:bg-[#315B80] text-white font-semibold text-sm rounded-xl shadow-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50 mt-2"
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
          <div className="mt-6 pt-5 border-t border-[#E3E8EF]">
            <div className="text-[11px] font-semibold text-[#718096] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#315B80]" />
              <span>Quick Role Selector</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDemoAccount('admin@petrolpump.com', 'Admin@123')}
                className="p-2.5 min-h-[48px] text-left rounded-lg border border-[#d5e1ed] bg-[#eef3f8]/70 hover:bg-[#eef3f8] transition-colors"
              >
                <div className="text-xs font-bold text-[#193653]">Owner</div>
                <div className="text-[10px] text-[#315B80] truncate">Full Admin</div>
              </button>
              <button
                type="button"
                onClick={() => setDemoAccount('manager@petrolpump.com', 'Manager@123')}
                className="p-2.5 min-h-[48px] text-left rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 transition-colors"
              >
                <div className="text-xs font-bold text-amber-900">Manager</div>
                <div className="text-[10px] text-[#C18428] truncate">Station Lead</div>
              </button>
              <button
                type="button"
                onClick={() => setDemoAccount('attendant1@petrolpump.com', 'Worker@123')}
                className="p-2.5 min-h-[48px] text-left rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 transition-colors"
              >
                <div className="text-xs font-bold text-emerald-900">Worker</div>
                <div className="text-[10px] text-[#16865B] truncate">Attendant</div>
              </button>
            </div>
          </div>
        </div>

        {/* Security Footer */}
        <div className="text-center mt-5 text-xs text-[#718096]">
          Strict Audit Trail &copy; {new Date().getFullYear()} Petrol Pump Management System.
        </div>
      </div>
    </div>
  );
};
