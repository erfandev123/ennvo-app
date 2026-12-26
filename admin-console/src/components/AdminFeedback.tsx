import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, AlertOctagon } from 'lucide-react';

type ToastTone = 'success' | 'error' | 'info';

interface ToastMessage {
  id: string;
  title: string;
  tone: ToastTone;
}

interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  defaultReason?: string;
}

interface FeedbackContextValue {
  notify: (title: string, tone?: ToastTone) => void;
  askConfirm: (opts: ConfirmOptions) => Promise<{ confirmed: boolean; reason: string }>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export const AdminFeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<{
    opts: ConfirmOptions;
    resolve: (res: { confirmed: boolean; reason: string }) => void;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');

  const notify = useCallback((title: string, tone: ToastTone = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const askConfirm = useCallback((opts: ConfirmOptions) => {
    setReasonInput(opts.defaultReason || '');
    return new Promise<{ confirmed: boolean; reason: string }>((resolve) => {
      setPendingConfirm({ opts, resolve });
    });
  }, []);

  const closeConfirm = (confirmed: boolean) => {
    if (!pendingConfirm) return;
    const { resolve } = pendingConfirm;
    setPendingConfirm(null);
    resolve({ confirmed, reason: reasonInput.trim() });
    setReasonInput('');
  };

  return (
    <FeedbackContext.Provider value={{ notify, askConfirm }}>
      {children}

      {/* Floating Toasts */}
      <div className="fixed bottom-5 right-5 z-[120] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => {
          const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? AlertOctagon : Info;
          const colors =
            t.tone === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : t.tone === 'error'
              ? 'bg-rose-600 text-white border-rose-500'
              : 'bg-slate-900 dark:bg-zinc-800 text-white border-slate-700';

          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-lg text-xs font-semibold ${colors}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                className="opacity-80 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirmation / Audit Reason Modal */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#141821] rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  pendingConfirm.opts.danger
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                    : 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {pendingConfirm.opts.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {pendingConfirm.opts.description}
                </p>
              </div>
            </div>

            {pendingConfirm.opts.requireReason && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Audit Reason (Required)
                </label>
                <textarea
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder="Provide reason for audit trail..."
                  className="w-full p-2.5 text-xs bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-white h-20 resize-none focus:outline-none focus:border-sky-500"
                  autoFocus
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => closeConfirm(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pendingConfirm.opts.requireReason && !reasonInput.trim()}
                onClick={() => closeConfirm(true)}
                className={`px-4 py-2 text-xs font-bold rounded-xl text-white disabled:opacity-50 cursor-pointer ${
                  pendingConfirm.opts.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                {pendingConfirm.opts.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
};

export const useAdminFeedback = (): FeedbackContextValue => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    return {
      notify: () => {},
      askConfirm: async () => ({ confirmed: false, reason: '' }),
    };
  }
  return ctx;
};
