import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Settings, Sun, Moon, ShieldCheck, LogOut, User, HardDrive, ArrowRight, X } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AccountSettingsProps {
  onBack: () => void;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
}

export const AccountSettings: React.FC<AccountSettingsProps> = ({ onBack, onOpenAuth }) => {
  const { user, signOut, preferences, updatePreferences, projects } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090D] py-12 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Account & Settings
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Manage your profile, theme preferences, and cloud storage settings.
            </p>
          </div>
          <button
            onClick={onBack}
            className="rounded-xl glass-surface px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition"
          >
            Back
          </button>
        </div>

        <div className="space-y-6">
          {/* User Profile Card */}
          <div className="rounded-3xl glass-panel p-6 shadow-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-4 text-left">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-violet-600 flex items-center justify-center text-white font-bold text-2xl shadow-lg">
                {user?.displayName ? user.displayName.charAt(0).toUpperCase() : 'G'}
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {user?.displayName || 'Guest Creator'}
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">{user?.email}</p>
                <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" /> {user?.isGuest ? 'Guest Mode (Local Storage)' : 'Authenticated Cloud User'}
                </div>
              </div>
            </div>

            <div>
              {user?.isGuest ? (
                <button
                  onClick={() => onOpenAuth('signup')}
                  className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg hover:bg-blue-700 transition"
                >
                  Create Account / Sign In
                </button>
              ) : (
                <button
                  onClick={signOut}
                  className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/25 px-5 py-3 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition"
                >
                  <LogOut className="w-4 h-4" /> Sign Out
                </button>
              )}
            </div>
          </div>

          {/* Preferences Settings */}
          <div className="rounded-3xl glass-panel p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Appearance & Editor Preferences</h3>

            <div className="flex items-center justify-between py-3 border-b border-slate-200/80 dark:border-slate-800/80">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">Theme Appearance</div>
                <div className="text-xs text-slate-400">Select dark obsidian or crisp light studio theme.</div>
              </div>
              <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  onClick={() => updatePreferences({ theme: 'light' })}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    preferences.theme === 'light' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" /> Light
                </button>
                <button
                  onClick={() => updatePreferences({ theme: 'dark' })}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    preferences.theme === 'dark' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" /> Dark
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between py-3 border-b border-slate-200/80 dark:border-slate-800/80">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">Reduced Motion</div>
                <div className="text-xs text-slate-400">Respect system reduced-motion preferences in animations.</div>
              </div>
              <button
                onClick={() => updatePreferences({ reduceMotion: !preferences.reduceMotion })}
                className={`w-12 h-7 rounded-full transition relative p-1 ${
                  preferences.reduceMotion ? 'bg-blue-600' : 'bg-slate-700'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition transform ${
                    preferences.reduceMotion ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between py-3">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">PWA Installation</div>
                <div className="text-xs text-slate-400">Install ASCII Studio directly to your device desktop.</div>
              </div>
              <PWAInstallButton />
            </div>
          </div>

          {/* Cloud Storage Information */}
          <div className="rounded-3xl glass-panel p-6 shadow-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                <HardDrive className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white text-sm">Cloud Storage & Local Sync</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {projects.length} projects stored locally / synchronized with Firestore.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-emerald-500 font-semibold bg-emerald-500/10 px-3 py-1.5 rounded-full">
              Status: Operational
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
