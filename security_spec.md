# ASCII Studio Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/users/{userId}` document and every sub-document under `/users/{userId}/projects/{projectId}` and `/users/{userId}/presets/{presetId}` is readable and writable exclusively by the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Parent Existence (Master Gate)**: A project or custom preset cannot be created under `/users/{userId}` unless the parent `/users/{userId}` profile document exists.
3. **Immutable Identity & Timestamps**: `uid`, `ownerId`, `id`, and `createdAt` can never be mutated after creation. `createdAt` and `updatedAt` must strictly equal `request.time`.
4. **No Shadow Fields or Oversized Payloads**: Every write is guarded by `hasAll` / `hasOnly` (create) and `affectedKeys().hasOnly(...)` (update), plus `.size()` caps on every string field and regex validation on every path/document ID.
5. **No Blanket Reads**: Listing `/users` is permanently denied; listing projects or presets requires `isOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Cross-User Profile Read**: User B attempts `get` on `/users/userA`. -> MUST DENY.
2. **Blanket User Enumeration**: User A attempts `list` on `/users`. -> MUST DENY.
3. **Owner Spoofing on Project Create**: User A creates `/users/userA/projects/p1` with `ownerId: "userB"`. -> MUST DENY.
4. **Shadow Field Injection**: User A creates or updates a project with an extra `isAdmin: true` or `quotaTier: "unlimited"` field. -> MUST DENY.
5. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a project. -> MUST DENY.
6. **ID Poisoning**: User A writes to `/users/userA/projects/bad$id..with..spaces` or a 200-char ID. -> MUST DENY.
7. **Oversized String DoW**: User A sets `name` to a 500-char string or `thumbnailDataUrl` > 250,000 bytes. -> MUST DENY.
8. **Immutable Field Tampering**: User A updates `ownerId`, `id`, or `createdAt` on an existing project. -> MUST DENY.
9. **Client Timestamp Forgery**: User A supplies a backdated client timestamp for `createdAt` or `updatedAt` instead of `serverTimestamp()`. -> MUST DENY.
10. **Orphan Subcollection Create**: User A attempts to create `/users/userA/projects/p1` before `/users/userA` exists. -> MUST DENY.
11. **Value Poisoning on Allowed Update Field**: User A updates allowed key `favorite` with a string `"yes"` instead of boolean. -> MUST DENY.
12. **Unprotected Catch-All Collection Write**: User A attempts to write to `/public_gallery/doc1` or `/admins/userA`. -> MUST DENY.
