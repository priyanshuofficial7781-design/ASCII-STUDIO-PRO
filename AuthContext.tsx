import React, { useState, useEffect, createContext, useContext } from 'react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
} from '../services/firebase';
import type { Project, UserPreferences, UserProfile } from '../types/models';
import {
  loadLocalProjects,
  saveLocalProjects,
  loadLocalPreferences,
  saveLocalPreferences,
  fetchCloudProjects,
  saveCloudProject,
  deleteCloudProject,
  ensureCloudUserProfile,
} from '../services/storageService';
import { SAMPLE_ARTWORKS, BUILT_IN_PRESETS, DEFAULT_EDITOR_SETTINGS, DEFAULT_ANIMATION_SETTINGS } from '../constants/presets';
import { loadImageElement, convertCanvasSync } from '../engine/asciiProcessor';

interface AuthContextType {
  user: { uid: string; email: string; displayName: string; isGuest: boolean } | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (e: string, p: string) => Promise<void>;
  signUpWithEmail: (e: string, p: string, name: string) => Promise<void>;
  resetPassword: (e: string) => Promise<void>;
  signOut: () => Promise<void>;
  continueAsGuest: () => void;
  projects: Project[];
  activeProject: Project | null;
  setActiveProject: (p: Project | null) => void;
  createProject: (
    name: string,
    sourceDataUrl: string,
    meta: Project['imageMetadata'],
    presetId?: string | null,
    editorOverrides?: Partial<Project['editorSettings']>
  ) => Promise<Project>;
  updateActiveProjectSettings: (editor: Partial<Project['editorSettings']>, anim?: Partial<Project['animationSettings']>) => void;
  saveCurrentProject: () => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => void;
  duplicateProject: (id: string) => void;
  renameProject: (id: string, name: string) => void;
  preferences: UserPreferences;
  updatePreferences: (p: Partial<UserPreferences>) => void;
  loadSampleArtwork: (sampleId: string) => Promise<void>;
  errorModal: string | null;
  setErrorModal: (msg: string | null) => void;
  successToast: string | null;
  showToast: (msg: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<any>(null);
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem('ascii_guest_mode') === 'true';
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [projects, setProjects] = useState<Project[]>(() => loadLocalProjects());
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadLocalPreferences());
  const [errorModal, setErrorModal] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3500);
  };

  // Sync theme to document HTML class
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveLocalPreferences(preferences);
  }, [preferences]);

  // Firebase auth state observer
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setIsGuestMode(false);
        localStorage.removeItem('ascii_guest_mode');
        try {
          await ensureCloudUserProfile(user.uid, user.email || '', user.displayName || 'Creator', preferences);
          const cloudList = await fetchCloudProjects(user.uid);
          const localList = loadLocalProjects();
          
          if (localList.length > 0 && cloudList.length === 0) {
            // Migrate guest projects to cloud upon registration
            for (const p of localList) {
              const migrated = { ...p, ownerId: user.uid, syncedToCloud: true };
              await saveCloudProject(user.uid, migrated);
            }
            const refreshed = await fetchCloudProjects(user.uid);
            setProjects(refreshed);
            saveLocalProjects(refreshed);
            showToast('Successfully migrated local projects to your cloud account.');
          } else if (cloudList.length > 0) {
            setProjects(cloudList);
            saveLocalProjects(cloudList);
          }
        } catch (err) {
          console.error('Failed to sync cloud projects:', err);
        }
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const currentUser = firebaseUser
    ? {
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Creator',
        isGuest: false,
      }
    : isGuestMode
    ? {
        uid: 'guest',
        email: 'guest@asciistudio.local',
        displayName: 'Guest Creator',
        isGuest: true,
      }
    : null;

  const continueAsGuest = () => {
    setIsGuestMode(true);
    localStorage.setItem('ascii_guest_mode', 'true');
    showToast('Entered Studio in Guest Mode.');
  };

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google successfully.');
    } catch (err: any) {
      setErrorModal(err?.message || 'Google sign-in failed.');
    }
  };

  const signInWithEmail = async (email: string, pass: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, pass);
      showToast('Signed in successfully.');
    } catch (err: any) {
      setErrorModal(err?.message || 'Email sign-in failed.');
    }
  };

  const signUpWithEmail = async (email: string, pass: string, name: string) => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      if (cred.user) {
        await updateProfile(cred.user, { displayName: name });
        await ensureCloudUserProfile(cred.user.uid, email, name, preferences);
      }
      showToast('Account created successfully.');
    } catch (err: any) {
      setErrorModal(err?.message || 'Registration failed.');
    }
  };

  const resetPassword = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
      showToast('Password reset email sent. Check your inbox.');
    } catch (err: any) {
      setErrorModal(err?.message || 'Failed to send password reset email.');
    }
  };

  const signOut = async () => {
    try {
      if (firebaseUser) {
        await fbSignOut(auth);
      }
      setIsGuestMode(false);
      localStorage.removeItem('ascii_guest_mode');
      setActiveProject(null);
      showToast('Signed out successfully.');
    } catch (err: any) {
      setErrorModal(err?.message || 'Sign out failed.');
    }
  };

  const createProject = async (
    name: string,
    sourceDataUrl: string,
    meta: Project['imageMetadata'],
    presetId?: string | null,
    editorOverrides?: Partial<Project['editorSettings']>
  ): Promise<Project> => {
    const ownerId = currentUser?.uid || 'guest';
    const id = 'proj_' + Math.random().toString(36).substring(2, 11);
    const now = new Date().toISOString();

    let editorSettings = { ...DEFAULT_EDITOR_SETTINGS };
    let animationSettings = { ...DEFAULT_ANIMATION_SETTINGS };

    if (presetId) {
      const found = BUILT_IN_PRESETS.find((p) => p.id === presetId);
      if (found) {
        editorSettings = { ...editorSettings, ...found.editorSettings };
        if (found.animationSettings) {
          animationSettings = { ...animationSettings, ...found.animationSettings };
        }
      }
    }

    if (editorOverrides) {
      editorSettings = { ...editorSettings, ...editorOverrides };
    }

    const newProj: Project = {
      id,
      ownerId,
      name: name || 'Untitled Artwork',
      createdAt: now,
      updatedAt: now,
      favorite: false,
      sourceImageDataUrl: sourceDataUrl,
      thumbnailDataUrl: '',
      imageMetadata: meta,
      editorSettings,
      animationSettings,
      presetId: presetId || null,
      syncedToCloud: !currentUser?.isGuest,
    };

    setProjects((prev) => {
      const updated = [newProj, ...prev];
      scheduleSaveLocalProjects(updated);
      return updated;
    });
    setActiveProject(newProj);

    if (currentUser && !currentUser.isGuest) {
      saveCloudProject(currentUser.uid, newProj).catch(console.error);
    }

    showToast(`Created project "${newProj.name}".`);
    return newProj;
  };

  const localSaveTimerRef = React.useRef<number | null>(null);

  const scheduleSaveLocalProjects = (list: Project[]) => {
    if (localSaveTimerRef.current !== null) {
      window.clearTimeout(localSaveTimerRef.current);
    }
    localSaveTimerRef.current = window.setTimeout(() => {
      saveLocalProjects(list);
      localSaveTimerRef.current = null;
    }, 450);
  };

  const updateActiveProjectSettings = (
    editor: Partial<Project['editorSettings']>,
    anim?: Partial<Project['animationSettings']>
  ) => {
    setActiveProject((prevActive) => {
      if (!prevActive) return prevActive;
      const hasEditorChanges = Object.keys(editor).length > 0;
      const nextEditor = hasEditorChanges
        ? { ...prevActive.editorSettings, ...editor }
        : prevActive.editorSettings;
      const nextAnim = anim
        ? { ...prevActive.animationSettings, ...anim }
        : prevActive.animationSettings;

      const updated: Project = {
        ...prevActive,
        updatedAt: new Date().toISOString(),
        editorSettings: nextEditor,
        animationSettings: nextAnim,
        syncedToCloud: currentUser && !currentUser.isGuest ? false : undefined,
      };

      setProjects((prevList) => {
        const list = prevList.map((p) => (p.id === updated.id ? updated : p));
        scheduleSaveLocalProjects(list);
        return list;
      });

      return updated;
    });
  };

  const saveCurrentProject = async () => {
    if (!activeProject) return;
    const now = new Date().toISOString();
    const updated = { ...activeProject, updatedAt: now, syncedToCloud: currentUser && !currentUser.isGuest ? true : false };
    setActiveProject(updated);
    const list = projects.map((p) => (p.id === updated.id ? updated : p));
    setProjects(list);
    saveLocalProjects(list);

    if (currentUser && !currentUser.isGuest) {
      try {
        await saveCloudProject(currentUser.uid, updated);
        showToast('Project synchronized to cloud successfully.');
      } catch (err: any) {
        setErrorModal('Failed to sync project to cloud: ' + err.message);
      }
    } else {
      showToast('Project saved locally.');
    }
  };

  const deleteProject = async (id: string) => {
    const list = projects.filter((p) => p.id !== id);
    setProjects(list);
    saveLocalProjects(list);
    if (activeProject?.id === id) {
      setActiveProject(null);
    }
    if (currentUser && !currentUser.isGuest) {
      deleteCloudProject(currentUser.uid, id).catch(console.error);
    }
    showToast('Project deleted.');
  };

  const toggleFavorite = (id: string) => {
    const list = projects.map((p) => (p.id === id ? { ...p, favorite: !p.favorite } : p));
    setProjects(list);
    saveLocalProjects(list);
    if (activeProject?.id === id) {
      setActiveProject({ ...activeProject, favorite: !activeProject.favorite });
    }
  };

  const duplicateProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    const dup: Project = {
      ...target,
      id: 'proj_' + Math.random().toString(36).substring(2, 11),
      name: `${target.name} (Copy)`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      favorite: false,
    };
    const list = [dup, ...projects];
    setProjects(list);
    saveLocalProjects(list);
    showToast(`Duplicated "${target.name}".`);
  };

  const renameProject = (id: string, name: string) => {
    const list = projects.map((p) => (p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p));
    setProjects(list);
    saveLocalProjects(list);
    if (activeProject?.id === id) {
      setActiveProject({ ...activeProject, name, updatedAt: new Date().toISOString() });
    }
  };

  const updatePreferences = (p: Partial<UserPreferences>) => {
    const next = { ...preferences, ...p };
    setPreferences(next);
    savePreferencesCloud(next);
  };

  const savePreferencesCloud = async (next: UserPreferences) => {
    if (currentUser && !currentUser.isGuest) {
      try {
        await ensureCloudUserProfile(currentUser.uid, currentUser.email, currentUser.displayName, next);
      } catch {
        // ignore
      }
    }
  };

  const loadSampleArtwork = async (sampleId: string) => {
    const sample = SAMPLE_ARTWORKS.find((s) => s.id === sampleId);
    if (!sample) return;
    try {
      const img = await loadImageElement(sample.imageUrl);
      const meta = {
        name: sample.title,
        mimeType: 'image/jpeg',
        sizeBytes: 120000,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        crop: {
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          rotation: 0 as const,
          flipX: false,
          flipY: false,
          aspectRatio: 'original' as const,
        },
      };
      await createProject(sample.title, sample.imageUrl, meta, sample.presetId);
    } catch (err: any) {
      setErrorModal('Failed to load sample artwork: ' + err.message);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user: currentUser,
        loading,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        signOut,
        continueAsGuest,
        projects,
        activeProject,
        setActiveProject,
        createProject,
        updateActiveProjectSettings,
        saveCurrentProject,
        deleteProject,
        toggleFavorite,
        duplicateProject,
        renameProject,
        preferences,
        updatePreferences,
        loadSampleArtwork,
        errorModal,
        setErrorModal,
        successToast,
        showToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
