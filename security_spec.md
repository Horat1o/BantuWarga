# BantuWarga Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` (containing `email`, `phoneNumber`, `medicalId`, and `whatsappContacts`) can ONLY be read or written by the authenticated owner (`request.auth.uid == userId` with verified email).
2. **Bounded Emergency Contacts & Circle Membership**: `whatsappContacts` is bounded to `<= 7`, `circles` per user to `<= 20`, and `memberIds` per circle to `<= 25`.
3. **Master Gate Membership**: Subcollections under `/circles/{circleId}` (`members`, `history`, `incidents`) verify parent circle membership via `get()` on `get`/`create`/`update` and evaluate bounded `circleMemberIds` on `list`.
4. **Immutable Ownership & Timestamps**: `ownerId`/`userId`/`createdAt` are immutable once created; `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Locking**: Once an incident, community alert, or `active_sos` beacon reaches `status == 'resolved'`, no subsequent update is permitted.
6. **Strict Invite Lookup**: `/circleInvites/{inviteCode}` permits `get` only by signed-in verified users and forbids `list` enumeration.
7. **Active SOS Medical Card Lifecycle**: `/active_sos/{sosId}` exposes `medicalCard` to verified users ONLY while `status == 'active'`; only the victim (`victimUserId == request.auth.uid`) may create, update live GPS/`medicalCard`, or resolve (`status = 'resolved'` and `medicalCard = null`).
8. **Self-Leave Circle Integrity**: A Circle member may remove only their own UID from `circles/{circleId}.memberIds` (with `memberIds.size() >= 1`, transferring `ownerId` to a remaining member if the leaving user was owner, or deleting the Circle when sole member/owner). An account with `circles.size() == 0` must hold `activeCircleId == ''` and `activeCircleName == ''`.

## 2. "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/{uid}` or `/active_sos/{sosId}`.
2. Cross-user `get` or `write` to `/users/{otherUid}` (PII leak attempt).
3. Creating `/users/{uid}` with `userId` mismatched from `request.auth.uid`.
4. Writing 8 `whatsappContacts` in `/users/{uid}` (exceeds max 7 bound).
5. Shadow update adding an unknown field `isAdmin: true` to `/users/{uid}`, `/circles/{cid}`, or `/active_sos/{sosId}`.
6. Spoofed timestamp (`createdAt` or `updatedAt` != `request.time`).
7. Non-member reading or writing `/circles/{cid}/members/{uid}`.
8. Member modifying another member's `/circles/{cid}/members/{otherUid}` location.
9. Unbounded `list` query on `/circleInvites`, or listing resolved `/active_sos` docs owned by another user.
10. Modifying an already `resolved` SOS incident (`/circles/{cid}/incidents/{iid}`) or `/active_sos/{sosId}`, or resolving without clearing `medicalCard = null`.
11. Injecting oversized string (>1KB) into document ID path parameter or `medicalCard` fields.
12. Creating `/communityAlerts/{aid}` or `/active_sos/{sosId}` with unverified email or mismatched `victimUserId`.
