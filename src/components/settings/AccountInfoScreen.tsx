import React, { useState, useRef } from 'react';
import {
  ArrowLeft, CheckCircle2, AlertTriangle, Loader2, Camera,
  MapPin, Compass, Phone, User as UserIcon, Mail, Check, Sparkles,
  Calendar, Cake
} from 'lucide-react';
import { doc, updateDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAppStore } from '../../store';
import { BirthdayPickerModal } from '../BirthdayPickerModal';
import { useShallow } from 'zustand/react/shallow';

interface AccountInfoScreenProps {
  onBack: () => void;
}

const isDemoUid = (uid?: string | null) =>
  typeof uid === 'string' && (uid.startsWith('demo-') || uid.startsWith('demo_'));

export const AccountInfoScreen: React.FC<AccountInfoScreenProps> = ({ onBack }) => {
  const { currentUser, setCurrentUser } = useAppStore(
    useShallow((s: any) => ({ currentUser: s.currentUser, setCurrentUser: s.setCurrentUser }))
  );

  const [name, setName] = useState(currentUser?.name || 'Ennvo User');
  const [username, setUsername] = useState(currentUser?.username ? currentUser.username.replace('@', '') : 'user');
  const [email] = useState(currentUser?.email || '');
  const [mobileNumber, setMobileNumber] = useState(currentUser?.mobileNumber || currentUser?.phoneNumber || '');
  const [location, setLocation] = useState(currentUser?.location || 'Dhaka, Bangladesh');
  const [gender, setGender] = useState(currentUser?.gender || 'male');
  const [dob, setDob] = useState(currentUser?.dob || '');
  const [showDobPicker, setShowDobPicker] = useState(false);
  const [bio, setBio] = useState(currentUser?.bio || 'Hey there! I am using Ennvo.');

  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const checkTimerRef = useRef<any>(null);

  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [locationSuccessMsg, setLocationSuccessMsg] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleUsernameChange = (val: string) => {
    const clean = val.trim().toLowerCase().replace('@', '');
    setUsername(clean);
    setSaveError(null);

    if (checkTimerRef.current) clearTimeout(checkTimerRef.current);

    const currentClean = (currentUser?.username || '').toLowerCase().replace('@', '');
    if (clean === currentClean) {
      setUsernameStatus('available');
      setUsernameError(null);
      return;
    }

    if (!clean || clean.length < 3) {
      setUsernameStatus('invalid');
      setUsernameError('Username must be at least 3 characters');
      return;
    }

    if (!/^[a-zA-Z0-9_.]+$/.test(clean)) {
      setUsernameStatus('invalid');
      setUsernameError('Letters, numbers, underscores and periods only');
      return;
    }

    if (isDemoUid(currentUser?.uid)) {
      setUsernameStatus('available');
      setUsernameError(null);
      return;
    }

    setUsernameStatus('checking');
    setUsernameError(null);

    checkTimerRef.current = setTimeout(async () => {
      try {
        const usersRef = collection(db, 'users');
        const q = query(usersRef, where('username', '==', clean));
        const snap = await getDocs(q);

        const isTaken = snap.docs.some((d) => d.id !== currentUser?.uid);
        if (isTaken) {
          setUsernameStatus('taken');
          setUsernameError(`@${clean} is already taken. Please choose another username.`);
        } else {
          setUsernameStatus('available');
          setUsernameError(null);
        }
      } catch (err) {
        console.error('Username check error:', err);
        setUsernameStatus('available');
      }
    }, 450);
  };

  const fallbackTimezone = () => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz.includes('Dhaka')) {
        setLocation('Dhaka, Bangladesh');
        setLocationSuccessMsg('Location set: Dhaka, Bangladesh');
      } else if (tz.includes('Kolkata')) {
        setLocation('Kolkata, India');
        setLocationSuccessMsg('Location set: Kolkata, India');
      } else {
        const parts = tz.split('/');
        const city = parts[1]?.replace(/_/g, ' ') || 'Dhaka';
        setLocation(`${city}, Bangladesh`);
        setLocationSuccessMsg(`Location set: ${city}`);
      }
    } catch {
      setLocation('Dhaka, Bangladesh');
      setLocationSuccessMsg('Location set: Dhaka, Bangladesh');
    }
    setTimeout(() => setLocationSuccessMsg(null), 3500);
  };

  const handleAutoDetectLocation = async () => {
    setIsDetectingLocation(true);
    setLocationSuccessMsg(null);

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            const { latitude, longitude } = position.coords;
            const res = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`
            );
            if (res.ok) {
              const data = await res.json();
              const addr = data.address || {};
              const city = addr.city || addr.town || addr.municipality || addr.district || addr.county || addr.state || '';
              const country = addr.country || '';
              const locStr = [city, country].filter(Boolean).join(', ') || 'Bangladesh';
              setLocation(locStr);
              setLocationSuccessMsg(`Location detected: ${locStr}`);
              setTimeout(() => setLocationSuccessMsg(null), 3500);
            } else {
              fallbackTimezone();
            }
          } catch {
            fallbackTimezone();
          } finally {
            setIsDetectingLocation(false);
          }
        },
        () => {
          fallbackTimezone();
          setIsDetectingLocation(false);
        },
        { timeout: 8000 }
      );
    } else {
      fallbackTimezone();
      setIsDetectingLocation(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    if (usernameStatus === 'taken') {
      setSaveError('Please choose an available username before saving.');
      return;
    }
    if (usernameStatus === 'invalid') {
      setSaveError(usernameError || 'Invalid username');
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    const cleanUsername = username.trim().toLowerCase().replace('@', '');

    try {
      if (!isDemoUid(currentUser.uid)) {
        if (cleanUsername !== (currentUser.username || '').toLowerCase().replace('@', '')) {
          const q = query(collection(db, 'users'), where('username', '==', cleanUsername));
          const snap = await getDocs(q);
          if (snap.docs.some((d) => d.id !== currentUser.uid)) {
            setUsernameStatus('taken');
            setSaveError(`@${cleanUsername} is already taken!`);
            setIsSaving(false);
            return;
          }
        }

        const userRef = doc(db, 'users', currentUser.uid);
        await updateDoc(userRef, {
          name: name.trim(),
          username: cleanUsername,
          mobileNumber: mobileNumber.trim(),
          phoneNumber: mobileNumber.trim(),
          location: location.trim(),
          gender,
          dob: dob.trim(),
          bio: bio.trim(),
        });
      }

      setCurrentUser({
        ...currentUser,
        name: name.trim(),
        username: cleanUsername,
        mobileNumber: mobileNumber.trim(),
        phoneNumber: mobileNumber.trim(),
        location: location.trim(),
        gender: gender as any,
        dob: dob.trim(),
        bio: bio.trim(),
      });

      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        onBack();
      }, 950);
    } catch (err: any) {
      console.error('Failed saving account info:', err);
      setSaveError(err.message || 'Failed to update account information. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full flex flex-col pb-12">
      {/* Flat Subpage Header */}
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
          Account information
        </h1>
      </div>

      <div className="hidden md:flex items-center justify-between pb-5 border-b border-slate-200/70 dark:border-white/[0.08]">
        <div>
          <h2 className="text-[20px] font-medium text-slate-900 dark:text-white tracking-tight">Account information</h2>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Personal identity, handle, location and contact details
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
        {/* Flat Identity Header */}
        <div className="flex items-center gap-4 pb-5 border-b border-slate-200/70 dark:border-white/[0.08]">
          <div className="relative shrink-0">
            <img
              src={currentUser?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(name || 'User')}&background=random`}
              alt="Avatar"
              className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-white/15"
              referrerPolicy="no-referrer"
            />
            <div className="absolute -bottom-0.5 -right-0.5 bg-[#0a84ff] text-white p-1 rounded-full">
              <Camera className="w-3 h-3" />
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-medium text-slate-900 dark:text-white truncate">{name}</p>
            <p className="text-[13px] text-slate-500 dark:text-slate-400 truncate">@{username}</p>
          </div>
        </div>

        {/* Inline Feedback */}
        {saveSuccess && (
          <div className="py-2.5 px-3 border-l-2 border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[13px] font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Account information updated successfully.</span>
          </div>
        )}

        {saveError && (
          <div className="py-2.5 px-3 border-l-2 border-rose-500 bg-rose-50/70 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[13px] font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {locationSuccessMsg && (
          <div className="py-2.5 px-3 border-l-2 border-[#0a84ff] bg-sky-50/70 dark:bg-sky-500/10 text-[#0a84ff] dark:text-sky-300 text-[13px] font-medium flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{locationSuccessMsg}</span>
          </div>
        )}

        {/* Flat Hairline-Divided Form */}
        <form onSubmit={handleSave} className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
          <div className="py-3.5">
            <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Full Name</label>
            <div className="flex items-center gap-2.5">
              <UserIcon className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your name"
                className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent"
              />
            </div>
          </div>

          <div className="py-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Username</label>
              {usernameStatus === 'checking' && (
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Checking...</span>
                </span>
              )}
              {usernameStatus === 'available' && (
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>Available</span>
                </span>
              )}
              {usernameStatus === 'taken' && (
                <span className="text-[11px] text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Already taken</span>
                </span>
              )}
            </div>
            <div className="flex items-center">
              <span className="text-[15px] text-slate-400 mr-1">@</span>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => handleUsernameChange(e.target.value)}
                placeholder="username"
                className={`w-full text-[15px] font-normal focus:outline-none bg-transparent ${
                  usernameStatus === 'taken' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                }`}
              />
            </div>
            {usernameError && (
              <p className="text-[11px] text-rose-500 mt-1">{usernameError}</p>
            )}
          </div>

          <div className="py-3.5">
            <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Email Address</label>
            <div className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="email"
                value={email}
                disabled
                className="w-full text-[15px] font-normal text-slate-500 dark:text-slate-400 bg-transparent cursor-not-allowed"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Email is managed by your authentication provider</p>
          </div>

          <div className="py-3.5">
            <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Phone Number</label>
            <div className="flex items-center gap-2.5">
              <Phone className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="tel"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+880 1700-000000"
                className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent tabular-nums"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Used for account recovery and 2-step verification</p>
          </div>

          <div className="py-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Location</label>
              <button
                type="button"
                onClick={handleAutoDetectLocation}
                disabled={isDetectingLocation}
                className="text-[12px] text-[#0a84ff] hover:underline font-medium flex items-center gap-1 cursor-pointer"
              >
                {isDetectingLocation ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Detecting...</span>
                  </>
                ) : (
                  <>
                    <Compass className="w-3.5 h-3.5" />
                    <span>Auto-detect</span>
                  </>
                )}
              </button>
            </div>
            <div className="flex items-center gap-2.5">
              <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Dhaka, Bangladesh"
                className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent"
              />
            </div>
          </div>

          <div className="py-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Date of Birth</label>
              <button
                type="button"
                onClick={() => setShowDobPicker(true)}
                className="text-[12px] text-[#0a84ff] hover:underline font-medium flex items-center gap-1 cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>{dob ? 'Change Date' : 'Set Birthday'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowDobPicker(true)}
              className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Cake className="w-4 h-4 text-slate-400" />
                <span className={`text-[15px] font-normal tabular-nums ${dob ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`}>
                  {dob || 'Not set yet (tap to choose)'}
                </span>
              </div>
            </button>
          </div>

          <div className="py-3.5">
            <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Gender</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent cursor-pointer"
            >
              <option value="male" className="dark:bg-[#14171f]">Male</option>
              <option value="female" className="dark:bg-[#14171f]">Female</option>
              <option value="other" className="dark:bg-[#14171f]">Prefer not to say</option>
            </select>
          </div>

          <div className="py-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Bio</label>
              <span className="text-[11px] text-slate-400 tabular-nums">{bio.length}/150</span>
            </div>
            <textarea
              rows={2}
              maxLength={150}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Describe yourself to followers..."
              className="w-full text-[15px] font-normal text-slate-900 dark:text-white focus:outline-none bg-transparent resize-none leading-relaxed"
            />
          </div>

          <div className="pt-5">
            <button
              type="submit"
              disabled={isSaving || usernameStatus === 'taken' || usernameStatus === 'checking'}
              className="w-full sm:w-auto px-6 py-2.5 bg-[#0a84ff] hover:bg-[#0077e6] text-white font-medium text-[14px] rounded-xl transition-colors disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving changes...</span>
                </>
              ) : (
                <span>Save Changes</span>
              )}
            </button>
          </div>
        </form>
      </div>

      <BirthdayPickerModal
        isOpen={showDobPicker}
        value={dob}
        onConfirm={(val) => {
          setDob(val);
          setShowDobPicker(false);
        }}
        onClose={() => setShowDobPicker(false)}
      />
    </div>
  );
};
