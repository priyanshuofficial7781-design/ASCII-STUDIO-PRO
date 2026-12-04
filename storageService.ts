import type { Project, UserPreferences } from '../types/models';
import { DEFAULT_USER_PREFERENCES } from '../constants/presets';
import {
  db,
  handleFirestoreError,
  OperationType,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  getDocs,
  deleteDoc,
  serverTimestamp,
} from './firebase';

const LOCAL_PROJECTS_KEY = 'ascii_studio_local_projects';
const LOCAL_PREFS_KEY = 'ascii_studio_preferences';

export function loadLocalProjects(): Project[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_PROJECTS_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as Project[];
  } catch {
    return [];
  }
}

export function saveLocalProjects(projects: Project[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects));
  } catch (e) {
    console.warn('Local storage quota reached while saving projects:', e);
  }
}

export function loadLocalPreferences(): UserPreferences {
  if (typeof localStorage === 'undefined') return DEFAULT_USER_PREFERENCES;
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return DEFAULT_USER_PREFERENCES;
    return { ...DEFAULT_USER_PREFERENCES, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_USER_PREFERENCES;
  }
}

export function saveLocalPreferences(prefs: UserPreferences): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

function formatTimestamp(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function fetchCloudProjects(uid: string): Promise<Project[]> {
  const path = `users/${uid}/projects`;
  try {
    const snap = await getDocs(collection(db, path));
    const localMap = new Map(loadLocalProjects().map((p) => [p.id, p]));
    const list: Project[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const localMatch = localMap.get(data.id);
      list.push({
        id: data.id,
        ownerId: data.ownerId,
        name: data.name,
        createdAt: formatTimestamp(data.createdAt),
        updatedAt: formatTimestamp(data.updatedAt),
        favorite: Boolean(data.favorite),
        syncedToCloud: true,
        sourceImageDataUrl: localMatch?.sourceImageDataUrl || data.thumbnailDataUrl || '',
        thumbnailDataUrl: data.thumbnailDataUrl || '',
        presetId: data.presetId ?? null,
        imageMetadata: data.imageMetadata,
        editorSettings: data.editorSettings,
        animationSettings: data.animationSettings,
      });
    });
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function saveCloudProject(uid: string, project: Project): Promise<void> {
  const path = `users/${uid}/projects/${project.id}`;
  try {
    const ref = doc(db, path);
    const existing = await getDoc(ref);
    const safeName = (project.name || 'Untitled Artwork').slice(0, 120);
    const safeThumb =
      project.thumbnailDataUrl && project.thumbnailDataUrl.length <= 240000
        ? project.thumbnailDataUrl
        : '';

    const payload: Record<string, unknown> = {
      id: project.id,
      ownerId: uid,
      name: safeName,
      favorite: Boolean(project.favorite),
      thumbnailDataUrl: safeThumb,
      presetId: project.presetId ?? null,
      imageMetadata: project.imageMetadata,
      editorSettings: project.editorSettings,
      animationSettings: project.animationSettings,
      updatedAt: serverTimestamp(),
    };

    if (existing.exists()) {
      payload.createdAt = existing.data().createdAt;
      await setDoc(ref, payload);
    } else {
      payload.createdAt = serverTimestamp();
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function ensureCloudUserProfile(
  uid: string,
  email: string,
  displayName: string,
  preferences: UserPreferences
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, path);
    const snap = await getDoc(ref);
    const safeEmail = (email || '').slice(0, 254);
    const safeName = (displayName || safeEmail.split('@')[0] || 'Creator').slice(0, 100);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        email: safeEmail,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        preferences,
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        preferences,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
