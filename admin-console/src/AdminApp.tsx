import React, { useState, useEffect } from 'react';
import { AdminLayout, AdminPageTab } from './components/AdminLayout';
import { AdminFeedbackProvider, useAdminFeedback } from './components/AdminFeedback';
import { DashboardPage } from './pages/DashboardPage';
import { UsersPage } from './pages/UsersPage';
import { ContentPage } from './pages/ContentPage';
import { AlgorithmPage } from './pages/AlgorithmPage';
import { CuratedLabsPage } from './pages/CuratedLabsPage';
import { ReportsPage } from './pages/ReportsPage';
import { BlocksSafetyPage } from './pages/BlocksSafetyPage';
import { LegalMessagesCallsPage } from './pages/LegalMessagesCallsPage';
import { AppVersionsPage } from './pages/AppVersionsPage';
import { PushNotificationsPage } from './pages/PushNotificationsPage';
import { FeatureFlagsPage } from './pages/FeatureFlagsPage';
import { VerificationSupportPage } from './pages/VerificationSupportPage';
import { MediaStoragePage } from './pages/MediaStoragePage';
import { AnalyticsExportsPage } from './pages/AnalyticsExportsPage';
import { StaffManagementPage } from './pages/StaffManagementPage';
import { SystemHealthPage } from './pages/SystemHealthPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { LiveActivityPage } from './pages/LiveActivityPage';
import { MonetizationPage } from './pages/MonetizationPage';
import { WebsiteCmsPage } from './pages/WebsiteCmsPage';
import { PlatformSettingsPage } from './pages/PlatformSettingsPage';
import { Language } from './i18n';
import {
  Shield,
  Lock,
  Eye,
  EyeOff,
  ArrowLeft,
  KeyRound,
  AlertCircle,
  Sun,
  Moon,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../../src/firebase';
import { useAppStore } from '../../src/store';
import type { AdminSession } from './types';
import {
  fetchAdminAuthStatus,
  loginAdminWithFirebase,
  loginAdminWithPasscode,
  setAdminAuthSession,
  setupAdminMasterPasscode,
  verifyCurrentAdminSession,
} from './services/adminService';

const AdminConsoleInner: React.FC<{ onExitAdmin?: () => void }> = ({ onExitAdmin = () => {} }) => {
  const [currentTab, setCurrentTab] = useState<AdminPageTab>('dashboard');
  const [lang, setLang] = useState<Language>('en');
  const [isDark, setIsDark] = useState(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return false;
  });

  const [session, setSession] = useState<AdminSession | null>(null);
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lockoutTimer, setLockoutTimer] = useState(0);

  const { notify } = useAdminFeedback();

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const [status, valid] = await Promise.all([
        fetchAdminAuthStatus(),
        verifyCurrentAdminSession(),
      ]);
      if (!mounted) return;
      setBootstrapRequired(Boolean(status.bootstrapRequired));
      if (!valid) {
        setSession(null);
      }
      setAuthStatusLoading(false);
    };
    init();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (lockoutTimer <= 0) return;
    const timer = setInterval(() => {
      setLockoutTimer((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutTimer]);

  const handleThemeToggle = () => {
    const next = !isDark;
    setIsDark(next);
    try {
      useAppStore.getState().setAppTheme(next ? 'dark' : 'light');
    } catch {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
      }
    }
  };

  const handleSetupPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passcode.trim().length < 8) {
      setErrorMsg('Passcode must be at least 8 characters.');
      return;
    }
    if (passcode.trim() !== confirmPasscode.trim()) {
      setErrorMsg('Passcodes do not match.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await setupAdminMasterPasscode(passcode.trim());
      setSession(res.session);
      setBootstrapRequired(false);
      setPasscode('');
      setConfirmPasscode('');
      notify('Admin master passcode configured and unlocked.', 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasscodeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutTimer > 0 || !passcode.trim()) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await loginAdminWithPasscode(passcode.trim());
      setSession(res.session);
      setPasscode('');
      notify('Signed in to Ennvo Admin Console.', 'success');
    } catch (err: any) {
      const msg = String(err?.message || 'Authentication failed');
      setErrorMsg(msg);
      if (msg.toLowerCase().includes('60 seconds') || msg.toLowerCase().includes('try again')) {
        setLockoutTimer(60);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirebaseStaffLogin = async () => {
    setSubmitting(true);
    setErrorMsg('');
    try {
      let user = auth.currentUser;
      if (!user) {
        const cred = await signInWithPopup(auth, googleProvider);
        user = cred.user;
      }
      if (!user) throw new Error('Sign in cancelled');
      const idToken = await user.getIdToken(true);
      const res = await loginAdminWithFirebase(idToken);
      setSession(res.session);
      notify(`Verified staff session (${res.session.email})`, 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google / Firebase staff verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLockConsole = () => {
    setAdminAuthSession(null, null);
    setSession(null);
    notify('Admin console locked.', 'info');
  };

  if (!session) {
    return (
      <div className="admin-console-root min-h-screen w-full flex items-center justify-center p-5 sm:p-8 bg-[#f5f7fa] dark:bg-[#080a0f] text-slate-900 dark:text-slate-100 font-sans overflow-y-auto">
        <div className="w-full max-w-lg bg-white dark:bg-[#11151d] border border-slate-200 dark:border-white/10 rounded-3xl p-8 sm:p-10 shadow-xl relative">
          <div className="flex items-center justify-between mb-7">
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to App</span>
            </button>
            <button
              type="button"
              onClick={handleThemeToggle}
              className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-sky-600" />}
            </button>
          </div>

          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-sky-600 text-white flex items-center justify-center shadow-lg shadow-sky-600/20 mb-5">
              <Shield className="w-8 h-8" strokeWidth={2.2} />
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 mb-2">
              <Lock className="w-3.5 h-3.5" />
              <span>{bootstrapRequired ? 'First-Run Security Setup' : 'Server-Verified Admin Access'}</span>
            </div>

            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white">
              Ennvo Admin Control Center
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-sm leading-relaxed">
              {bootstrapRequired
                ? 'Set a strong server-hashed master passcode (8+ chars) to protect your platform operations.'
                : 'Authenticate via authorized staff Google account or your server master passcode.'}
            </p>
          </div>

          {authStatusLoading ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Checking security status...
            </div>
          ) : bootstrapRequired ? (
            <form onSubmit={handleSetupPasscode} className="mt-6 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Create Master Passcode (8+ characters)
                </label>
                <div className="relative">
                  <input
                    type={showPasscode ? 'text' : 'password'}
                    value={passcode}
                    onChange={(e) => {
                      setPasscode(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="Enter new master passcode"
                    className="w-full py-3 pl-3.5 pr-10 bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/10 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasscode(!showPasscode)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm Master Passcode
                </label>
                <input
                  type={showPasscode ? 'text' : 'password'}
                  value={confirmPasscode}
                  onChange={(e) => {
                    setConfirmPasscode(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Re-enter passcode"
                  className="w-full py-3 px-3.5 bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/10 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>

              {errorMsg && (
                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 text-xs bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-3 rounded-xl">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || passcode.trim().length < 8}
                className="w-full py-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? 'Securing Console...' : 'Save Passcode & Enter Console'}</span>
              </button>
            </form>
          ) : (
            <div className="mt-6 space-y-4">
              <button
                type="button"
                disabled={submitting}
                onClick={handleFirebaseStaffLogin}
                className="w-full py-3 px-4 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 disabled:opacity-50 font-semibold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-sky-400 dark:text-sky-600" />
                <span>
                  {auth.currentUser?.email
                    ? `Verify Staff Session (${auth.currentUser.email})`
                    : 'Sign In with Authorized Staff Google Account'}
                </span>
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
                <span className="shrink mx-3 text-[11px] font-medium text-slate-400">or master passcode</span>
                <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
              </div>

              <form onSubmit={handlePasscodeLogin} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Server Master Passcode
                  </label>
                  <div className="relative">
                    <input
                      type={showPasscode ? 'text' : 'password'}
                      value={passcode}
                      disabled={lockoutTimer > 0}
                      onChange={(e) => {
                        setPasscode(e.target.value);
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder={lockoutTimer > 0 ? `Locked (${lockoutTimer}s)` : 'Enter master passcode'}
                      className="w-full py-3 pl-3.5 pr-10 bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/10 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-sky-500 disabled:opacity-50"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode(!showPasscode)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 cursor-pointer"
                    >
                      {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 text-xs bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-3 rounded-xl">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!passcode.trim() || lockoutTimer > 0 || submitting}
                  className="w-full py-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{lockoutTimer > 0 ? `Locked (${lockoutTimer}s)` : submitting ? 'Verifying...' : 'Unlock Admin Console'}</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  const renderCurrentPage = () => {
    switch (currentTab) {
      case 'dashboard':
        return <DashboardPage lang={lang} onNavigate={setCurrentTab} />;
      case 'liveActivity':
        return <LiveActivityPage lang={lang} />;
      case 'users':
        return <UsersPage lang={lang} />;
      case 'content':
        return <ContentPage lang={lang} />;
      case 'algorithm':
        return <AlgorithmPage lang={lang} />;
      case 'labs':
        return <CuratedLabsPage lang={lang} />;
      case 'reports':
        return <ReportsPage lang={lang} />;
      case 'monetization':
        return <MonetizationPage lang={lang} />;
      case 'cms':
        return <WebsiteCmsPage lang={lang} />;
      case 'blocks':
        return <BlocksSafetyPage lang={lang} />;
      case 'legal':
        return <LegalMessagesCallsPage lang={lang} />;
      case 'appVersions':
        return <AppVersionsPage lang={lang} />;
      case 'push':
        return <PushNotificationsPage lang={lang} />;
      case 'flags':
        return <FeatureFlagsPage lang={lang} />;
      case 'settings':
        return <PlatformSettingsPage lang={lang} />;
      case 'support':
        return <VerificationSupportPage lang={lang} />;
      case 'media':
        return <MediaStoragePage lang={lang} />;
      case 'analytics':
        return <AnalyticsExportsPage lang={lang} />;
      case 'staff':
        return <StaffManagementPage lang={lang} />;
      case 'health':
        return <SystemHealthPage lang={lang} />;
      case 'auditLogs':
        return <AuditLogsPage lang={lang} />;
      default:
        return <DashboardPage lang={lang} onNavigate={setCurrentTab} />;
    }
  };

  return (
    <AdminLayout
      currentTab={currentTab}
      onTabChange={setCurrentTab}
      lang={lang}
      onLangChange={setLang}
      isDark={isDark}
      onThemeToggle={handleThemeToggle}
      onExitAdmin={onExitAdmin}
      onLockConsole={handleLockConsole}
      adminSession={session}
    >
      {renderCurrentPage()}
    </AdminLayout>
  );
};

export const AdminApp: React.FC<{ onExitAdmin?: () => void }> = ({ onExitAdmin }) => (
  <AdminFeedbackProvider>
    <AdminConsoleInner onExitAdmin={onExitAdmin} />
  </AdminFeedbackProvider>
);

export default AdminApp;
