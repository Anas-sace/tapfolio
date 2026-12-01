import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateEmail,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { deleteAllUserData, ensureUserProfile, getUserProfile, updateUserProfileData } from '../lib/cardService';
import type { UserProfile } from '../types/tapfolio';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<{ needsVerification: boolean }>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  saveProfileChanges: (data: { fullName: string; email: string; profilePhoto: string }) => Promise<void>;
  changeUserPassword: (newPassword: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadOrCreateProfile = useCallback(async (u: User) => {
    try {
      const existing = await getUserProfile(u.uid);
      if (existing) {
        setProfile(existing);
      } else if (u.emailVerified) {
        const created = await ensureUserProfile(u);
        setProfile(created);
      } else {
        setProfile({
          uid: u.uid,
          fullName: u.displayName || u.email?.split('@')[0] || 'Tapfolio User',
          email: u.email || '',
          profilePhoto: '',
        });
      }
    } catch (err) {
      console.error('Error loading user profile:', err);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await loadOrCreateProfile(firebaseUser);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [loadOrCreateProfile]);

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    await ensureUserProfile(cred.user);
    await loadOrCreateProfile(cred.user);
  }, [loadOrCreateProfile]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (cred.user.emailVerified) {
        await ensureUserProfile(cred.user);
      }
      await loadOrCreateProfile(cred.user);
    },
    [loadOrCreateProfile]
  );

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: name.trim() });
      if (!cred.user.emailVerified) {
        await sendEmailVerification(cred.user);
        setProfile({
          uid: cred.user.uid,
          fullName: name.trim(),
          email: email.trim(),
          profilePhoto: '',
        });
        return { needsVerification: true };
      }
      await ensureUserProfile(cred.user, name.trim());
      await loadOrCreateProfile(cred.user);
      return { needsVerification: false };
    },
    [loadOrCreateProfile]
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    setUser(auth.currentUser);
    await loadOrCreateProfile(auth.currentUser);
  }, [loadOrCreateProfile]);

  const saveProfileChanges = useCallback(
    async (data: { fullName: string; email: string; profilePhoto: string }) => {
      if (!auth.currentUser) throw new Error('Not authenticated');
      await updateProfile(auth.currentUser, { displayName: data.fullName.trim() });
      if (data.email.trim() && data.email.trim() !== auth.currentUser.email) {
        await updateEmail(auth.currentUser, data.email.trim());
      }
      await ensureUserProfile(auth.currentUser, data.fullName.trim());
      await updateUserProfileData(auth.currentUser.uid, data);
      await loadOrCreateProfile(auth.currentUser);
    },
    [loadOrCreateProfile]
  );

  const changeUserPassword = useCallback(async (newPassword: string) => {
    if (!auth.currentUser) throw new Error('Not authenticated');
    await updatePassword(auth.currentUser, newPassword);
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Not authenticated');
    const uid = auth.currentUser.uid;
    await deleteAllUserData(uid);
    await deleteUser(auth.currentUser);
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        requestPasswordReset,
        logout,
        refreshProfile,
        saveProfileChanges,
        changeUserPassword,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
