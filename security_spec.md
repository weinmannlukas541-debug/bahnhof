# Station OS Security Specification (Phase 0)

## 1. Data Invariants
1. User PII (`users/{uid}`) is strictly readable only by the owning user or an Administrator (`isAdmin()`). Users cannot self-escalate `role` to `admin` or `staff` during creation or updates unless backed by a verified `roleGrants` document or bootstrap admin email (`weinmannlukas541@gmail.com` with `email_verified == true`).
2. `roleGrants` can only be read, created, updated, or deleted by `isAdmin()`.
3. Train schedules (`trains`), railway lines (`lines`), station config (`stationConfig`), announcements (`announcements`), and display profiles (`displays`) can only be mutated by `isAdmin()`. Public departure boards may read only non-PII published timetable, active line, active display, and published announcement data (`existing().published == true`, etc.), never PII or internal operational drafts.
4. Tickets (`tickets`), ticket templates (`ticketTemplates`), and printer profiles (`printers`) require `isStaffOrAdmin()`. Staff members cannot modify `soldByUid`, `createdAt`, or `priceCents` after ticket creation; only `status` (`cancelled`/`refunded`) and `reprintCount` may change via staff actions (or full control by `isAdmin()`).
5. `auditLogs` are append-only by `isStaffOrAdmin()` (`actorUid == request.auth.uid`, `createdAt == request.time`) and immutable (`update` and `delete` always denied).
6. Every document ID path variable is validated via `isValidId()`, every string field has bounded `.size()`, every array has bounded `.size()`, and every server timestamp uses `request.time`.

## 2. Adversarial "Dirty Dozen" Payloads Blocked by Rules
1. **Unverified Admin Email Spoof**: `auth.token.email == 'weinmannlukas541@gmail.com'` with `email_verified: false` attempting to write `trains` -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role on Signup**: New user creating `/users/{uid}` with `role: 'admin'` without matching `roleGrants` -> `PERMISSION_DENIED`.
3. **Role Escalation on Profile Update**: Staff user updating `/users/{uid}` `affectedKeys: ['role']` -> `PERMISSION_DENIED`.
4. **Shadow Ghost Field on Train Create**: Admin/attacker sending `{ ...validTrain, isSuperAdmin: true }` -> `PERMISSION_DENIED` (`hasOnly` check).
5. **1MB Resource Exhaustion String in ID**: Creating `/trains/<1500_char_id>` -> `PERMISSION_DENIED` (`isValidId` <= 128 chars & regex).
6. **PII Blanket Read**: Staff user calling `list` on `/users` -> `PERMISSION_DENIED` (`allow list: if isAdmin()`).
7. **Non-Staff Ticket Forgery**: User with `role: 'display'` creating `/tickets/{id}` -> `PERMISSION_DENIED`.
8. **Ticket Price Tampering After Sale**: Staff updating `priceCents` on an existing ticket -> `PERMISSION_DENIED` (`affectedKeys().hasOnly(['status', 'reprintCount', 'updatedAt'])`).
9. **Cancelled Ticket Re-Activation by Staff**: Staff changing a `cancelled` ticket back to `active` -> `PERMISSION_DENIED` (terminal state lock except `isAdmin()`).
10. **Fake Actor UID on Audit Log**: Staff creating `/auditLogs/{id}` with `actorUid: 'someone_else'` -> `PERMISSION_DENIED`.
11. **Audit Log Tampering / Deletion**: Any user attempting `update` or `delete` on `/auditLogs/{id}` -> `PERMISSION_DENIED`.
12. **Client Timestamp Spoofing**: Creating `/announcements/{id}` with `publishedAt` != `request.time` -> `PERMISSION_DENIED`.
