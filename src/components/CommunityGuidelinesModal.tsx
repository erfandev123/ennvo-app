import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ShieldCheck,
  X,
  AlertTriangle,
  Bot,
  HeartHandshake,
  Lock,
  Copyright,
  Scale,
  BadgeAlert,
  Globe,
} from 'lucide-react';

interface CommunityGuidelinesModalProps {
  open: boolean;
  onClose: () => void;
}

const SECTIONS_EN = [
  {
    icon: ShieldCheck,
    title: '1. Safety & Violence Prevention',
    summary: 'Zero tolerance for credible threats, self-harm encouragement, dangerous challenges, or graphic violence.',
    bullets: [
      'Do not share content promoting violence, weapons trafficking, or illegal acts.',
      'Self-harm encouragement or instructions are immediately removed and escalated.',
      'Report unsafe emergencies directly to local authorities in addition to Ennvo.',
    ],
  },
  {
    icon: Bot,
    title: '2. Anti-Spam, Bots & Fake Engagement',
    summary: 'Ennvo actively blocks automated scripts, fake accounts, vote manipulation, and exploit attempts.',
    bullets: [
      'Do not use bots, scrapers, or modified apps to inflate likes, views, follows, or comments.',
      'Impersonating another person, creator, brand, or Ennvo staff results in immediate suspension.',
      'Probing vulnerabilities, crashing servers, or abusing API rate limits is strictly prohibited.',
    ],
  },
  {
    icon: HeartHandshake,
    title: '3. Respect, Bullying & Hate Speech',
    summary: 'Everyone deserves a safe community regardless of background, language, religion, or identity.',
    bullets: [
      'Targeted harassment, doxxing, blackmail, and repeated unwanted contact are banned.',
      'Hate speech, dehumanizing language, and incitement to discrimination are removed.',
      'Respectful disagreement is welcome — personal attacks are not.',
    ],
  },
  {
    icon: Lock,
    title: '4. Privacy & Consent',
    summary: 'Protect your own and others’ personal information at all times.',
    bullets: [
      'Never post private phone numbers, addresses, IDs, or private chats without consent.',
      'Non-consensual intimate media leads to immediate permanent account removal.',
      'Listen Together sessions in chat always require explicit permission from your friend.',
    ],
  },
  {
    icon: Copyright,
    title: '5. Originality & Intellectual Property',
    summary: 'Only upload photos, videos, and songs you own or have permission to share.',
    bullets: [
      'Give proper credit when remixing community audio or aesthetic visuals.',
      'Repeated copyright infringement strikes will restrict upload privileges.',
      'Rights holders may submit takedown requests through Ennvo Support.',
    ],
  },
  {
    icon: BadgeAlert,
    title: '6. Scams, Fraud & Misleading Claims',
    summary: 'Keep Ennvo trustworthy by avoiding deceptive offers and phishing links.',
    bullets: [
      'Phishing links, credential harvesting, and fake giveaways are automatically blocked.',
      'Misleading payment screenshots or impersonated support messages lead to permanent bans.',
      'Never share your password or verification codes — Ennvo staff will never ask for them.',
    ],
  },
  {
    icon: Scale,
    title: '7. Enforcement, Strikes & Appeals',
    summary: 'Fair, transparent moderation powered by automated safeguards and human review.',
    bullets: [
      'Violations may result in content removal, temporary feature restrictions, or account suspension.',
      'Severe threats (child exploitation, hacking, fraud) trigger immediate permanent bans.',
      'If you believe a decision was a mistake, submit an appeal from Help & Support within 30 days.',
    ],
  },
];

const SECTIONS_BN = [
  {
    icon: ShieldCheck,
    title: '১. নিরাপত্তা ও সহিংসতা প্রতিরোধ',
    summary: 'হুমকি, আত্মক্ষতি প্ররোচনা, বিপজ্জনক চ্যালেঞ্জ বা সহিংস কনটেন্টের ক্ষেত্রে জিরো টলারেন্স নীতি।',
    bullets: [
      'সহিংসতা, অবৈধ কাজ বা ক্ষতিকর অস্ত্র প্রচার করে এমন কোনো পোস্ট বা ভিডিও দেওয়া যাবে না।',
      'আত্মক্ষতিমূলক কোনো নির্দেশনা বা উৎসাহ সাথে সাথে অপসারণ করা হবে।',
      'জরুরি বিপদে Ennvo-তে রিপোর্ট করার পাশাপাশি স্থানীয় আইনশৃঙ্খলা বাহিনীকে জানান।',
    ],
  },
  {
    icon: Bot,
    title: '২. অ্যান্টি-স্প্যাম, বট ও ফেক অ্যাক্টিভিটি',
    summary: 'বট, ফেক অ্যাকাউন্ট, লাইক/ভিউ ম্যানিপুলেশন ও হ্যাকিং চেষ্টা স্বয়ংক্রিয়ভাবে ব্লক করা হয়।',
    bullets: [
      'লাইক, ভিউ, ফলোয়ার বা কমেন্ট বাড়ানোর জন্য বট বা স্ক্রিপ্ট ব্যবহার করা সম্পূর্ণ নিষিদ্ধ।',
      'অন্য কোনো ব্যক্তি, ক্রিয়েটর বা Ennvo টিমের নামে ভুয়া অ্যাকাউন্ট খুললে সাথে সাথে ব্যান করা হবে।',
      'অ্যাপ বা সার্ভার ক্র্যাশ করানো, বাগ এক্সপ্লয়েট বা রেট-লিমিট ভাঙার চেষ্টা কঠোরভাবে নিষিদ্ধ।',
    ],
  },
  {
    icon: HeartHandshake,
    title: '৩. সম্মান, হয়রানি ও ঘৃণামূলক বক্তব্য',
    summary: 'সবার জন্য একটি নিরাপদ ও সম্মানজনক সামাজিক মাধ্যম নিশ্চিত করাই আমাদের লক্ষ্য।',
    bullets: [
      'কারো প্রতি টার্গেটেড হয়রানি, ব্ল্যাকমেইল বা অনাকাঙ্ক্ষিত বিরক্ত করা নিষিদ্ধ।',
      'ধর্ম, বর্ণ, লিঙ্গ, ভাষা বা পরিচয়ের ভিত্তিতে ঘৃণামূলক বক্তব্য অপসারণ করা হবে।',
      'গঠনমূলক মতামত স্বাগত, কিন্তু ব্যক্তিগত আক্রমণ গ্রহণযোগ্য নয়।',
    ],
  },
  {
    icon: Lock,
    title: '৪. গোপনীয়তা ও সম্মতি',
    summary: 'নিজের এবং অন্যদের ব্যক্তিগত তথ্য সবসময় নিরাপদ রাখুন।',
    bullets: [
      'অনুমতি ছাড়া কারো ফোন নম্বর, ঠিকানা, আইডি কার্ড বা ব্যক্তিগত চ্যাট প্রকাশ করা যাবে না।',
      'সম্মতি ছাড়া ব্যক্তিগত ছবি বা ভিডিও শেয়ার করলে অ্যাকাউন্ট স্থায়ীভাবে বন্ধ করা হবে।',
      'চ্যাটে Listen Together সবসময় বন্ধুর অনুমতি (Accept) নিয়েই চালু হয়।',
    ],
  },
  {
    icon: Copyright,
    title: '৫. মৌলিক কনটেন্ট ও কপিরাইট',
    summary: 'শুধু নিজের তৈরি বা বৈধ অনুমতিপ্রাপ্ত ছবি, ভিডিও এবং গান আপলোড করুন।',
    bullets: [
      'অন্যের গান বা ভিজ্যুয়াল রিমিক্স করলে মূল নির্মাতাকে ক্রেডিট দিন।',
      'বারবার কপিরাইট লঙ্ঘনে আপলোড সুবিধা সীমিত করা হতে পারে।',
      'কপিরাইট অভিযোগ জানাতে Ennvo Support-এ যোগাযোগ করুন।',
    ],
  },
  {
    icon: BadgeAlert,
    title: '৬. স্ক্যাম, প্রতারণা ও ফিশিং প্রতিরোধ',
    summary: 'ভুয়া অফার, ফিশিং লিংক এবং প্রতারণামূলক মেসেজ থেকে কমিউনিটিকে রক্ষা করুন।',
    bullets: [
      'ফিশিং লিংক, পাসওয়ার্ড চুরি বা ভুয়া গিভঅ্যাওয়ে সাথে সাথে ব্লক করা হয়।',
      'ভুয়া পেমেন্ট স্ক্রিনশট বা সাপোর্টের ছদ্মবেশ ধরলে স্থায়ী ব্যান করা হবে।',
      'কখনোই পাসওয়ার্ড বা ওটিপি শেয়ার করবেন না — Ennvo টিম কখনো তা চাইবে না।',
    ],
  },
  {
    icon: Scale,
    title: '৭. ব্যবস্থা গ্রহণ, স্ট্রাইক ও আপিল',
    summary: 'স্বয়ংক্রিয় নিরাপত্তা ও মানবিক রিভিউর মাধ্যমে ন্যায়সংগত মডারেশন।',
    bullets: [
      'নীতিমালা ভঙ্গে কনটেন্ট অপসারণ, সাময়িক সীমাবদ্ধতা বা অ্যাকাউন্ট সাসপেনশন হতে পারে।',
      'গুরুতর অপরাধ (হ্যাকিং, প্রতারণা, শিশু নির্যাতন) তাৎক্ষণিক স্থায়ী ব্যান হবে।',
      'সিদ্ধান্ত ভুল মনে হলে ৩০ দিনের মধ্যে Help & Support থেকে আপিল করতে পারবেন।',
    ],
  },
];

export const CommunityGuidelinesModal: React.FC<CommunityGuidelinesModalProps> = ({ open, onClose }) => {
  const [lang, setLang] = useState<'bn' | 'en'>('bn');
  if (!open || typeof document === 'undefined') return null;
  const sections = lang === 'bn' ? SECTIONS_BN : SECTIONS_EN;

  return createPortal(
    <div
      className="fixed inset-0 z-[500] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] bg-white dark:bg-[#10151f] rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 bg-slate-50 dark:bg-white/[0.03]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0a84ff]/15 text-[#0a84ff] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-bold text-slate-900 dark:text-white truncate">
                {lang === 'bn' ? 'Ennvo কমিউনিটি গাইডলাইন' : 'Ennvo Community Guidelines'}
              </h2>
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                {lang === 'bn'
                  ? 'নিরাপদ, সত্যিকারের ও সম্মানজনক কমিউনিটির জন্য আমাদের নীতিমালা'
                  : 'Standards that keep Ennvo safe, authentic, and respectful'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((p) => (p === 'bn' ? 'en' : 'bn'))}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 text-[12px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/15"
            >
              <Globe className="w-3.5 h-3.5 text-[#0a84ff]" />
              <span>{lang === 'bn' ? 'EN' : 'বাংলা'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8.5 h-8.5 rounded-full bg-slate-200/70 dark:bg-white/10 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-300/70 dark:hover:bg-white/20 cursor-pointer"
              aria-label="Close guidelines"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
          <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-500/20 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#0a84ff] shrink-0 mt-0.5" />
            <p className="text-[12.5px] leading-relaxed text-slate-700 dark:text-slate-200">
              {lang === 'bn'
                ? 'এই নীতিমালা Ennvo ওয়েব, Android অ্যাপ, রিলস, ফটো ল্যাব, সং ল্যাব এবং চ্যাট—সব জায়গায় সমানভাবে প্রযোজ্য।'
                : 'These standards apply equally across Ennvo Web, Android App, Reels, Photo Lab, Song Lab, and Direct Messages.'}
            </p>
          </div>

          {sections.map((sec) => {
            const Icon = sec.icon;
            return (
              <div
                key={sec.title}
                className="p-4 rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-white/[0.02] space-y-2"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/10 text-[#0a84ff] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-[14.5px] font-bold text-slate-900 dark:text-white">{sec.title}</h3>
                </div>
                <p className="text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">{sec.summary}</p>
                <ul className="space-y-1 pl-4 list-disc text-[12.5px] text-slate-600 dark:text-slate-400">
                  {sec.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] flex items-center justify-between gap-3">
          <span className="text-[12px] text-slate-500 dark:text-slate-400">
            {lang === 'bn' ? 'সর্বশেষ আপডেট: ২০২৬' : 'Last updated: 2026'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#0a84ff] hover:bg-[#0070e0] text-white text-[13px] font-semibold cursor-pointer"
          >
            {lang === 'bn' ? 'বুঝেছি' : 'I Understand'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
