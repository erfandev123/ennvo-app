import React, { useEffect, useMemo, useState } from 'react';
import { CreditCard, Crown, Plus, Trash2, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import {
  subscribeSubscriptionPlans,
  upsertSubscriptionPlan,
  deleteSubscriptionPlan,
  subscribeSubscriptions,
  grantOrUpdateSubscription,
  subscribePaymentReviews,
  resolvePaymentReview,
  formatAdminError,
} from '../services/adminService';
import type { PaymentReviewItem, SubscriptionPlan, SubscriptionRecord } from '../types';
import { Language, i18n } from '../i18n';
import { useAdminFeedback } from '../components/AdminFeedback';

export const MonetizationPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const t = i18n[lang];
  const { notify, askConfirm } = useAdminFeedback();
  const [section, setSection] = useState<'plans' | 'subscribers' | 'payments'>('plans');
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriptionRecord[]>([]);
  const [payments, setPayments] = useState<PaymentReviewItem[]>([]);
  const [error, setError] = useState('');

  // Plan editor
  const [planName, setPlanName] = useState('');
  const [planPrice, setPlanPrice] = useState('4.99');
  const [planCurrency, setPlanCurrency] = useState('USD');
  const [planDays, setPlanDays] = useState('30');
  const [planBenefits, setPlanBenefits] = useState('Verified badge\nHD reel uploads\nPriority support');
  const [savingPlan, setSavingPlan] = useState(false);

  // Manual grant form
  const [grantUid, setGrantUid] = useState('');
  const [grantPlanId, setGrantPlanId] = useState('');
  const [grantDays, setGrantDays] = useState('30');
  const [granting, setGranting] = useState(false);

  useEffect(() => {
    const u1 = subscribeSubscriptionPlans(setPlans, (e) => setError(formatAdminError(e)));
    const u2 = subscribeSubscriptions(setSubscribers, (e) => setError(formatAdminError(e)));
    const u3 = subscribePaymentReviews(setPayments, (e) => setError(formatAdminError(e)));
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  const stats = useMemo(() => {
    const activeSubs = subscribers.filter((s) => s.status === 'active' && s.expiresAt > Date.now()).length;
    const expiringSoon = subscribers.filter(
      (s) => s.status === 'active' && s.expiresAt > Date.now() && s.expiresAt - Date.now() < 7 * 86_400_000
    ).length;
    const pendingPayments = payments.filter((p) => p.status === 'pending').length;
    const verifiedRevenue = payments
      .filter((p) => p.status === 'approved')
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);
    return { activeSubs, expiringSoon, pendingPayments, verifiedRevenue };
  }, [subscribers, payments]);

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName.trim()) return;
    setSavingPlan(true);
    try {
      await upsertSubscriptionPlan(
        {
          id: '',
          name: planName.trim(),
          price: Number(planPrice || 0),
          currency: planCurrency.trim() || 'USD',
          durationDays: Number(planDays || 30),
          benefits: planBenefits.split('\n').map((l) => l.trim()).filter(Boolean),
          isActive: true,
        },
        `Created/updated plan ${planName.trim()}`
      );
      setPlanName('');
      notify('Subscription plan saved', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (plan: SubscriptionPlan) => {
    const res = await askConfirm({
      title: `Delete "${plan.name}"?`,
      description: 'Existing subscribers keep their status until expiration, but this plan is removed from Ennvo Store.',
      confirmLabel: 'Delete Plan',
      danger: true,
      requireReason: true,
      defaultReason: 'Plan retired by admin',
    });
    if (!res.confirmed) return;
    try {
      await deleteSubscriptionPlan(plan.id, res.reason);
      notify(`Deleted ${plan.name}`, 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handleGrantSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantUid.trim()) return;
    const selectedPlan = plans.find((p) => p.id === grantPlanId) || { id: 'pro', name: 'Ennvo Pro' };
    setGranting(true);
    try {
      await grantOrUpdateSubscription(
        {
          userId: grantUid.trim(),
          planId: selectedPlan.id,
          planName: selectedPlan.name,
          durationDays: Number(grantDays || 30),
          status: 'active',
        },
        `Admin granted ${selectedPlan.name} for ${grantDays} days`
      );
      setGrantUid('');
      notify('Subscription granted & synced to user profile', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setGranting(false);
    }
  };

  const handleRevoke = async (sub: SubscriptionRecord) => {
    const res = await askConfirm({
      title: `Revoke ${sub.planName}?`,
      description: `Immediately removes premium entitlement from ${sub.userName || sub.userId}.`,
      confirmLabel: 'Revoke',
      danger: true,
      requireReason: true,
      defaultReason: 'Subscription revoked by admin',
    });
    if (!res.confirmed) return;
    try {
      await grantOrUpdateSubscription(
        {
          userId: sub.userId,
          userEmail: sub.userEmail,
          userName: sub.userName,
          planId: sub.planId,
          planName: sub.planName,
          durationDays: 0,
          status: 'revoked',
        },
        res.reason
      );
      notify('Subscription revoked', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handlePaymentDecision = async (item: PaymentReviewItem, decision: 'approved' | 'rejected' | 'refunded') => {
    const res = await askConfirm({
      title: `${decision.toUpperCase()} payment ${item.referenceId || item.id}?`,
      description:
        decision === 'approved'
          ? `Marks ${item.amount} ${item.currency} verified and grants 30-day ${item.planName}.`
          : decision === 'refunded'
          ? 'Marks payment refunded and revokes associated premium entitlement.'
          : 'Rejects this payment verification request.',
      confirmLabel: decision === 'approved' ? 'Approve Verified' : decision === 'refunded' ? 'Refund & Revoke' : 'Reject',
      danger: decision !== 'approved',
      requireReason: true,
      defaultReason: `Admin ${decision} payment review`,
    });
    if (!res.confirmed) return;
    try {
      await resolvePaymentReview(item, decision, res.reason);
      notify(`Payment marked ${decision}`, 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold text-slate-900 dark:text-white tracking-tight">
          {t.monetization}
        </h1>
        <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
          Real Firestore-backed Ennvo Store plans, premium entitlements, and verified payment reviews.
        </p>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-white/[0.06]">
        {[
          { label: 'Active Plans', value: plans.filter((p) => p.isActive).length, sub: `${plans.length} total plans` },
          { label: 'Active Subscribers', value: stats.activeSubs, sub: `${stats.expiringSoon} expiring in 7d` },
          { label: 'Pending Reviews', value: stats.pendingPayments, sub: `${payments.length} total requests` },
          { label: 'Verified Revenue', value: `$${stats.verifiedRevenue.toFixed(2)}`, sub: 'approved payments only' },
        ].map((k) => (
          <div key={k.label} className="p-4">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className="text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">{k.value}</div>
            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Section Switcher */}
      <div className="inline-flex bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] p-1 rounded-lg text-xs font-medium">
        {([
          ['plans', 'Subscription Plans'],
          ['subscribers', 'Subscribers & Grants'],
          ['payments', `Payment Reviews (${stats.pendingPayments})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
              section === key
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === 'plans' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSavePlan}
            className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-sky-600" />
              <span>Create / Update Plan</span>
            </h2>
            <div>
              <label className="text-slate-500 block mb-1">Plan Name</label>
              <input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Ennvo Pro Monthly"
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-slate-500 block mb-1">Price</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={planPrice}
                  onChange={(e) => setPlanPrice(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white tabular-nums"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Currency</label>
                <input
                  type="text"
                  value={planCurrency}
                  onChange={(e) => setPlanCurrency(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white uppercase"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Days</label>
                <input
                  type="number"
                  min="1"
                  value={planDays}
                  onChange={(e) => setPlanDays(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Benefits (one per line)</label>
              <textarea
                rows={4}
                value={planBenefits}
                onChange={(e) => setPlanBenefits(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingPlan}
              className="w-full h-9 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold rounded-lg cursor-pointer"
            >
              {savingPlan ? 'Saving...' : 'Save Plan'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-500" />
              <span>Store Plans ({plans.length})</span>
            </div>
            {plans.length === 0 ? (
              <div className="py-12 px-5 text-center text-xs text-slate-400">
                No subscription plans configured yet. Create your first plan on the left.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {plans.map((p) => (
                  <div key={p.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="font-semibold text-sm text-slate-900 dark:text-white">
                        {p.name}{' '}
                        <span className="text-sky-600 dark:text-sky-400 tabular-nums font-medium ml-1">
                          {p.currency} {Number(p.price).toFixed(2)} / {p.durationDays}d
                        </span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {(p.benefits || []).join(' · ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePlan(p)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer self-start sm:self-center"
                      title="Delete plan"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'subscribers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleGrantSubscription}
            className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Grant Premium Manually</h2>
            <div>
              <label className="text-slate-500 block mb-1">User UID</label>
              <input
                type="text"
                required
                value={grantUid}
                onChange={(e) => setGrantUid(e.target.value)}
                placeholder="Firebase user UID"
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Plan</label>
              <select
                value={grantPlanId}
                onChange={(e) => setGrantPlanId(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="pro">Ennvo Pro</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.currency} {p.price})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Duration (Days)</label>
              <input
                type="number"
                min="1"
                value={grantDays}
                onChange={(e) => setGrantDays(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={granting}
              className="w-full h-9 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold rounded-lg cursor-pointer"
            >
              {granting ? 'Syncing...' : 'Grant & Sync Entitlement'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 dark:border-white/[0.06] text-slate-400 font-medium text-[11px]">
                  <tr>
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-3">Plan</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Expires</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {subscribers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No subscription records yet.
                      </td>
                    </tr>
                  ) : (
                    subscribers.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-white">{s.userName || 'Account'}</div>
                          <div className="font-mono text-[11px] text-slate-400">{s.userId.slice(0, 14)}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-200">{s.planName}</td>
                        <td className="py-3 px-3 capitalize font-medium text-slate-700 dark:text-slate-300">{s.status}</td>
                        <td className="py-3 px-3 text-slate-400 tabular-nums whitespace-nowrap">
                          {s.expiresAt ? new Date(s.expiresAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {s.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => handleRevoke(s)}
                              className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {section === 'payments' && (
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-slate-400" />
            <span>Payment Verification Queue</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 dark:border-white/[0.06] text-slate-400 font-medium text-[11px]">
                <tr>
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-3">User</th>
                  <th className="py-2.5 px-3">Plan</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No payment review requests recorded in Firestore.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {p.referenceId || p.id.slice(0, 12)}
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-200">{p.userName || p.userId.slice(0, 12)}</td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{p.planName}</td>
                      <td className="py-3 px-3 font-semibold text-slate-900 dark:text-white tabular-nums">
                        {p.currency} {Number(p.amount).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 capitalize text-slate-600 dark:text-slate-300">{p.status}</td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {p.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePaymentDecision(p, 'approved')}
                              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePaymentDecision(p, 'rejected')}
                              className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium hover:underline cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}
                        {p.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => handlePaymentDecision(p, 'refunded')}
                            className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Refund
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
