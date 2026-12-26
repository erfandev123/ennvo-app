import React, { useState } from 'react';
import { X, Megaphone, AlertTriangle, AlertOctagon, ExternalLink } from 'lucide-react';
import { GlobalPlatformNotice } from '../services/appConfigService';
import { detectClientPlatform } from '../utils/analyticsTracker';

const DISMISSED_KEY = 'ennvo_dismissed_notice_v2';

export const PlatformNoticeHost: React.FC<{
  notice: GlobalPlatformNotice | null | undefined;
  hidden?: boolean;
}> = ({ notice, hidden = false }) => {
  const [sessionDismissedId, setSessionDismissedId] = useState('');
  const [persistedDismissedId, setPersistedDismissedId] = useState<string>(() => {
    try {
      return localStorage.getItem(DISMISSED_KEY) || '';
    } catch {
      return '';
    }
  });

  if (hidden || !notice || !notice.enabled || !notice.message) return null;

  const platform = detectClientPlatform();
  if (notice.targetPlatform === 'android' && platform !== 'android_app') return null;
  if (notice.targetPlatform === 'web' && platform === 'android_app') return null;

  const noticeFingerprint = `${notice.id}:${notice.title}:${notice.message}`;
  if (sessionDismissedId === noticeFingerprint) return null;
  if (!notice.showEveryOpen && persistedDismissedId === noticeFingerprint) return null;

  const dismiss = () => {
    setSessionDismissedId(noticeFingerprint);
    if (!notice.showEveryOpen) {
      setPersistedDismissedId(noticeFingerprint);
      try {
        localStorage.setItem(DISMISSED_KEY, noticeFingerprint);
      } catch {}
    }
  };

  const severityStyles =
    notice.severity === 'urgent'
      ? {
          wrap: 'bg-rose-600 text-white border-rose-500',
          badge: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
          iconWrap: 'bg-white/20 text-white',
          btn: 'bg-white text-rose-700 hover:bg-rose-50',
          ctaModal: 'bg-rose-600 hover:bg-rose-700 text-white',
          Icon: AlertOctagon,
        }
      : notice.severity === 'warning'
      ? {
          wrap: 'bg-amber-500 text-slate-950 border-amber-400',
          badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
          iconWrap: 'bg-black/10 text-slate-950',
          btn: 'bg-slate-950 text-white hover:bg-slate-800',
          ctaModal: 'bg-amber-500 hover:bg-amber-600 text-slate-950',
          Icon: AlertTriangle,
        }
      : {
          wrap: 'bg-sky-600 text-white border-sky-500',
          badge: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
          iconWrap: 'bg-white/20 text-white',
          btn: 'bg-white text-sky-700 hover:bg-sky-50',
          ctaModal: 'bg-sky-600 hover:bg-sky-700 text-white',
          Icon: Megaphone,
        };

  const Icon = severityStyles.Icon;

  if (notice.displayType === 'modal') {
    return (
      <div
        className="fixed inset-0 z-[9995] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
        role="dialog"
        aria-modal="true"
        aria-label={notice.title || 'Ennvo Notice'}
        onClick={(e) => {
          if (e.target === e.currentTarget) dismiss();
        }}
      >
        <div className="w-full max-w-md bg-white dark:bg-[#11151d] rounded-3xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-2xl">
          {notice.imageUrl && (
            <div className="relative h-44 w-full bg-slate-900 overflow-hidden">
              <img
                src={notice.imageUrl}
                alt={notice.title || 'Announcement'}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={dismiss}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Close notice"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${severityStyles.wrap}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${severityStyles.badge}`}>
                      {notice.badgeText || (notice.severity === 'urgent' ? 'Important' : notice.severity === 'warning' ? 'Heads Up' : 'Notice')}
                    </span>
                  </div>
                  <h3 className="font-bold text-lg text-slate-900 dark:text-white leading-tight">
                    {notice.title || 'Ennvo Notice'}
                  </h3>
                </div>
              </div>
              {!notice.imageUrl && (
                <button
                  type="button"
                  onClick={dismiss}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                  aria-label="Close notice"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
              {notice.message}
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={dismiss}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer transition-colors"
              >
                Close
              </button>
              {notice.actionUrl && (
                <a
                  href={notice.actionUrl}
                  target={notice.actionUrl.startsWith('/') ? undefined : '_blank'}
                  rel="noopener noreferrer"
                  onClick={dismiss}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${severityStyles.ctaModal}`}
                >
                  <span>{notice.actionLabel || 'Open'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed top-[max(calc(var(--app-safe-top)+6px),8px)] left-0 right-0 z-[340] px-3 sm:px-6 flex justify-center pointer-events-none">
      <div
        className={`pointer-events-auto max-w-2xl w-full rounded-2xl border px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-3 ${severityStyles.wrap}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${severityStyles.iconWrap}`}>
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">{notice.title}</div>
            <div className="text-[11px] opacity-90 truncate">{notice.message}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {notice.actionUrl && (
            <a
              href={notice.actionUrl}
              target={notice.actionUrl.startsWith('/') ? undefined : '_blank'}
              rel="noopener noreferrer"
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${severityStyles.btn}`}
            >
              {notice.actionLabel || 'View'}
            </a>
          )}
          <button
            type="button"
            onClick={dismiss}
            className="p-1 rounded-lg hover:bg-black/15 cursor-pointer"
            aria-label="Dismiss announcement"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
