import React from 'react';
import { ShieldAlert, Hammer, ExternalLink, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';

export interface BannedInfo {
  status: 'banned' | 'suspended';
  bannedUntil?: number;
  reason?: string;
}

export const BannedSuspendedModal: React.FC<{ info: BannedInfo; onDismiss: () => void }> = ({
  info,
  onDismiss
}) => {
  const isSuspended = info.status === 'suspended';
  const untilFormatted = info.bannedUntil ? new Date(info.bannedUntil).toLocaleString() : 'Permanent';

  return (
    <div className="fixed inset-0 z-[99999] bg-black/80 flex items-center justify-center p-4">
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-md bg-white dark:bg-gray-900 rounded-3xl p-6 shadow-2xl border border-red-200 dark:border-red-900/50 text-center"
      >
        <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-950/60 flex items-center justify-center text-red-600 mx-auto mb-4">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
          {isSuspended ? 'Account Temporarily Suspended' : 'Account Permanently Suspended'}
        </h2>

        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          {info.reason || 'Your account was flagged for violating Ennvo community guidelines and safety rules.'}
        </p>

        {isSuspended && info.bannedUntil && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-3 mb-4 text-xs text-amber-800 dark:text-amber-200">
            Suspension ends on: <span className="font-semibold">{untilFormatted}</span>
          </div>
        )}

        <div className="space-y-2.5">
          <a
            href="mailto:ennvoapp@gmail.com?subject=Appeal%20Account%20Suspension"
            className="w-full py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold flex items-center justify-center space-x-2 transition-colors cursor-pointer"
          >
            <span>Submit Appeal to Support</span>
            <ExternalLink className="w-4 h-4" />
          </a>

          <button
            onClick={onDismiss}
            className="w-full py-2.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl text-sm font-medium transition-colors cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export const MaintenanceScreen: React.FC<{
  title?: string;
  message?: string;
  estimatedEndAt?: string;
  scope?: string;
}> = ({ title, message, estimatedEndAt, scope }) => {
  return (
    <div className="fixed inset-0 z-[99998] bg-[#f6f7f9] dark:bg-[#090b0f] flex flex-col items-center justify-center p-6 text-center">
      <div className="w-full max-w-md bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-8 flex flex-col items-center">
        <div className="w-14 h-14 rounded-2xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200/70 dark:border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400 mb-5">
          <Hammer className="w-7 h-7" />
        </div>

        <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight mb-2">
          {title || 'Ennvo Under Maintenance'}
        </h1>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
          {message || 'We are performing scheduled infrastructure upgrades to make Ennvo even faster. Please check back shortly!'}
        </p>

        {estimatedEndAt && (
          <div className="w-full py-2.5 px-4 rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06] text-xs text-slate-600 dark:text-slate-300 mb-5 tabular-nums">
            Estimated return: <strong className="text-slate-900 dark:text-white">{estimatedEndAt}</strong>
          </div>
        )}

        <div className="flex items-center gap-3 w-full">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex-1 h-10 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors cursor-pointer"
          >
            Check Again
          </button>
        </div>

        <div className="flex items-center space-x-1.5 text-[11px] font-medium text-slate-400 mt-5">
          <Sparkles className="w-3.5 h-3.5 text-sky-500" />
          <span>Ennvo Cloud{scope && scope !== 'full' ? ` · ${scope.toUpperCase()}` : ''}</span>
        </div>
      </div>
    </div>
  );
};

