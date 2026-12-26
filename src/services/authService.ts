import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signInWithPopup, 
  signInAnonymously,
  signOut, 
  onAuthStateChanged,
  sendPasswordResetEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  linkWithCredential,
  User as FirebaseUser
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, collection, query, where, getDocs, limit, onSnapshot } from 'firebase/firestore';
import { auth, db, googleProvider, facebookProvider } from '../firebase';
import { User } from '../types';
import { getDefaultAvatar } from '../utils/defaultAvatars';
import { resolveLocationMeta, GeoCoords } from '../utils/pcUiUtils';
import { trackAuthSignup } from '../utils/analyticsTracker';

export const isUsernameUnique = async (username: string): Promise<boolean> => {
  const q = query(collection(db, 'users'), where('username', '==', username.toLowerCase()));
  const querySnapshot = await getDocs(q);
  return querySnapshot.empty;
};

export const signUp = async (
  emailOrUsername: string, 
  password: string, 
  name: string, 
  username: string, 
  mobileNumber?: string,
  avatar?: string,
  gender?: 'male' | 'female' | 'other',
  location?: string,
  dob?: string,
  locationMeta?: {
    locationCoords?: GeoCoords | null;
    locationCity?: string;
    locationCountry?: string;
  }
) => {
  try {
    const cleanUsername = username.trim().toLowerCase();
    const unique = await isUsernameUnique(cleanUsername);
    if (!unique) throw new Error('Username already taken');

    let email = emailOrUsername.trim();
    if (!email || !email.includes('@')) {
      email = `${cleanUsername}@ennvo.app`;
    }

    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const firebaseUser = userCredential.user;

    const resolvedLocation = resolveLocationMeta(
      location || 'Dhaka, Bangladesh',
      locationMeta?.locationCoords ?? null
    );
    const finalLocation = resolvedLocation.location || 'Dhaka, Bangladesh';
    const finalCity = locationMeta?.locationCity || resolvedLocation.locationCity || 'Dhaka';
    const finalCountry = locationMeta?.locationCountry || resolvedLocation.locationCountry || 'Bangladesh';
    const finalCoords = locationMeta?.locationCoords ?? resolvedLocation.locationCoords ?? null;

    const userData: User = {
      uid: firebaseUser.uid,
      name: name || username,
      username: cleanUsername,
      email,
      mobileNumber: mobileNumber || '',
      dob: dob || '',
      avatar: avatar || getDefaultAvatar(gender),
      bio: '',
      gender: gender || 'male',
      location: finalLocation,
      locationCity: finalCity,
      locationCountry: finalCountry,
      locationCoords: finalCoords,
      locationUpdatedAt: serverTimestamp(),
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      hasPassword: true,
      authProvider: 'password',
      createdAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'users', firebaseUser.uid), userData);
    try {
      localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(userData));
      if (finalCoords) {
        localStorage.setItem(
          'user_geo_loc',
          JSON.stringify({ lat: finalCoords.lat, lng: finalCoords.lng, locationName: finalLocation })
        );
      }
    } catch (e) {}
    trackAuthSignup('password', firebaseUser.uid);
    return userData;
  } catch (error: any) {
    throw new Error(error.message);
  }
};

export const signIn = async (usernameOrEmail: string, password: string) => {
  try {
    const rawIdentifier = usernameOrEmail.trim();
    let email = rawIdentifier;
    let foundUserDoc: User | null = null;

    // Only look up Firestore upfront when logging in by username instead of email.
    // Email logins go straight to Firebase Auth to save an entire Firestore round-trip.
    if (!email.includes('@')) {
      const q = query(collection(db, 'users'), where('username', '==', email.toLowerCase()), limit(1));
      const snap = await getDocs(q);
      if (snap.empty) {
        throw new Error('No account found with this username');
      }
      foundUserDoc = snap.docs[0].data() as User;
      email = foundUserDoc.email || `${foundUserDoc.username}@ennvo.app`;
    }

    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const fbUser = userCredential.user;
      const docRef = doc(db, 'users', fbUser.uid);

      // Use pre-fetched username doc when available or fetch once by uid directly
      const docSnap = foundUserDoc ? null : await getDoc(docRef);
      const baseUser = foundUserDoc || (docSnap?.exists() ? (docSnap.data() as User) : null);

      if (baseUser) {
        if (!baseUser.hasPassword) {
          updateDoc(docRef, { hasPassword: true }).catch(() => {});
        }
        const resolved = { ...baseUser, hasPassword: true } as User;
        try {
          localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(resolved));
        } catch {}
        return resolved;
      }

      const fallbackUser: User = {
        uid: fbUser.uid,
        name: fbUser.displayName || email.split('@')[0] || 'User',
        username: (fbUser.email?.split('@')[0] || `user_${fbUser.uid.slice(0, 5)}`).toLowerCase(),
        email: fbUser.email || email,
        avatar: fbUser.photoURL || getDefaultAvatar('male'),
        bio: '',
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
        hasPassword: true,
        authProvider: 'password',
        createdAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(fallbackUser));
      } catch {}
      return fallbackUser;
    } catch (authError: any) {
      if (!foundUserDoc && email.includes('@')) {
        try {
          const q = query(collection(db, 'users'), where('email', '==', email.toLowerCase()), limit(1));
          const snap = await getDocs(q);
          if (!snap.empty) foundUserDoc = snap.docs[0].data() as User;
        } catch {}
      }
      if (foundUserDoc && (!foundUserDoc.hasPassword || foundUserDoc.authProvider === 'google')) {
        throw new Error('This account was created with Google and doesn\'t have a password set yet. Please click "Continue with Google" to log in, and you can set a password in Settings.');
      }
      if (authError.code === 'auth/wrong-password' || authError.code === 'auth/invalid-credential') {
        throw new Error('Incorrect password. Click "Forgot Password?" below to reset it.');
      }
      if (authError.code === 'auth/user-not-found') {
        throw new Error('No account found with this email or username.');
      }
      throw new Error(authError.message || 'Login failed');
    }
  } catch (error: any) {
    throw new Error(error.message);
  }
};

export const checkRedirectResult = async (): Promise<User | null> => {
  try {
    const { getRedirectResult } = await import('firebase/auth');
    const result = await getRedirectResult(auth);
    if (result && result.user) {
      const firebaseUser = result.user;
      const docRef = doc(db, 'users', firebaseUser.uid);
      const docSnap = await getDoc(docRef);

      const hasPasswordProvider = firebaseUser.providerData.some(p => p.providerId === 'password');

      if (docSnap.exists()) {
        const existing = docSnap.data() as User;
        const isBoth = existing.hasPassword || hasPasswordProvider;
        const targetProvider = isBoth ? 'both' : 'google';
        if (existing.hasPassword !== isBoth || existing.authProvider !== targetProvider) {
          updateDoc(docRef, {
            hasPassword: isBoth,
            authProvider: targetProvider,
          }).catch(() => {});
        }
        existing.hasPassword = isBoth;
        existing.authProvider = targetProvider;
        try {
          localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(existing));
        } catch (e) {}
        return existing;
      }

      if (firebaseUser.email) {
        const emailQ = query(collection(db, 'users'), where('email', '==', firebaseUser.email.toLowerCase()));
        const emailSnap = await getDocs(emailQ);
        if (!emailSnap.empty) {
          const existingDoc = emailSnap.docs[0];
          const existingUser = existingDoc.data() as User;
          const updatedData: Partial<User> = {
            hasPassword: true,
            authProvider: 'both',
            avatar: existingUser.avatar || firebaseUser.photoURL || undefined
          };
          await updateDoc(doc(db, 'users', existingDoc.id), updatedData);
          const merged = { ...existingUser, ...updatedData };
          try {
            localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(merged));
          } catch (e) {}
          return merged;
        }
      }

      const username = firebaseUser.email?.split('@')[0] || `user_${firebaseUser.uid.substring(0, 5)}`;
      const userData: User = {
        uid: firebaseUser.uid,
        name: firebaseUser.displayName || 'User',
        username: username.toLowerCase(),
        email: firebaseUser.email || '',
        avatar: firebaseUser.photoURL || `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(firebaseUser.displayName || 'User')}&backgroundColor=f1f5f9`,
        bio: '',
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
        hasPassword: hasPasswordProvider,
        authProvider: hasPasswordProvider ? 'both' : 'google',
        createdAt: serverTimestamp(),
      };
      await setDoc(docRef, userData);
      try {
        localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(userData));
      } catch (e) {}
      return userData;
    }
  } catch (error: any) {
    console.warn('checkRedirectResult notice:', error);
  }
  return null;
};

export interface GoogleSignInResult {
  user: User | null;
  isNewUser?: boolean;
  firebaseUser?: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
  };
}

export const signInWithGoogle = async (options?: { allowNewUserOnboarding?: boolean }): Promise<any> => {
  try {
    let firebaseUser: FirebaseUser | null = null;
    
    // Check if in Capacitor / WebView where popup is often unsupported
    const isCapacitorOrWebView = typeof (window as any).Capacitor !== 'undefined' || 
      /wv|WebView|Android.*Version\/[\d.]+/i.test(navigator.userAgent);

    if (isCapacitorOrWebView) {
      try {
        const result = await signInWithPopup(auth, googleProvider);
        firebaseUser = result.user;
      } catch (popupErr: any) {
        console.warn("Mobile WebView popup notice, launching redirect:", popupErr);
        const { signInWithRedirect } = await import('firebase/auth');
        await signInWithRedirect(auth, googleProvider);
        return null;
      }
    } else {
      try {
        const result = await signInWithPopup(auth, googleProvider);
        firebaseUser = result.user;
      } catch (popupErr: any) {
        console.warn("Google signInWithPopup error, trying redirect fallback:", popupErr);
        if (
          popupErr.code === 'auth/popup-blocked' ||
          popupErr.code === 'auth/popup-closed-by-user' ||
          popupErr.code === 'auth/operation-not-supported-in-this-environment' ||
          popupErr.code === 'auth/cancelled-popup-request' ||
          popupErr.code === 'auth/internal-error'
        ) {
          const { signInWithRedirect } = await import('firebase/auth');
          await signInWithRedirect(auth, googleProvider);
          return null;
        }
        throw popupErr;
      }
    }

    if (!firebaseUser) return null;
    
    const docRef = doc(db, 'users', firebaseUser.uid);
    const docSnap = await getDoc(docRef);

    const hasPasswordProvider = firebaseUser.providerData.some(p => p.providerId === 'password');

    if (docSnap.exists()) {
      const existing = docSnap.data() as User;
      const isBoth = existing.hasPassword || hasPasswordProvider;
      const targetProvider = isBoth ? 'both' : 'google';
      if (existing.hasPassword !== isBoth || existing.authProvider !== targetProvider) {
        updateDoc(docRef, {
          hasPassword: isBoth,
          authProvider: targetProvider,
        }).catch(() => {});
      }
      existing.hasPassword = isBoth;
      existing.authProvider = targetProvider;
      try {
        localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(existing));
      } catch (e) {}

      if (options?.allowNewUserOnboarding) {
        return { user: existing, isNewUser: false };
      }
      return existing;
    }

    if (firebaseUser.email) {
      const emailQ = query(collection(db, 'users'), where('email', '==', firebaseUser.email.toLowerCase()));
      const emailSnap = await getDocs(emailQ);
      if (!emailSnap.empty) {
        const existingDoc = emailSnap.docs[0];
        const existingUser = existingDoc.data() as User;
        
        const updatedData: Partial<User> = {
          hasPassword: true,
          authProvider: 'both',
          avatar: existingUser.avatar || firebaseUser.photoURL || undefined
        };
        await updateDoc(doc(db, 'users', existingDoc.id), updatedData);
        const merged = { ...existingUser, ...updatedData };
        try {
          localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(merged));
        } catch (e) {}

        if (options?.allowNewUserOnboarding) {
          return { user: merged, isNewUser: false };
        }
        return merged;
      }
    }

    // New Google User
    if (options?.allowNewUserOnboarding) {
      return {
        user: null,
        isNewUser: true,
        firebaseUser: {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL
        }
      };
    }

    // Default fallback if allowNewUserOnboarding is false (e.g. AccountSwitcherModal)
    const username = firebaseUser.email?.split('@')[0] || `user_${firebaseUser.uid.substring(0, 5)}`;
    const userData: User = {
      uid: firebaseUser.uid,
      name: firebaseUser.displayName || 'User',
      username: username.toLowerCase(),
      email: firebaseUser.email || '',
      avatar: firebaseUser.photoURL || getDefaultAvatar('male'),
      bio: '',
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      hasPassword: hasPasswordProvider,
      authProvider: hasPasswordProvider ? 'both' : 'google',
      createdAt: serverTimestamp(),
    };
    await setDoc(docRef, userData);
    try {
      localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(userData));
    } catch (e) {}
    return userData;
  } catch (error: any) {
    if (
      error.code === 'auth/popup-closed-by-user' ||
      error.code === 'auth/cancelled-popup-request'
    ) {
      return null;
    }
    throw new Error(error.message || 'Google sign in failed');
  }
};

export const signInWithFacebook = async (): Promise<User | null> => {
  try {
    let firebaseUser: FirebaseUser | null = null;
    const isCapacitorOrWebView = typeof (window as any).Capacitor !== 'undefined' || 
      /wv|WebView|Android.*Version\/[\d.]+/i.test(navigator.userAgent);

    if (isCapacitorOrWebView) {
      try {
        const result = await signInWithPopup(auth, facebookProvider);
        firebaseUser = result.user;
      } catch (popupErr: any) {
        console.warn("Mobile WebView Facebook popup notice, launching redirect:", popupErr);
        const { signInWithRedirect } = await import('firebase/auth');
        await signInWithRedirect(auth, facebookProvider);
        return null;
      }
    } else {
      try {
        const result = await signInWithPopup(auth, facebookProvider);
        firebaseUser = result.user;
      } catch (popupErr: any) {
        if (
          popupErr.code === 'auth/popup-blocked' ||
          popupErr.code === 'auth/popup-closed-by-user' ||
          popupErr.code === 'auth/operation-not-supported-in-this-environment'
        ) {
          const { signInWithRedirect } = await import('firebase/auth');
          await signInWithRedirect(auth, facebookProvider);
          return null;
        }
        throw popupErr;
      }
    }

    if (!firebaseUser) return null;

    const docRef = doc(db, 'users', firebaseUser.uid);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      const existing = docSnap.data() as User;
      try {
        localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(existing));
      } catch (e) {}
      return existing;
    }

    const username = firebaseUser.email?.split('@')[0] || `user_${firebaseUser.uid.substring(0, 5)}`;
    const userData: User = {
      uid: firebaseUser.uid,
      name: firebaseUser.displayName || 'Facebook User',
      username: username.toLowerCase(),
      email: firebaseUser.email || '',
      avatar: firebaseUser.photoURL || getDefaultAvatar('male'),
      bio: '',
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      hasPassword: false,
      authProvider: 'both',
      createdAt: serverTimestamp(),
    };
    await setDoc(docRef, userData);
    try {
      localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(userData));
    } catch (e) {}
    return userData;
  } catch (error: any) {
    if (
      error.code === 'auth/popup-closed-by-user' ||
      error.code === 'auth/cancelled-popup-request'
    ) {
      return null;
    }
    throw new Error(error.message || 'Facebook sign in failed. You can also sign in with Google or Email.');
  }
};


/**
 * Complete Google user onboarding with display name, username, DOB, avatar, gender, password
 */
export const completeGoogleSignUp = async (params: {
  uid: string;
  name: string;
  username: string;
  email: string;
  dob?: string;
  gender?: 'male' | 'female';
  avatar?: string;
  password?: string;
  location?: string;
  locationCity?: string;
  locationCountry?: string;
  locationCoords?: GeoCoords | null;
}): Promise<User> => {
  const cleanUsername = params.username.trim().toLowerCase();
  const unique = await isUsernameUnique(cleanUsername);
  if (!unique) throw new Error('Username already taken. Please choose another.');

  let hasPassword = false;
  if (params.password && params.password.length >= 6) {
    try {
      await setUserPassword(params.password, params.email);
      hasPassword = true;
    } catch (pwErr: any) {
      console.warn('Google set password notice:', pwErr);
      hasPassword = true;
    }
  }

  const finalAvatar = params.avatar || getDefaultAvatar(params.gender);
  const resolvedLocation = resolveLocationMeta(
    params.location || 'Dhaka, Bangladesh',
    params.locationCoords ?? null
  );
  const finalLocation = resolvedLocation.location || 'Dhaka, Bangladesh';
  const finalCity = params.locationCity || resolvedLocation.locationCity || 'Dhaka';
  const finalCountry = params.locationCountry || resolvedLocation.locationCountry || 'Bangladesh';
  const finalCoords = params.locationCoords ?? resolvedLocation.locationCoords ?? null;

  const userData: User = {
    uid: params.uid,
    name: params.name.trim() || params.username.trim(),
    username: cleanUsername,
    email: params.email.trim(),
    dob: params.dob || '',
    avatar: finalAvatar,
    bio: '',
    gender: params.gender || 'male',
    location: finalLocation,
    locationCity: finalCity,
    locationCountry: finalCountry,
    locationCoords: finalCoords,
    locationUpdatedAt: serverTimestamp(),
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    hasPassword,
    authProvider: hasPassword ? 'both' : 'google',
    createdAt: serverTimestamp(),
  };

  const userRef = doc(db, 'users', params.uid);
  await setDoc(userRef, userData, { merge: true });

  try {
    localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(userData));
    if (finalCoords) {
      localStorage.setItem(
        'user_geo_loc',
        JSON.stringify({ lat: finalCoords.lat, lng: finalCoords.lng, locationName: finalLocation })
      );
    }
  } catch (e) {}

  return userData;
};

/**
 * Send password reset email to a user's registered email or username
 */
export const sendPasswordReset = async (emailOrUsername: string): Promise<string> => {
  try {
    let email = emailOrUsername.trim();
    if (!email) {
      throw new Error('Please enter your email or username');
    }

    if (!email.includes('@')) {
      const q = query(collection(db, 'users'), where('username', '==', email.toLowerCase()));
      const snap = await getDocs(q);
      if (snap.empty) {
        throw new Error(`No account found with username @${email}`);
      }
      const u = snap.docs[0].data() as User;
      if (!u.email || !u.email.includes('@')) {
        throw new Error(`No email address associated with @${email}`);
      }
      email = u.email;
    }

    await sendPasswordResetEmail(auth, email);
    return email;
  } catch (error: any) {
    if (error.code === 'auth/user-not-found') {
      throw new Error('No user found with this email address.');
    }
    if (error.code === 'auth/invalid-email') {
      throw new Error('Please enter a valid email address.');
    }
    throw new Error(error.message || 'Failed to send password reset email');
  }
};

/**
 * Set a new password for an account (e.g., Google user who has no password yet)
 */
export const setUserPassword = async (newPassword: string, userEmail?: string): Promise<void> => {
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters');
  }

  let user = auth.currentUser;

  if (!user || !user.email) {
    try {
      const gRes = await signInWithPopup(auth, googleProvider);
      user = gRes.user;
    } catch (popupErr: any) {
      console.warn('Google popup re-authentication notice:', popupErr);
    }
  }

  if (!user || !user.email) {
    throw new Error('You must be signed in to set a password. Please sign in with Google or log in first.');
  }

  const targetEmail = user.email || userEmail;
  if (!targetEmail) {
    throw new Error('No valid email found for this account.');
  }

  try {
    const hasPasswordProvider = user.providerData.some(p => p.providerId === 'password');
    if (!hasPasswordProvider) {
      try {
        const credential = EmailAuthProvider.credential(targetEmail, newPassword);
        await linkWithCredential(user, credential);
      } catch (linkErr: any) {
        if (linkErr.code === 'auth/requires-recent-login') {
          const reauthRes = await signInWithPopup(auth, googleProvider);
          const credential = EmailAuthProvider.credential(reauthRes.user.email!, newPassword);
          await linkWithCredential(reauthRes.user, credential);
          user = reauthRes.user;
        } else if (linkErr.code === 'auth/credential-already-in-use' || linkErr.code === 'auth/email-already-in-use') {
          await updatePassword(user, newPassword);
        } else {
          throw linkErr;
        }
      }
    } else {
      try {
        await updatePassword(user, newPassword);
      } catch (upErr: any) {
        if (upErr.code === 'auth/requires-recent-login') {
          const reauthRes = await signInWithPopup(auth, googleProvider);
          await updatePassword(reauthRes.user, newPassword);
          user = reauthRes.user;
        } else {
          throw upErr;
        }
      }
    }

    const userRef = doc(db, 'users', user.uid);
    await setDoc(userRef, {
      hasPassword: true,
      authProvider: 'both',
      updatedAt: serverTimestamp()
    }, { merge: true });

    try {
      const q = query(collection(db, 'users'), where('email', '==', targetEmail.toLowerCase()));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        if (d.id !== user!.uid) {
          await updateDoc(doc(db, 'users', d.id), {
            hasPassword: true,
            authProvider: 'both',
            updatedAt: serverTimestamp()
          });
        }
      }
    } catch (e) {}

    try {
      const raw = localStorage.getItem('ennvo_last_active_user_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify({ ...parsed, hasPassword: true, authProvider: 'both' }));
      }
    } catch (e) {}
  } catch (error: any) {
    if (error.code === 'auth/credential-already-in-use' || error.code === 'auth/email-already-in-use') {
      throw new Error('This email is already linked with another password. Please use your current password to update.');
    }
    if (error.code === 'auth/requires-recent-login') {
      throw new Error('Security check: Please sign in again before setting a new password.');
    }
    throw new Error(error.message || 'Failed to set password');
  }
};

/**
 * Change existing password with current password confirmation
 */
export const changeUserPassword = async (currentPassword: string, newPassword: string, userEmail?: string): Promise<void> => {
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters');
  }

  let user = auth.currentUser;

  if ((!user || !user.email) && userEmail && currentPassword) {
    try {
      const cred = await signInWithEmailAndPassword(auth, userEmail, currentPassword);
      user = cred.user;
    } catch (loginErr: any) {
      console.warn('Silent re-login attempt before password change:', loginErr);
    }
  }

  if (!user || !user.email) {
    throw new Error('You must be signed in to change password. Please log in first.');
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    try {
      await reauthenticateWithCredential(user, credential);
    } catch (reauthErr: any) {
      if (reauthErr.code === 'auth/wrong-password' || reauthErr.code === 'auth/invalid-credential') {
        throw new Error('Current password is incorrect. Please check and try again.');
      }
      throw reauthErr;
    }

    await updatePassword(user, newPassword);

    const userRef = doc(db, 'users', user.uid);
    await setDoc(userRef, {
      hasPassword: true,
      authProvider: 'both',
      updatedAt: serverTimestamp()
    }, { merge: true });

    try {
      const raw = localStorage.getItem('ennvo_last_active_user_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify({ ...parsed, hasPassword: true, authProvider: 'both' }));
      }
    } catch (e) {}
  } catch (error: any) {
    if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
      throw new Error('Current password is incorrect. Please try again or click "Forgot password".');
    }
    if (error.code === 'auth/requires-recent-login') {
      throw new Error('For security, please log out and log back in to change your password.');
    }
    throw new Error(error.message || 'Failed to change password');
  }
};

export const logout = async () => {
  try {
    localStorage.removeItem('ennvo_last_active_user_v1');
  } catch (e) {}
  return signOut(auth);
};

export const updateUserProfile = async (userId: string, data: Partial<User>) => {
  try {
    const userRef = doc(db, 'users', userId);
    const payload: Partial<User> & { updatedAt: any } = {
      ...data,
      updatedAt: serverTimestamp()
    };
    if (data.location !== undefined || data.locationCoords !== undefined) {
      const resolved = resolveLocationMeta(data.location || '', data.locationCoords ?? null);
      if (resolved.location) payload.location = resolved.location;
      if (resolved.locationCity) payload.locationCity = data.locationCity || resolved.locationCity;
      if (resolved.locationCountry) payload.locationCountry = data.locationCountry || resolved.locationCountry;
      if (data.locationCoords !== undefined || resolved.locationCoords) {
        payload.locationCoords = data.locationCoords ?? resolved.locationCoords;
      }
      payload.locationUpdatedAt = serverTimestamp();
    }
    await setDoc(userRef, payload, { merge: true });

    // Batch update posts authored by this user asynchronously in background so profile save is instant
    if (data.name || data.avatar || data.username) {
      (async () => {
        try {
          const postsQuery = query(collection(db, 'posts'), where('authorId', '==', userId));
          const postsSnap = await getDocs(postsQuery);
          const updatePromises = postsSnap.docs.map(postDoc => {
            const updatePayload: any = {};
            if (data.name) updatePayload.authorName = data.name;
            if (data.avatar) updatePayload.authorAvatar = data.avatar;
            if (data.username) updatePayload.authorUsername = data.username;
            return updateDoc(doc(db, 'posts', postDoc.id), updatePayload);
          });
          await Promise.all(updatePromises);
        } catch (err) {
          console.warn('Post sync after profile update notice:', err);
        }
      })();
    }

    const updatedSnap = await getDoc(userRef);
    const updatedUser = { uid: updatedSnap.id, ...updatedSnap.data() } as User;
    try {
      localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(updatedUser));
    } catch (e) {}
    return updatedUser;
  } catch (error: any) {
    throw new Error(error.message);
  }
};

export const onAuthChange = (callback: (user: User | null) => void) => {
  let userUnsub: (() => void) | null = null;
  const authUnsub = onAuthStateChanged(auth, (firebaseUser) => {
    if (userUnsub) {
      userUnsub();
      userUnsub = null;
    }
    if (firebaseUser && !firebaseUser.isAnonymous) {
      let activeUid = firebaseUser.uid;
      try {
        const raw = localStorage.getItem('ennvo_last_active_user_v1');
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved?.uid && saved.name && saved.name !== 'User') {
            activeUid = saved.uid;
          }
        }
      } catch (e) {}

      const docRef = doc(db, 'users', activeUid);
      userUnsub = onSnapshot(docRef, async (docSnap) => {
        if (docSnap.exists()) {
          const uData = docSnap.data() as User;
          try {
            localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(uData));
          } catch (e) {}
          callback(uData);
        } else if (activeUid !== firebaseUser.uid) {
          // If switched account doc doesn't exist, fallback to firebaseUser
          const fallbackRef = doc(db, 'users', firebaseUser.uid);
          const fbSnap = await getDoc(fallbackRef);
          if (fbSnap.exists()) {
            const fbData = fbSnap.data() as User;
            localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(fbData));
            callback(fbData);
          }
        } else {
          // Real authenticated user without doc (e.g. fresh Google signin)
          const fallbackUser: User = {
            uid: firebaseUser.uid,
            name: firebaseUser.displayName || 'User',
            username: firebaseUser.email?.split('@')[0] || `user_${firebaseUser.uid.substring(0, 5)}`,
            email: firebaseUser.email || '',
            avatar: firebaseUser.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(firebaseUser.displayName || 'User')}&background=5633D8&color=fff`,
            bio: '',
            followersCount: 0,
            followingCount: 0,
            postsCount: 0,
            createdAt: serverTimestamp() as any,
          };
          try {
            await setDoc(docRef, fallbackUser, { merge: true });
            localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(fallbackUser));
          } catch (e) {
            console.warn('Auto-create user doc notice:', e);
          }
          callback(fallbackUser);
        }
      }, (err) => {
        console.warn('User listener error:', err);
        try {
          const raw = localStorage.getItem('ennvo_last_active_user_v1');
          if (raw) {
            const saved = JSON.parse(raw);
            if (saved?.uid && saved.name !== 'User') callback(saved);
          }
        } catch (e) {}
      });
    } else {
      // Anonymous user or signed out - check if a real user profile was previously active and still exists
      try {
        const raw = localStorage.getItem('ennvo_last_active_user_v1');
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved && saved.uid && saved.name && saved.name !== 'User') {
            const userDocRef = doc(db, 'users', saved.uid);
            userUnsub = onSnapshot(userDocRef, (snap) => {
              if (snap.exists()) {
                const liveData = snap.data() as User;
                localStorage.setItem('ennvo_last_active_user_v1', JSON.stringify(liveData));
                callback(liveData);
              } else {
                try {
                  localStorage.removeItem('ennvo_last_active_user_v1');
                } catch {}
                callback(null);
              }
            }, () => {
              try {
                localStorage.removeItem('ennvo_last_active_user_v1');
              } catch {}
              callback(null);
            });
            return;
          }
        }
      } catch (e) {}
      callback(null);
    }
  });

  return () => {
    if (userUnsub) userUnsub();
    authUnsub();
  };
};

export const searchUsers = async (searchTerm: string): Promise<User[]> => {
  if (!searchTerm.trim()) return [];
  const qStr = searchTerm.toLowerCase();
  const usersRef = collection(db, 'users');
  const q = query(usersRef, where('username', '>=', qStr), where('username', '<=', qStr + '\uf8ff'), limit(10));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => doc.data() as User);
};

export const ensureFirebaseAuth = async (): Promise<string> => {
  if (auth.currentUser?.uid) {
    return auth.currentUser.uid;
  }
  try {
    const anon = await signInAnonymously(auth);
    return anon.user.uid;
  } catch (e) {
    console.warn('Anonymous auth fallback notice:', e);
    return auth.currentUser?.uid || 'guest_user';
  }
};
