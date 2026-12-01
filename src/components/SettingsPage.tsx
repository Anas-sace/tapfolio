import React, { useState } from 'react';
import {
  KeyRound,
  LogOut,
  Save,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { processCompactAsset } from '../lib/imageUtils';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { useToast } from './ui/Toast';

export function SettingsPage() {
  const {
    user,
    profile,
    saveProfileChanges,
    changeUserPassword,
    logout,
    deleteAccount,
  } = useAuth();
  const { notify } = useToast();

  const [fullName, setFullName] = useState(profile?.fullName || user?.displayName || '');
  const [email, setEmail] = useState(profile?.email || user?.email || '');
  const [profilePhoto, setProfilePhoto] = useState(profile?.profilePhoto || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const hasPasswordProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'password')
  );

  const handlePhotoUpload = async (file: File) => {
    try {
      const dataUrl = await processCompactAsset(file, 360, 180000);
      setProfilePhoto(dataUrl);
    } catch (err) {
      notify('Could not process photo', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      notify('Full name is required', { variant: 'error' });
      return;
    }
    setSavingProfile(true);
    try {
      await saveProfileChanges({
        fullName: fullName.trim(),
        email: email.trim(),
        profilePhoto,
      });
      notify('Profile updated', { variant: 'success' });
    } catch (err) {
      notify('Could not update profile', {
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      notify('Password must be at least 6 characters', { variant: 'error' });
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('Passwords do not match', { variant: 'error' });
      return;
    }
    setSavingPassword(true);
    try {
      await changeUserPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      notify('Password updated successfully', { variant: 'success' });
    } catch (err) {
      notify('Password update failed', {
        description:
          err instanceof Error
            ? err.message
            : 'For security, please sign out and sign in again before changing your password.',
        variant: 'error',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
      notify('Account and all saved cards deleted', { variant: 'success' });
    } catch (err) {
      notify('Could not delete account', {
        description:
          err instanceof Error
            ? err.message
            : 'Please re-authenticate and try again.',
        variant: 'error',
      });
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#202234] tracking-tight">Settings</h1>
        <p className="text-sm text-[#5B607A] mt-0.5">
          Manage your Tapfolio profile, credentials, and account preferences.
        </p>
      </div>

      {/* Profile Management */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-[#E6E8F0] rounded-2xl p-6 space-y-5"
      >
        <h2 className="text-base font-bold text-[#202234]">Profile Details</h2>

        <div className="flex flex-wrap items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#F4F5FA] border border-[#E2E5F0] overflow-hidden flex items-center justify-center shrink-0">
            {profilePhoto ? (
              <img
                src={profilePhoto}
                alt={fullName}
                className="w-full h-full object-cover"
              />
            ) : (
              <UserIcon className="w-7 h-7 text-[#5B607A]" />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E2E5F0] bg-white hover:bg-[#F8F9FC] text-xs font-semibold cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Change Photo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handlePhotoUpload(file);
                }}
              />
            </label>
            {profilePhoto && (
              <Button variant="ghost" size="sm" onClick={() => setProfilePhoto('')}>
                Remove
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#202234] mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={120}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#202234] mb-1.5">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={160}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" variant="primary" size="md" disabled={savingProfile}>
            <Save className="w-4 h-4" />
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </Button>
        </div>
      </form>

      {/* Password Management */}
      <div className="bg-white border border-[#E6E8F0] rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-4 h-4 text-[#6558D9]" />
          <h2 className="text-base font-bold text-[#202234]">Password & Security</h2>
        </div>

        {hasPasswordProvider ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#202234] mb-1.5">
                  New Password
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202234] mb-1.5">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="outline" size="md" disabled={savingPassword}>
                {savingPassword ? 'Updating...' : 'Update Password'}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-[#5B607A]">
            You are signed in with Google. Manage your password and two-factor authentication through your Google Account settings.
          </p>
        )}
      </div>

      {/* Session & Account Removal */}
      <div className="bg-white border border-[#E6E8F0] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#202234]">Account Actions</h2>
          <p className="text-xs text-[#5B607A] mt-0.5">
            Tapfolio is completely free—no subscriptions or hidden limits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="md" onClick={() => void logout()}>
            <LogOut className="w-4 h-4" />
            Log Out
          </Button>
          <Button variant="danger" size="md" onClick={() => setShowDeleteConfirm(true)}>
            <Trash2 className="w-4 h-4" />
            Delete Account
          </Button>
        </div>
      </div>

      <Dialog
        open={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        title="Delete Tapfolio Account"
        description="This permanently deletes your profile, all digital business cards, QR links, and your saved wallet. This action cannot be undone."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="md" onClick={() => setShowDeleteConfirm(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="md"
            onClick={() => void handleDeleteAccount()}
            disabled={deleting}
          >
            {deleting ? 'Deleting...' : 'Permanently Delete'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
