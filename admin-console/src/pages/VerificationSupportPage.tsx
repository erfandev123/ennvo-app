import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  MessageSquare,
  Check,
  X,
  Headphones,
  HelpCircle,
  Search,
  Plus,
  PhoneCall,
  Mail,
  Trash2,
} from 'lucide-react';
import { Language } from '../i18n';
import {
  verifyUserAction,
  logAdminAction,
  fetchVerificationQueue,
  fetchHelpFaqs,
  saveHelpFaqs,
} from '../services/adminService';
import {
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../../src/firebase';
import { VerifiedBadge } from '../../../src/components/VerifiedBadge';
import { useAdminFeedback } from '../components/AdminFeedback';

interface SupportTicket {
  id: string;
  userId?: string;
  user: string;
  email: string;
  phone?: string;
  category: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'escalated';
  priority: 'urgent' | 'high' | 'normal' | 'low';
  deviceInfo?: string;
  adminReply?: string;
  date: string;
}

interface VerificationApplicant {
  id: string;
  uid: string;
  name: string;
  username: string;
  avatar?: string;
  idDocType: string;
  category: string;
  followersCount?: number;
  status: 'pending' | 'approved' | 'rejected';
  date: string;
}

interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: string;
}

const DEFAULT_FAQS: FAQItem[] = [
  {
    id: 'faq_1',
    category: 'Verification',
    question: 'How do users qualify for the Official Blue Verified Badge?',
    answer:
      'Users must have a complete profile, authentic government-issued identity, and active community engagement without policy violations.',
  },
  {
    id: 'faq_2',
    category: 'Reels & Media',
    question: 'How does feed deduplication and ranking work?',
    answer:
      'Our engine uses seen-state tracking and engagement weights. Admins can promote any post or reel to #1 across all user feeds.',
  },
  {
    id: 'faq_3',
    category: 'Security',
    question: 'How is the Admin Console protected?',
    answer:
      'Console actions require verified server-side session tokens, rate-limited authentication, idle session locks, and immutable audit logs.',
  },
];

export const VerificationSupportPage: React.FC<{ lang: Language }> = () => {
  const { notify, askConfirm } = useAdminFeedback();
  const [activeTab, setActiveTab] = useState<'tickets' | 'verification' | 'faqs' | 'hotline'>('tickets');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [applicants, setApplicants] = useState<VerificationApplicant[]>([]);
  const [faqs, setFaqs] = useState<FAQItem[]>(DEFAULT_FAQS);

  const [ticketSearch, setTicketSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);

  const [showAddFaqModal, setShowAddFaqModal] = useState(false);
  const [newFaqQuestion, setNewFaqQuestion] = useState('');
  const [newFaqAnswer, setNewFaqAnswer] = useState('');
  const [newFaqCategory, setNewFaqCategory] = useState('General');

  useEffect(() => {
    const q = query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const remoteTickets = snap.docs.map((d) => {
          const data = d.data();
          const dt = data.createdAt?.toDate ? data.createdAt.toDate() : data.createdAt ? new Date(data.createdAt) : null;
          return {
            id: d.id,
            ...data,
            user: data.user || data.name || 'Ennvo User',
            email: data.email || 'no-email',
            category: data.category || 'General',
            priority: data.priority || 'normal',
            status: data.status || 'open',
            date: dt ? dt.toLocaleDateString() : 'Recent',
          } as SupportTicket;
        });
        setTickets(remoteTickets);
      },
      () => {}
    );

    fetchVerificationQueue().then((pendingUsers) => {
      const mapped: VerificationApplicant[] = pendingUsers.map((u: any) => ({
        id: u.uid,
        uid: u.uid,
        name: u.name || 'User',
        username: u.username || 'user',
        avatar: u.avatar,
        idDocType: u.verificationDocType || 'Profile Review',
        category: u.verificationCategory || 'Creator',
        followersCount: Number(u.followersCount || 0),
        status: 'pending',
        date: 'Pending',
      }));
      setApplicants(mapped);
    });

    fetchHelpFaqs().then((remoteFaqs) => {
      if (Array.isArray(remoteFaqs) && remoteFaqs.length > 0) {
        setFaqs(remoteFaqs);
      }
    });

    return () => unsub();
  }, []);

  const filteredTickets = tickets.filter((ticket) => {
    const matchSearch = (
      ticket.subject +
      ' ' +
      ticket.user +
      ' ' +
      ticket.message +
      ' ' +
      ticket.category
    )
      .toLowerCase()
      .includes(ticketSearch.toLowerCase());
    const matchStatus = statusFilter === 'all' || ticket.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const handleApproveVerification = async (applicant: VerificationApplicant) => {
    try {
      await verifyUserAction(
        applicant.uid,
        true,
        `Approved verification request for @${applicant.username}`
      );
      setApplicants((prev) =>
        prev.map((a) => (a.id === applicant.id ? { ...a, status: 'approved' } : a))
      );
      notify(`Verified badge granted to @${applicant.username}`, 'success');
    } catch (e: any) {
      notify(e?.message || 'Error approving verification', 'error');
    }
  };

  const handleRejectVerification = async (applicant: VerificationApplicant) => {
    const res = await askConfirm({
      title: `Reject Verification for @${applicant.username}?`,
      description: 'Document rejection reason will be recorded in the admin audit log.',
      confirmLabel: 'Reject Request',
      danger: true,
      requireReason: true,
      defaultReason: 'Submitted documentation did not meet eligibility criteria',
    });
    if (!res.confirmed) return;

    try {
      await verifyUserAction(applicant.uid, false, res.reason);
      setApplicants((prev) =>
        prev.map((a) => (a.id === applicant.id ? { ...a, status: 'rejected' } : a))
      );
      notify(`Verification rejected for @${applicant.username}`, 'info');
    } catch (e: any) {
      notify(e?.message || 'Rejection failed', 'error');
    }
  };

  const handleSendTicketReply = async (newStatus: SupportTicket['status'] = 'resolved') => {
    if (!selectedTicket) return;
    setIsSubmittingReply(true);
    try {
      await updateDoc(doc(db, 'supportTickets', selectedTicket.id), {
        adminReply: replyText,
        status: newStatus,
        repliedAt: serverTimestamp(),
      });

      await logAdminAction({
        action: 'support_ticket_resolved',
        targetType: 'ticket',
        targetId: selectedTicket.id,
        afterValue: { status: newStatus, reply: replyText },
        reason: `Support agent responded and marked as ${newStatus}`,
      });

      notify(`Ticket ${selectedTicket.id} updated to ${newStatus}`, 'success');
      setSelectedTicket(null);
      setReplyText('');
    } catch (e: any) {
      notify(e?.message || 'Error submitting reply', 'error');
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const handleAddFaq = async () => {
    if (!newFaqQuestion.trim() || !newFaqAnswer.trim()) return;
    const newItem: FAQItem = {
      id: `faq_${Date.now()}`,
      category: newFaqCategory,
      question: newFaqQuestion.trim(),
      answer: newFaqAnswer.trim(),
    };
    const nextFaqs = [newItem, ...faqs];
    try {
      await saveHelpFaqs(nextFaqs, `Added Help Center FAQ: ${newItem.question}`);
      setFaqs(nextFaqs);
      setNewFaqQuestion('');
      setNewFaqAnswer('');
      setShowAddFaqModal(false);
      notify('Help Center article saved to Firestore', 'success');
    } catch (e: any) {
      notify(e?.message || 'Failed to save FAQ', 'error');
    }
  };

  const handleDeleteFaq = async (id: string) => {
    const nextFaqs = faqs.filter((f) => f.id !== id);
    try {
      await saveHelpFaqs(nextFaqs, `Removed Help Center FAQ (${id})`);
      setFaqs(nextFaqs);
      notify('FAQ article removed', 'success');
    } catch (e: any) {
      notify(e?.message || 'Delete failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Customer Care &amp; Verification
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Resolve support tickets, review blue badge applications, and manage Help Center articles.
            </p>
          </div>
        </div>

        <div className="flex bg-slate-100 dark:bg-white/5 p-1 rounded-xl text-xs font-bold overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('tickets')}
            className={`px-3 py-2 rounded-lg cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'tickets' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Tickets ({tickets.filter((t) => t.status === 'open').length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('verification')}
            className={`px-3 py-2 rounded-lg cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'verification' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verification ({applicants.filter((a) => a.status === 'pending').length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('faqs')}
            className={`px-3 py-2 rounded-lg cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'faqs' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>FAQs ({faqs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('hotline')}
            className={`px-3 py-2 rounded-lg cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'hotline' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Channels</span>
          </button>
        </div>
      </div>

      {activeTab === 'tickets' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ticketSearch}
                onChange={(e) => setTicketSearch(e.target.value)}
                placeholder="Search subject, user, email..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-xl text-xs font-semibold">
              {(['all', 'open', 'in_progress', 'resolved'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2.5 py-1 rounded-lg capitalize cursor-pointer ${
                    statusFilter === s ? 'bg-sky-600 text-white' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {s.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {filteredTickets.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No live support tickets in Firestore queue
                      </td>
                    </tr>
                  ) : (
                    filteredTickets.map((ticket) => (
                      <tr key={ticket.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white max-w-xs truncate">
                          {ticket.subject}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">{ticket.user}</div>
                          <div className="text-[11px] text-slate-400">{ticket.email}</div>
                        </td>
                        <td className="py-3 px-4 text-sky-600 dark:text-sky-400 font-semibold">{ticket.category}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                            {ticket.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400">{ticket.date}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTicket(ticket);
                              setReplyText(ticket.adminReply || '');
                            }}
                            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                          >
                            Reply
                          </button>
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

      {activeTab === 'verification' && (
        <div className="bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-white/10">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Verified Badge Queue (Firestore)</span>
              <VerifiedBadge className="w-4 h-4" />
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 uppercase font-bold text-[10px]">
                <tr>
                  <th className="py-3 px-4">Applicant</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Followers</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {applicants.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No pending verification applications right now. You can also verify any user from the Users page.
                    </td>
                  </tr>
                ) : (
                  applicants.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>{a.name}</span>
                          {a.status === 'approved' && <VerifiedBadge className="w-4 h-4" />}
                        </div>
                        <div className="text-[11px] text-slate-400">@{a.username}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-sky-600 dark:text-sky-400">{a.category}</td>
                      <td className="py-3 px-4 font-semibold">{a.followersCount?.toLocaleString() || 0}</td>
                      <td className="py-3 px-4 uppercase font-bold text-[10px]">{a.status}</td>
                      <td className="py-3 px-4 text-right">
                        {a.status === 'pending' && (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleApproveVerification(a)}
                              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Grant</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectVerification(a)}
                              className="px-2.5 py-1.5 bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 rounded-xl text-xs cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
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

      {activeTab === 'faqs' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10">
            <span className="text-xs font-bold text-slate-500">
              Help Center Knowledge Base (Persisted in Firestore)
            </span>
            <button
              type="button"
              onClick={() => setShowAddFaqModal(true)}
              className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Article</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {faqs.map((faq) => (
              <div
                key={faq.id}
                className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400">
                    {faq.category}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteFaq(faq.id)}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white leading-snug">{faq.question}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'hotline' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            { icon: PhoneCall, title: 'Customer Care Line', desc: 'Priority telephone escalation channel.', value: '+880 1700-000000', tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40' },
            { icon: Mail, title: 'Help Desk Email', desc: 'Automated routing for security, billing & bugs.', value: 'ennvoapp@gmail.com', tone: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40' },
            { icon: ShieldCheck, title: 'Trust & Safety', desc: 'Urgent moderation & takedown inbox.', value: 'safety@ennvo.com', tone: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40' },
          ].map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="bg-white dark:bg-[#11151d] p-6 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${c.tone}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">{c.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{c.desc}</p>
                <div className="p-3 bg-slate-50 dark:bg-black/30 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white">
                  {c.value}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedTicket && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl space-y-4 border border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold text-sky-600 uppercase">
                  {selectedTicket.id} • {selectedTicket.category}
                </span>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">{selectedTicket.subject}</h3>
              </div>
              <button type="button" onClick={() => setSelectedTicket(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3.5 bg-slate-50 dark:bg-black/30 rounded-xl text-xs text-slate-700 dark:text-slate-300">
              {selectedTicket.message}
            </div>
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write official reply..."
              className="w-full p-3 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-28 resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isSubmittingReply || !replyText.trim()}
                onClick={() => handleSendTicketReply('resolved')}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer"
              >
                Mark Resolved
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddFaqModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl space-y-4 border border-slate-200 dark:border-white/10">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Add Help Center Article</h3>
            <div className="space-y-3 text-xs">
              <input
                type="text"
                value={newFaqCategory}
                onChange={(e) => setNewFaqCategory(e.target.value)}
                placeholder="Category"
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={newFaqQuestion}
                onChange={(e) => setNewFaqQuestion(e.target.value)}
                placeholder="Question"
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
              <textarea
                value={newFaqAnswer}
                onChange={(e) => setNewFaqAnswer(e.target.value)}
                placeholder="Answer..."
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-24 resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddFaqModal(false)} className="px-4 py-2 text-xs text-slate-500 cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddFaq}
                disabled={!newFaqQuestion.trim() || !newFaqAnswer.trim()}
                className="px-4 py-2 bg-sky-600 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer"
              >
                Save Article
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
