import React, { useState, useEffect } from 'react';
import { useAuth, AuthProvider } from './context/AuthContext';
import { LandingPage } from './components/LandingPage';
import { UploadStudio } from './components/UploadStudio';
import { ProfessionalEditor } from './components/ProfessionalEditor';
import { MyProjects } from './components/MyProjects';
import { AccountSettings } from './components/AccountSettings';
import { AuthModal } from './components/AuthModal';
import type { AppView, Project } from './types/models';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

function AppContent() {
  const { activeProject, setActiveProject, errorModal, setErrorModal, successToast } = useAuth();
  const [currentView, setCurrentView] = useState<AppView>(() => {
    return activeProject ? 'editor' : 'landing';
  });
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup' | null>(null);

  // Sync view when activeProject changes or resets
  useEffect(() => {
    if (activeProject && currentView === 'landing') {
      setCurrentView('editor');
    }
  }, [activeProject]);

  return (
    <div className="min-h-screen font-sans selection:bg-blue-500/30 selection:text-blue-200">
      {/* Success Toast */}
      {successToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-2xl bg-emerald-600 text-white px-5 py-3 shadow-2xl animate-bounce">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span className="text-sm font-semibold">{successToast}</span>
        </div>
      )}

      {/* Error Modal */}
      {errorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-fadeIn">
          <div className="w-full max-w-md rounded-3xl glass-panel p-8 shadow-2xl border border-rose-500/30 text-center relative">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Notice</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-6 leading-relaxed">
              {errorModal}
            </p>
            <button
              onClick={() => setErrorModal(null)}
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-lg hover:bg-blue-700 transition"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
        />
      )}

      {/* Main View Router */}
      {currentView === 'landing' && (
        <LandingPage
          onStart={() => {
            if (activeProject) setCurrentView('editor');
            else setCurrentView('upload');
          }}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
        />
      )}

      {currentView === 'upload' && (
        <UploadStudio
          onProceed={() => setCurrentView('editor')}
          onCancel={() => {
            if (activeProject) setCurrentView('editor');
            else setCurrentView('landing');
          }}
        />
      )}

      {currentView === 'editor' && (
        <ProfessionalEditor
          onBackToLanding={() => setCurrentView('landing')}
          onOpenUpload={() => setCurrentView('upload')}
          onOpenProjects={() => setCurrentView('projects')}
          onOpenPresets={() => setCurrentView('editor')}
          onOpenAccount={() => setCurrentView('account')}
        />
      )}

      {currentView === 'projects' && (
        <MyProjects
          onOpenEditor={(project) => {
            setActiveProject(project);
            setCurrentView('editor');
          }}
          onOpenUpload={() => setCurrentView('upload')}
          onBack={() => {
            if (activeProject) setCurrentView('editor');
            else setCurrentView('landing');
          }}
        />
      )}

      {currentView === 'account' && (
        <AccountSettings
          onBack={() => {
            if (activeProject) setCurrentView('editor');
            else setCurrentView('landing');
          }}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
