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

export const MaintenanceScreen: React.FC<{ message?: string }> = ({ message }) => {
  return (
    <div className="fixed inset-0 z-[99998] bg-white dark:bg-black flex flex-col items-center justify-center p-6 text-center">
      <div className="w-20 h-20 rounded-3xl bg-purple-50 dark:bg-purple-950/40 flex items-center justify-center text-purple-600 mb-6 shadow-xl border border-purple-100 dark:border-purple-900/40">
        <Hammer className="w-10 h-10 animate-bounce" />
      </div>

      <h1 className="text-2xl font-black text-gray-900 dark:text-white mb-3">
        Ennvo Under Maintenance
      </h1>

      <p className="text-sm text-gray-600 dark:text-gray-300 max-w-sm mb-8 leading-relaxed">
        {message || 'We are performing scheduled infrastructure upgrades to make Ennvo even faster. Please check back shortly!'}
      </p>

      <div className="flex items-center space-x-2 text-xs font-semibold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/30 px-4 py-2 rounded-full">
        <Sparkles className="w-4 h-4" />
        <span>Ennvo Web Cloud</span>
      </div>
    </div>
  );
};
