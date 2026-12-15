import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User as UserIcon,
  Moon,
  KeyRound,
  HardDrive,
  Save,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import { Modal } from '../../components/ui/Modal';

export const SettingsPage: React.FC = () => {
  const { user, updateUser, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  // Profile fields
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [profileLoading, setProfileLoading] = useState(false);

  // Preferences fields
  const [themePref, setThemePref] = useState<'light' | 'dark' | 'system'>(
    user?.theme_preference || 'system'
  );
  const [defaultLang, setDefaultLang] = useState(user?.default_language || 'auto');
  const [defaultModel, setDefaultModel] = useState(user?.default_model || 'tiny');
  const [prefLoading, setPrefLoading] = useState(false);

  // Password fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Modals
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
  const [deleteAllLoading, setDeleteAllLoading] = useState(false);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteAccountLoading, setDeleteAccountLoading] = useState(false);

  const handleDeleteAllProjects = async () => {
    setDeleteAllLoading(true);
    try {
      await api.delete('/transcriptions/all');
      toast.success('All saved transcription projects and files have been deleted.');
      setShowDeleteAllModal(false);
    } catch {
      toast.error('Failed to delete transcription projects.');
    } finally {
      setDeleteAllLoading(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast.error('Full name cannot be blank.');
      return;
    }
    setProfileLoading(true);
    try {
      const res = await api.patch('/auth/me', { full_name: fullName.trim() });
      updateUser({ full_name: res.data.full_name });
      toast.success('Profile name updated successfully.');
    } catch {
      toast.error('Failed to update profile.');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleUpdatePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrefLoading(true);
    try {
      const res = await api.patch('/auth/me', {
        theme_preference: themePref,
        default_language: defaultLang,
        default_model: defaultModel,
      });
      updateUser({
        theme_preference: res.data.theme_preference,
        default_language: res.data.default_language,
        default_model: res.data.default_model,
      });

      // Apply theme
      if (themePref === 'dark') {
        document.documentElement.classList.add('dark');
      } else if (themePref === 'light') {
        document.documentElement.classList.remove('dark');
      } else {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (prefersDark) document.documentElement.classList.add('dark');
        else document.documentElement.classList.remove('dark');
      }

      toast.success('Preferences saved successfully.');
    } catch {
      toast.error('Failed to save preferences.');
    } finally {
      setPrefLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error('New passwords do not match.');
      return;
    }
    setPasswordLoading(true);
    try {
      await api.post('/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      toast.success('Password changed successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to change password.');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteAccountLoading(true);
    try {
      await api.delete('/auth/account');
      toast.success('Your account and all associated projects have been permanently deleted.');
      await logout();
      navigate('/');
    } catch {
      toast.error('Failed to delete account.');
      setDeleteAccountLoading(false);
      setShowDeleteAccountModal(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Account Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Manage your personal details, transcription defaults, and security credentials.
        </p>
      </div>

      {/* Profile Section */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          <UserIcon className="w-4 h-4 text-blue-600" />
          <span>Profile Details</span>
        </div>

        <form onSubmit={handleUpdateProfile} className="space-y-4 max-w-md">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Email Address (Read-only)
            </label>
            <input
              type="email"
              disabled
              value={user?.email || ''}
              className="mt-1.5 w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 text-slate-500 text-sm cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Display Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1.5 w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={profileLoading}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm transition-all disabled:opacity-50 flex items-center gap-2"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{profileLoading ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </form>
      </div>

      {/* Preferences Section */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          <Moon className="w-4 h-4 text-blue-600" />
          <span>System & Transcription Preferences</span>
        </div>

        <form onSubmit={handleUpdatePreferences} className="space-y-5 max-w-md">
          {/* Theme Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Color Theme
            </label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(['light', 'dark', 'system'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setThemePref(t)}
                  className={`py-2 px-3 rounded-xl border text-xs font-medium capitalize transition-all ${
                    themePref === t
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/20'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Default Language */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Default Spoken Language
            </label>
            <select
              value={defaultLang}
              onChange={(e) => setDefaultLang(e.target.value)}
              className="mt-1.5 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="auto">Auto-Detect Language</option>
              <option value="en">English</option>
              <option value="es">Spanish</option>
              <option value="fr">French</option>
              <option value="de">German</option>
              <option value="hi">Hindi</option>
              <option value="zh">Chinese</option>
              <option value="ja">Japanese</option>
              <option value="pt">Portuguese</option>
              <option value="ar">Arabic</option>
            </select>
          </div>

          {/* Default Model */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Default Transcription Model
            </label>
            <select
              value={defaultModel}
              onChange={(e) => setDefaultModel(e.target.value)}
              className="mt-1.5 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="tiny">Fast (Tiny) — Recommended</option>
              <option value="base">Balanced (Base)</option>
              <option value="small">High Accuracy (Small)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={prefLoading}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm transition-all disabled:opacity-50 flex items-center gap-2"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{prefLoading ? 'Saving...' : 'Save Preferences'}</span>
          </button>
        </form>
      </div>

      {/* Security & Password Section */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          <KeyRound className="w-4 h-4 text-blue-600" />
          <span>Change Password</span>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1.5 w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              New Password
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="mt-1.5 w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="mt-1.5 w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={passwordLoading}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm transition-all disabled:opacity-50 flex items-center gap-2"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{passwordLoading ? 'Updating...' : 'Update Password'}</span>
          </button>
        </form>
      </div>

      {/* Storage, Privacy & Danger Zone */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          <HardDrive className="w-4 h-4 text-blue-600" />
          <span>Storage & Privacy Policy</span>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-2 max-w-2xl leading-relaxed">
          <p>
            <strong>Local Processing:</strong> Speech recognition runs locally via faster-whisper neural models.
            Audio recordings and transcripts are stored securely in your private SQLite database and local uploads directory.
          </p>
          <p>
            Deleting a transcription project completely deletes the database record and removes the underlying audio file from disk.
          </p>
        </div>

        {/* Danger Zone */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <h4 className="text-xs font-semibold text-rose-600 uppercase tracking-wider">
            Danger Zone
          </h4>

          {/* Delete All Projects */}
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-950/60 bg-rose-50/50 dark:bg-rose-950/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                Delete All Transcription Projects
              </p>
              <p className="text-[11px] text-rose-700 dark:text-rose-400">
                Remove all your recorded transcripts and audio files while keeping your account active.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeleteAllModal(true)}
              className="px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/40 rounded-xl transition-colors flex-shrink-0"
            >
              Delete All Projects
            </button>
          </div>

          {/* Delete Account */}
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-950/60 bg-rose-50/50 dark:bg-rose-950/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                Delete Account
              </p>
              <p className="text-[11px] text-rose-700 dark:text-rose-400">
                Permanently delete your account, saved transcription history, and stored audio files.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeleteAccountModal(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors flex-shrink-0"
            >
              Delete Account
            </button>
          </div>
        </div>
      </div>

      {/* Delete All Projects Modal */}
      <Modal
        isOpen={showDeleteAllModal}
        onClose={() => setShowDeleteAllModal(false)}
        onConfirm={handleDeleteAllProjects}
        title="Delete All Projects?"
        description="Are you sure you want to delete all saved transcription projects and audio files? Your account will remain active, but past records will be permanently removed."
        confirmText="Yes, Delete All Projects"
        variant="danger"
        loading={deleteAllLoading}
      />

      {/* Delete Account Modal */}
      <Modal
        isOpen={showDeleteAccountModal}
        onClose={() => setShowDeleteAccountModal(false)}
        onConfirm={handleDeleteAccount}
        title="Delete Your Account?"
        description="Are you completely sure? This will permanently delete your account, all projects, transcripts, and audio recordings. This action cannot be undone."
        confirmText="Yes, Permanently Delete My Account"
        variant="danger"
        loading={deleteAccountLoading}
      />
    </div>
  );
};
