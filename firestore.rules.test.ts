/**
 * Security Rule Verification Specification (Dirty Dozen Adversarial Suite)
 * Run with Firebase Emulator + @firebase/rules-unit-testing when testing locally.
 */
export interface AdversarialPayloadCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialPayloadCase[] = [
  {
    id: 1,
    name: 'Cross-user PII profile read',
    operation: 'get',
    path: '/users/userA',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Blanket users collection enumeration',
    operation: 'list',
    path: '/users',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Owner spoofing on project create',
    operation: 'create',
    path: '/users/userA/projects/proj_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'proj_1', ownerId: 'userB', name: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on project update',
    operation: 'update',
    path: '/users/userA/projects/proj_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { name: 'Valid Name', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified email user write attempt',
    operation: 'create',
    path: '/users/userA/projects/proj_2',
    auth: { uid: 'userA', email_verified: false },
    payload: { id: 'proj_2', ownerId: 'userA', name: 'Unverified' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Document ID path poisoning',
    operation: 'create',
    path: '/users/userA/projects/invalid$id!spaces',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'invalid$id!spaces', ownerId: 'userA', name: 'Bad ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Oversized name string resource exhaustion',
    operation: 'create',
    path: '/users/userA/projects/proj_3',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'proj_3', ownerId: 'userA', name: 'A'.repeat(400) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable createdAt mutation on update',
    operation: 'update',
    path: '/users/userA/projects/proj_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client-forged timestamp on create',
    operation: 'create',
    path: '/users/userA/presets/preset_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'preset_1', ownerId: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Orphaned project write without parent profile',
    operation: 'create',
    path: '/users/ghostUser/projects/proj_orphan',
    auth: { uid: 'ghostUser', email_verified: true },
    payload: { id: 'proj_orphan', ownerId: 'ghostUser', name: 'Orphan' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value poisoning on allowed update field favorite',
    operation: 'update',
    path: '/users/userA/projects/proj_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { favorite: 'true-string-not-bool' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Write to unmapped catch-all path',
    operation: 'create',
    path: '/admins/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { role: 'superadmin' },
    expected: 'PERMISSION_DENIED',
  },
];
