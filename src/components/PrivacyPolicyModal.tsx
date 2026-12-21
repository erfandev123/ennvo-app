import React from 'react';
import {
  X,
  Shield,
  Eye,
  FileText,
  CheckCircle2,
  UserCheck,
  PhoneCall,
  Server,
  KeyRound,
  HardDrive,
  Smartphone,
  Download,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[500] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 sm:p-6 overflow-y-auto"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="bg-white rounded-3xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-sky-100"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 bg-gradient-to-r from-sky-50 via-blue-50/50 to-white sticky top-0 z-10">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-[#0a84ff] text-white rounded-2xl shadow-md shadow-sky-500/20">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900 tracking-tight">
                  Privacy Policy &amp; Data Protection
                </h2>
                <p className="text-xs font-semibold text-[#0a84ff]">
                  Last Updated: December 19, 2026 • Web &amp; Android Security Standard
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full transition-all cursor-pointer"
              aria-label="Close privacy policy"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6 text-gray-700 text-sm leading-relaxed">
            {/* Owner & Legal Identity */}
            <div className="p-4 bg-sky-50/80 border border-sky-200 rounded-2xl flex flex-col space-y-2">
              <div className="flex items-center space-x-2 text-sky-950 font-bold text-base">
                <UserCheck className="w-5 h-5 text-[#0a84ff] shrink-0" />
                <span>Platform Ownership &amp; Developer Identity</span>
              </div>
              <p className="text-xs text-slate-700 font-medium leading-normal">
                <strong>Ennvo</strong> is created, owned, and operated by{' '}
                <strong>Erfan Sarker</strong> (Father: <strong>Rasto Sarker</strong>) and
                co-developed with <strong>Rita Akter</strong> in Bijoynagar, Brahmanbaria,
                Bangladesh. This policy governs both the <strong>Ennvo Web Platform</strong> and{' '}
                <strong>Ennvo Android APK</strong> connected to our unified real-time backend.
              </p>
            </div>

            {/* 1. Data Collection & Usage */}
            <div className="space-y-2">
              <h3 className="font-bold text-gray-900 text-base flex items-center space-x-2">
                <FileText className="w-4 h-4 text-[#0a84ff] shrink-0" />
                <span>1. Minimal Collection &amp; Zero-Sale Guarantee</span>
              </h3>
              <p className="text-gray-600 text-xs sm:text-sm">
                Ennvo collects only the account details you provide (name, username, email, phone
                number if linked, profile avatar/bio) plus content you explicitly create (posts,
                reels, stories, comments, messages, and support tickets). We enforce a{' '}
                <strong>Strict Zero Third-Party Data Selling &amp; Ad-Tracking Policy</strong>: your
                messages, media, and identity are never sold or rented to data brokers or third-party
                advertising networks.
              </p>
            </div>

            {/* 2. Audio & Video Call Encryption */}
            <div className="space-y-2">
              <h3 className="font-bold text-gray-900 text-base flex items-center space-x-2">
                <PhoneCall className="w-4 h-4 text-[#0a84ff] shrink-0" />
                <span>2. WebRTC Calls — Zero Recording &amp; E2E Transport</span>
              </h3>
              <p className="text-gray-600 text-xs sm:text-sm">
                Audio and video calls on Ennvo run over encrypted peer-to-peer{' '}
                <strong>WebRTC (DTLS-SRTP)</strong> across Web and Android. Camera and microphone
                permissions are accessed strictly while a call or voice/video capture is active.{' '}
                <strong>Ennvo never records, inspects, or archives live audio or video streams.</strong>
              </p>
            </div>

            {/* 3. Cloudflare R2 Media Lifecycle */}
            <div className="space-y-2">
              <h3 className="font-bold text-gray-900 text-base flex items-center space-x-2">
                <HardDrive className="w-4 h-4 text-[#0a84ff] shrink-0" />
                <span>3. Cloudflare R2 Media Storage &amp; Immediate Deletion</span>
              </h3>
              <p className="text-gray-600 text-xs sm:text-sm">
                Uploaded photos, reels, stories, voice notes, and stickers are delivered over global{' '}
                <strong>Cloudflare R2</strong> edge storage using signed upload URLs so your private
                credentials never leave the server. When you delete a story, post, reel, or message,
                Ennvo dispatches both immediate Firestore record deletion and R2 object purge
                simultaneously.
              </p>
            </div>

            {/* 4. Cross-Device Sync & Notifications */}
            <div className="space-y-2">
              <h3 className="font-bold text-gray-900 text-base flex items-center space-x-2">
                <Smartphone className="w-4 h-4 text-[#0a84ff] shrink-0" />
                <span>4. Unified Web + Android Sync &amp; Push Notifications</span>
              </h3>
              <p className="text-gray-600 text-xs sm:text-sm">
                Signing into Ennvo Web or Ennvo Android APK connects seamlessly to the same
                account, chat threads, reels, stories, and call notifications. Device tokens (FCM)
                are used solely to deliver real-time messages, activity alerts, and incoming call
                rings, and can be revoked anytime in Settings.
              </p>
            </div>

            {/* 5. Firebase Security Rules & Authentication */}
            <div className="space-y-2">
              <h3 className="font-bold text-gray-900 text-base flex items-center space-x-2">
                <Server className="w-4 h-4 text-[#0a84ff] shrink-0" />
                <span>5. Firestore Rules &amp; Role-Based Access Control</span>
              </h3>
              <p className="text-gray-600 text-xs sm:text-sm">
                Server-enforced <strong>Firebase Security Rules</strong> validate user ownership on
                every read and write. Private chats, drafts, notifications, and call signaling
                documents are restricted exclusively to conversation/call participants.
              </p>
            </div>

            {/* 6. Password & OTP Security */}
            <div className="space-y-2">
              <h3 className="font-bold text-gray-900 text-base flex items-center space-x-2">
                <KeyRound className="w-4 h-4 text-[#0a84ff] shrink-0" />
                <span>6. Password Hashing, Recovery &amp; Account Integrity</span>
              </h3>
              <p className="text-gray-600 text-xs sm:text-sm">
                Passwords are salted cryptographic hashes managed by Firebase Authentication.
                Administrators and staff can never read plain-text passwords. All administrative
                actions are recorded in immutable audit logs.
              </p>
            </div>

            {/* 7. User Rights, Portability & Erasure */}
            <div className="space-y-2">
              <h3 className="font-bold text-gray-900 text-base flex items-center space-x-2">
                <Download className="w-4 h-4 text-[#0a84ff] shrink-0" />
                <span>7. Right to Erasure, Portability &amp; Contact</span>
              </h3>
              <p className="text-gray-600 text-xs sm:text-sm">
                Under GDPR, CCPA, and international privacy laws, you may inspect, correct, export,
                or permanently delete your account and associated media anytime via Settings →
                Danger Zone, or by emailing{' '}
                <a href="mailto:ennvoapp@gmail.com" className="text-[#0a84ff] underline font-semibold">
                  ennvoapp@gmail.com
                </a>
                .
              </p>
            </div>

            {/* Verification Checklist */}
            <div className="pt-4 border-t border-gray-100 space-y-2">
              <div className="flex items-center space-x-2 text-xs font-semibold text-emerald-800 bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Verified WebRTC Zero-Recording • Signed R2 Edge Storage • Unified Web &amp; APK
                  Privacy Compliance
                </span>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-gray-100 bg-gray-50/80 flex items-center justify-between">
            <span className="text-[11px] font-medium text-gray-500">
              © 2026 Ennvo • Founded by Erfan Sarker
            </span>
            <div className="flex items-center space-x-2">
              <a
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 text-xs font-semibold text-[#0a84ff] hover:bg-sky-50 rounded-xl transition-colors flex items-center space-x-1"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Full Document</span>
              </a>
              <button
                onClick={onClose}
                className="px-5 py-2 bg-[#0a84ff] hover:bg-[#0077e6] text-white font-medium text-xs rounded-xl shadow-md transition-all cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
