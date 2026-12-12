import React, { useState, useEffect } from 'react';
import {
  ArrowLeft, BadgeCheck, Clock, Upload,
  AlertTriangle, Loader2, Link as LinkIcon, Check
} from 'lucide-react';
import { doc, updateDoc, setDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAppStore } from '../../store';
import { useShallow } from 'zustand/react/shallow';

interface VerificationScreenProps {
  onBack: () => void;
}

const isDemoUid = (uid?: string | null) =>
  typeof uid === 'string' && (uid.startsWith('demo-') || uid.startsWith('demo_'));

export const VerificationScreen: React.FC<VerificationScreenProps> = ({ onBack }) => {
  const { currentUser, setCurrentUser } = useAppStore(
    useShallow((s: any) => ({ currentUser: s.currentUser, setCurrentUser: s.setCurrentUser }))
  );

  const [fullName, setFullName] = useState(currentUser?.name || '');
  const [knownAs, setKnownAs] = useState(currentUser?.username ? currentUser.username.replace('@', '') : '');
  const [category, setCategory] = useState('Creator / Influencer');
  const [documentType, setDocumentType] = useState('National ID (NID)');
  const [documentNumber, setDocumentNumber] = useState('');
  const [websiteLink, setWebsiteLink] = useState('');
  const [additionalNote, setAdditionalNote] = useState('');
  const [documentFileName, setDocumentFileName] = useState<string | null>(null);
  const [documentPreview, setDocumentPreview] = useState<string | null>(null);
  const [agreeTerms, setAgreeTerms] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [existingRequest, setExistingRequest] = useState<any>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) {
      setLoadingInitial(false);
      return;
    }

    if (isDemoUid(currentUser.uid)) {
      if (currentUser.verificationStatus === 'pending') {
        setExistingRequest({
          status: 'pending',
          fullName: currentUser.name,
          category: 'Creator / Influencer',
          submittedAt: currentUser.verificationRequestedAt,
        });
      }
      setLoadingInitial(false);
      return;
    }

    const checkExisting = async () => {
      try {
        const reqDoc = await getDoc(doc(db, 'verification_requests', currentUser.uid));
        if (reqDoc.exists()) {
          setExistingRequest(reqDoc.data());
        } else if (currentUser.verificationStatus === 'pending') {
          setExistingRequest({
            status: 'pending',
            fullName: currentUser.name,
            category: 'Creator / Influencer',
            submittedAt: currentUser.verificationRequestedAt,
          });
        }
      } catch (e) {
        console.warn('Could not check existing verification request:', e);
      } finally {
        setLoadingInitial(false);
      }
    };

    checkExisting();
  }, [currentUser]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setDocumentFileName(file.name);
      const reader = new FileReader();
      reader.onload = (event) => {
        setDocumentPreview(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setFormError(null);
    if (!agreeTerms) {
      setFormError('Please confirm the declaration checkbox to proceed.');
      return;
    }

    setIsSubmitting(true);
    try {
      const requestData = {
        uid: currentUser.uid,
        userEmail: currentUser.email || '',
        username: currentUser.username || '',
        fullName: fullName.trim(),
        knownAs: knownAs.trim(),
        category,
        documentType,
        documentNumber: documentNumber.trim(),
        websiteLink: websiteLink.trim(),
        additionalNote: additionalNote.trim(),
        documentImage: documentPreview || null,
        status: 'pending',
        submittedAt: isDemoUid(currentUser.uid) ? Date.now() : serverTimestamp(),
      };

      if (!isDemoUid(currentUser.uid)) {
        await setDoc(doc(db, 'verification_requests', currentUser.uid), requestData);
        await updateDoc(doc(db, 'users', currentUser.uid), {
          verificationStatus: 'pending',
          verificationRequestedAt: Date.now(),
        });
      }

      setCurrentUser({
        ...currentUser,
        verificationStatus: 'pending',
        verificationRequestedAt: Date.now(),
      });

      setExistingRequest(requestData);
    } catch (err: any) {
      console.error('Failed submitting verification request:', err);
      setFormError(err.message || 'Failed to submit verification request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full flex flex-col pb-12">
      {/* Mobile Header */}
      <div className="md:hidden sticky top-0 z-20 bg-white/95 dark:bg-[#0b0d11]/95 backdrop-blur-md border-b border-slate-200/70 dark:border-white/[0.08] flex items-center px-4 pt-6 pb-3">
        <button
          onClick={onBack}
          type="button"
          className="p-1.5 -ml-1.5 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-full transition-colors cursor-pointer"
          title="Back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[16px] font-medium text-slate-900 dark:text-white ml-2">
          Request verification
        </h1>
      </div>

      {/* Desktop Header */}
      <div className="hidden md:flex items-center justify-between pb-5 border-b border-slate-200/70 dark:border-white/[0.08]">
        <div>
          <h2 className="text-[20px] font-medium text-slate-900 dark:text-white tracking-tight">Request verification</h2>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Apply for the official Ennvo blue verification badge
          </p>
        </div>
        <button
          onClick={onBack}
          type="button"
          className="text-[13px] font-medium text-[#0a84ff] hover:underline cursor-pointer"
        >
          Back to Account
        </button>
      </div>

      <div className="py-5 space-y-5 px-4 md:px-0">
        {loadingInitial ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2.5">
            <Loader2 className="w-6 h-6 animate-spin text-[#0a84ff]" />
            <span className="text-[13px] text-slate-400">Checking verification status...</span>
          </div>
        ) : currentUser?.isVerified ? (
          <div className="py-6 space-y-5 border-b border-slate-200/70 dark:border-white/[0.08]">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-sky-50 dark:bg-sky-500/15 text-[#0a84ff] flex items-center justify-center shrink-0">
                <BadgeCheck className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-[16px] font-medium text-slate-900 dark:text-white">Your account is verified</h3>
                <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Your profile displays the official blue badge across Ennvo.
                </p>
              </div>
            </div>
            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-slate-200/70 dark:border-white/[0.08] text-[13px]">
              <div className="py-3 flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Account Name</span>
                <span className="text-slate-900 dark:text-white font-medium">{currentUser.name}</span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Username</span>
                <span className="text-slate-900 dark:text-white font-medium">@{currentUser.username}</span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <span className="text-[#0a84ff] font-medium flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>Verified Official Account</span>
                </span>
              </div>
            </div>
          </div>
        ) : existingRequest?.status === 'pending' || currentUser?.verificationStatus === 'pending' ? (
          <div className="py-6 space-y-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-[16px] font-medium text-slate-900 dark:text-white">Verification submitted</h3>
                <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Application under review — you will be notified once reviewed.
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08] text-[13px]">
              <div className="py-3 flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Applicant Name</span>
                <span className="text-slate-900 dark:text-white font-medium">{existingRequest?.fullName || currentUser.name}</span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Category</span>
                <span className="text-slate-900 dark:text-white font-medium">{existingRequest?.category || 'Creator / Influencer'}</span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Review Status</span>
                <span className="text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Pending Admin Decision</span>
                </span>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="pb-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center gap-3">
              <BadgeCheck className="w-6 h-6 text-[#0a84ff] shrink-0" />
              <div>
                <h3 className="text-[14px] font-medium text-slate-900 dark:text-white">Apply for the Blue Verification Badge</h3>
                <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Confirms this account is the authentic presence of a creator or public figure.
                </p>
              </div>
            </div>

            {formError && (
              <div className="py-2.5 px-3 border-l-2 border-rose-500 bg-rose-50/70 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[13px] font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
              <div className="py-3.5">
                <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Full Legal Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="As shown on official ID"
                  className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent"
                />
              </div>

              <div className="py-3.5">
                <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Known As / Stage Name</label>
                <input
                  type="text"
                  required
                  value={knownAs}
                  onChange={(e) => setKnownAs(e.target.value)}
                  placeholder="e.g. Erfan or Tech Channel"
                  className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent"
                />
              </div>

              <div className="py-3.5">
                <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent cursor-pointer"
                >
                  <option value="Creator / Influencer" className="dark:bg-[#14171f]">Creator / Influencer</option>
                  <option value="News & Media" className="dark:bg-[#14171f]">News & Media</option>
                  <option value="Business & Brand" className="dark:bg-[#14171f]">Business & Brand</option>
                  <option value="Music & Entertainment" className="dark:bg-[#14171f]">Music & Entertainment</option>
                  <option value="Sports & Athlete" className="dark:bg-[#14171f]">Sports & Athlete</option>
                  <option value="Public Figure / Government" className="dark:bg-[#14171f]">Public Figure / Government</option>
                </select>
              </div>

              <div className="py-3.5">
                <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Government Document Type</label>
                <select
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value)}
                  className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent cursor-pointer"
                >
                  <option value="National ID (NID)" className="dark:bg-[#14171f]">National ID (NID)</option>
                  <option value="Passport" className="dark:bg-[#14171f]">Passport</option>
                  <option value="Driver's License" className="dark:bg-[#14171f]">Driver's License</option>
                  <option value="Official Business Tax Document" className="dark:bg-[#14171f]">Official Business Tax Document</option>
                </select>
              </div>

              <div className="py-3.5">
                <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Document ID Number</label>
                <input
                  type="text"
                  required
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="Enter document identification number"
                  className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent tabular-nums"
                />
              </div>

              <div className="py-3.5">
                <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-2">Upload Photo of ID Document</label>
                <label className="border border-dashed border-slate-300 dark:border-white/20 hover:border-[#0a84ff] rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer transition-colors">
                  <Upload className="w-5 h-5 text-slate-400 mb-1" />
                  <span className="text-[13px] font-medium text-slate-700 dark:text-slate-200">
                    {documentFileName || 'Choose photo or file'}
                  </span>
                  <span className="text-[11px] text-slate-400 mt-0.5">JPG, PNG or PDF (Max 5MB)</span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                {documentPreview && (
                  <div className="mt-2.5 relative w-24 h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-white/15">
                    <img src={documentPreview} alt="ID Preview" className="w-full h-full object-cover" />
                  </div>
                )}
              </div>

              <div className="py-3.5">
                <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Official Website / Social Link</label>
                <div className="flex items-center gap-2">
                  <LinkIcon className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="url"
                    value={websiteLink}
                    onChange={(e) => setWebsiteLink(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent"
                  />
                </div>
              </div>

              <div className="py-3.5">
                <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Additional Pitch / Articles</label>
                <textarea
                  rows={2}
                  value={additionalNote}
                  onChange={(e) => setAdditionalNote(e.target.value)}
                  placeholder="Provide any news articles or background info..."
                  className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent resize-none leading-relaxed"
                />
              </div>

              <div className="py-4 space-y-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-[#0a84ff]"
                  />
                  <span className="text-[12.5px] text-slate-600 dark:text-slate-300 leading-snug">
                    I certify that the information provided is accurate and authentic. Submitting false credentials may result in suspension.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={isSubmitting || !agreeTerms}
                  className="w-full sm:w-auto px-6 py-2.5 bg-[#0a84ff] hover:bg-[#0077e6] text-white font-medium text-[14px] rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Submitting request...</span>
                    </>
                  ) : (
                    <span>Submit Verification Request</span>
                  )}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
