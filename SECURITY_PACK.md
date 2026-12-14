# Dental App Security Pack

## PIT demo readiness

Use this checklist to describe and demonstrate the current implementation accurately. Do not present a partial control as complete.

| Required feature | Current evidence | Readiness / limitation |
|---|---|---|
| Secure login | Sign in with a demo account; Supabase Auth stores password hashes rather than plaintext passwords. | Ready after Supabase is configured. Show the hash field only in a controlled Supabase admin view; never show or share a real password. |
| Password rules and lockout | Enter a weak password on registration or password change, then make five failed login attempts on one device. | Password rules work. Lockout is device-local and keyed by email, not enforced server-side; demonstrate on the same device. |
| Roles (RBAC) | Sign in as an admin and a doctor/staff account; try opening the admin Security Center as staff. | Ready after roles and RLS migrations are applied. |
| Audit log | Open Security Center and show login, appointment creation/update, deletion, and restore entries with timestamps. | These actions are recorded through the audit RPC; deletion and restore require both appointment-restore migrations. |
| Intrusion alert | Trigger five failed attempts and refresh the admin Security Center. | Requires the security migrations and `report-login-lockout` Edge Function. Alerts are client-reported and rate-limited, not independently verified by the server. |
| Encryption | Create an appointment with notes, then show the ciphertext in `appointments.notes` in Supabase and the readable notes in the app. | AES-CBC with a random IV and HMAC integrity check encrypts appointment notes. The demo key is bundled in the client and is extractable; this is a demonstration control, not production key management. |
| Backup and restore | Create an encrypted backup, delete an appointment, show its audit entry, then restore and show it reappearing. | Admin restore upserts appointments by ID and logs the restore. Profiles are not restored by this feature. |
| Input validation | Try `' OR 1=1 --` in the login email or a form field and show validation/error handling without a crash. | Supabase client requests use parameterized APIs; this is not executed as SQL. |

### Demo setup and run order

Before recording or presenting:

- Apply all migrations listed in the README and deploy all three Edge Functions.
- Prepare disposable patient, staff/doctor, and admin accounts; verify each role and the admin Security Center in advance.
- Use synthetic records only. Do not show actual patient information, production credentials, service-role keys, or recovery codes.
- Keep the required feature order. Allocate about one minute per feature, with the opening/client introduction and closing extras taking the remaining time. Keep the recording under 12 minutes.
- Set the same random 32-character-or-longer `EXPO_PUBLIC_DEMO_FIELD_ENCRYPTION_KEY` in every client build; it is embedded in the app and is demo-only.
- For the restore demo, create the backup after adding the appointment, delete that appointment from the admin dashboard, then restore the file from Security Center. The restore only covers appointments.

## Part 1 - Security Features

### 1. Secure login
- Supabase Auth stores passwords using its server-side salted password hashing and handles password verification.
- The app never stores plaintext passwords.
- Supabase sessions persist in AsyncStorage; this app does not encrypt that local storage. Use a platform secure-storage adapter before handling real patient data.
- Password recovery is implemented with a one-time recovery link and session. Email delivery and the generated callback URL must be configured in Supabase Auth; verify this flow in both Expo Go and the installed app before treating it as operational.

### 2. Password rules and lockout
- Registration, profile password changes, and recovery require at least 8 characters, one letter, and one number.
- Temporary doctor-account passwords are randomly generated with eight characters and mixed character classes.
- The app shows the temporary password once to the administrator but does not force a password change at first sign-in; the administrator must instruct the doctor to change it immediately.
- Five failed sign-ins for the same email trigger a 15-minute lockout stored on that device; this is not a server-enforced authentication lock.
- A security event is recorded when server-supported reporting is available.
- For production, configure Supabase Auth rate limits and CAPTCHA in addition to the client-side control.

### 3. Roles
- `patient`: register, book appointments, view owned appointments, and manage their profile.
- `doctor`/`staff`: use the clinic-team dashboard to manage assigned appointments.
- `admin`: manage clinic appointments and dentist accounts, review security logs, and create encrypted backups.
- Initial administrator creation is deliberately database-controlled.

### 4. Audit log
- Login, appointment creation, appointment updates, appointment deletion, and appointment restore are logged through `record_audit_event`.
- `audit_logs` stores actor, role, action, resource, result, details, and time.
- Only administrators can read audit logs, and no authenticated update/delete policies are defined. The delete and restore RPCs write their audit records in the same database transaction as the data change.
- The log is append-only by policy, not tamper-proof: authenticated clients can call `record_audit_event` with arbitrary action/details attributed to themselves, so some entries may be forged. Restrict direct event creation and move critical audit generation server-side before production.

### 5. Intrusion alert
- The app enforces a device-local lockout after five failed attempts and submits a client-reported event through a public Supabase Edge Function.
- Supabase Auth rate limits and CAPTCHA are the required production-side protections; they are not configured by this app.
- The function uses a server-only service key, stores a keyed hash of the source address for throttling, and limits stored reports to 20 per source per hour.
- The administrator Security Center displays accepted lockout events; raw source addresses and submitted emails are not stored.
- A report is an alert for investigation, not proof: the server cannot independently verify failed password attempts handled by Supabase Auth.
- Apply the security migrations and deploy `report-login-lockout` before relying on alerts.

### 6. Encryption
- Exported clinic backups use AES-CBC with PKCS7 padding and a random 128-bit IV. Separate SHA-256-derived keys encrypt and authenticate the payload with HMAC-SHA256; verification and restore reject a modified file or wrong passphrase before using its contents.
- HMAC detects modification but does not slow offline guessing of a weak passphrase. The current SHA-256 derivation is not a production-grade password-based key derivation function; use a high-entropy passphrase and adopt PBKDF2 or another suitable KDF before production.
- The backup passphrase is not stored in the app or database.
- Appointment `notes` are encrypted before being written to Supabase, using AES-CBC with a random IV and an HMAC integrity tag. Existing plaintext notes remain readable for backwards compatibility.
- The client-side field key protects notes from someone who has only a database dump, provided the app bundle is not also exposed. It does not protect against someone who can inspect the app bundle or use an authorized client.
- `EXPO_PUBLIC_DEMO_FIELD_ENCRYPTION_KEY` is bundled in every client build so clients can decrypt the field. Anyone who extracts the app can recover this demo key; use server-side key management for production or real health data.
- Supabase HTTPS/TLS protects data in transit; hosted Postgres provides storage protection.

### 7. Backup and restore
- The Admin Security Center exports profile records and appointments as an encrypted file; profile image files and security/audit logs are not included.
- The app computes a SHA-256 checksum and submits backup metadata to Supabase; the backup itself is authenticated with HMAC-SHA256.
- **Verify encrypted backup** checks the HMAC, passphrase, and supported format, then displays profile and appointment counts without changing app data.
- **Restore appointments from backup** upserts appointment records by ID through an admin-only database function and writes an audit event. It does not restore profiles, profile images, security events, or audit logs.
- Matching IDs are overwritten with the backup snapshot, so newer edits are lost. Restore deliberately reinstates the backup's status inside its admin-only operation; ordinary status transitions remain restricted. If a referenced patient/doctor account no longer exists, the foreign-key error aborts the restore transaction.
- Only authenticated version-2 backups created by the current app can be verified/restored. Re-create older backups before using this flow.
- A backup may retain data after a patient erasure request. Track every exported/shared copy, limit access, and destroy copies according to the clinic's retention policy; re-apply approved erasures after restore.
- The export is a demo convenience, not a substitute for Supabase/Postgres backups and point-in-time recovery.

### 8. Input validation and SQL injection
- Supabase client queries use parameterized APIs.
- Screens validate email, phone, name, password, and required selections.
- Edge functions validate JSON types and lengths and use generated UUID checks.
- Row-level security, database constraints, and triggers protect server-side operations.

## Part 2 - Security Pack

### 1. System and assets

| Asset | Classification | Security need |
|---|---|---|
| Patient and staff profiles | Personal/confidential | Integrity, limited access |
| Appointment records | Confidential | Access control, auditability |
| Login credentials | Highly sensitive | Hashing, lockout, recovery |
| Profile photos | Sensitive | Private storage, row-level authorization, and one-hour signed URLs |
| Audit/security logs | Restricted | Admin read-only; append-only by policy, but authenticated clients can submit forged entries |
| Backup files | Highly sensitive | AES encryption and passphrase protection |
| Supabase service role key | Secret | Server/CI only, never client-side |

### 2. Threats and vulnerabilities

| Threat | Vulnerability | Control |
|---|---|---|
| Password guessing | Weak credentials or repeated attempts | Strong rules and device-local 15-minute lockout |
| Unauthorized role access | Broken authorization | Supabase RLS and role checks |
| SQL injection | Unsafe dynamic queries | Parameterized Supabase queries |
| Account takeover | Stolen password/link | Email recovery, HTTPS, password updates |
| Data leakage | Misconfigured storage or API | Private buckets and JWT/RLS |
| Insider misuse | Excessive privileges | Separate admin/staff/patient roles |
| Backup disclosure or tampering | Stolen file, weak passphrase, or modified ciphertext | AES export, passphrase, and HMAC-SHA256 verification |

### 3. Security policy and RA 10173

- Collect only data needed to register, schedule, and manage dental appointments.
- Treat health information as sensitive personal information and apply heightened access, retention, and disclosure safeguards.
- Designate a Data Protection Officer (DPO), publish the DPO contact, and maintain required privacy documentation and registrations.
- Treat the clinic as the personal information controller and Supabase as a personal information processor when it processes data on the clinic's behalf; document applicable processor and cross-border safeguards.
- Complete a Privacy Impact Assessment before a real-data deployment. The clinic/DPO must set retention periods; the app does not automatically purge records.
- Provide an actual privacy notice and explicit health-data consent before collecting real patient data; the current registration checkbox is not a substitute for that review.
- Route access, correction, and erasure requests through the DPO; the app has no request-submission workflow. Re-apply approved erasures after restore and control retained backup copies.
- If a breach meets the applicable notification criteria, notify the National Privacy Commission and affected data subjects within 72 hours, as required by the applicable rules.
- Use role-based access and privacy by design; retain records only for documented legal or operational purposes.
- Apply privacy principles, security safeguards, data-subject rights, transparency, and accountability consistent with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173).

### 4. Risk assessment

| Risk | Likelihood | Impact | Rating | Treatment |
|---|---|---|---|---|
| Admin account compromise | Medium | Critical | High | Require Supabase MFA and server-side AAL2 enforcement before production; neither is currently enforced by this app |
| Patient appointment alteration | Medium | High | High | RLS, transition checks, status audit log |
| Supabase misconfiguration | Low-Medium | Critical | High | Environment review, migration review, key separation |
| Lost or stolen backup | Low-Medium | High | High | Encrypted export, strong passphrase, restricted sharing |
| Mistaken or malicious appointment deletion/restore | Medium | High | High | Confirmation, atomic audit logging, least privilege, and re-apply approved erasure requests after restore |
| Extraction of bundled field key | High | High | High | Demo data only; move key handling server-side before real patient data |
| Lost or stolen phone with active session | Medium | High | High | Revoke sessions, require device lock, and use encrypted platform storage before production |
| Lockout bypass by clearing app data | Medium | Medium | Medium | Document device-local limitation; rely on hosted authentication protections for production |

### 5. Incident response and contingency

1. Detect: review security-events and audit logs.
2. Contain: disable/ban the account in Supabase Dashboard → Authentication → Users, rotate credentials, and revoke Supabase sessions.
3. Eradicate: remove unauthorized role/data changes and patch the cause.
4. Recover: restore appointments from a verified encrypted app backup; recover profiles and other data through Supabase/PITR or the approved account-provisioning process.
5. Notify: inform clinic management and affected users when required.
6. Document: record timeline, evidence, decisions, and remediation.
7. Contingency: maintain two authorized administrators, export encrypted backups, and retain Supabase recovery procedures.

### 6. Implementation plan

| Phase | Work | Status |
|---|---|---|
| 1 | Configure Supabase Auth and RLS | Implemented |
| 2 | Add password validation and lockout | Password rules and device-local lockout implemented; server-enforced lockout remains |
| 3 | Add admin/staff/patient roles | Implemented |
| 4 | Add audit and security-event tables | Implemented migration |
| 5 | Add Security Center, AES field encryption, and backup restore | Encrypted appointment notes and admin appointment restore implemented for demonstration; client key is extractable and profiles are not restored |
| 6 | Enable migrations and configure the demo encryption key | Deployment step |
| 7 | Test role boundaries and injection payloads | Manual demo-environment tests passed on 2026-12-14; see the test record below |
| 8 | Train clinic staff and document incidents | Operational step |

### Verification record

| Test | Expected result | Result |
|---|---|---|
| Expo web export | App bundles successfully with configured favicon | Passed after restoring `assets/favicon.png` |
| Backup/field crypto smoke test | Round-trip succeeds; incorrect passphrase and tampered backup/field are rejected | Passed locally |
| Patient and admin directly insert, update, or delete `audit_logs` | Direct writes are denied; application audit RPCs still record login, create, update, and delete events | Passed: all direct mutations denied with PostgreSQL `42501`; RPC-created events appeared in Security Center |
| Patient A reads Patient B appointments | Row-level security denies access; only Patient A's bookings appear in the UI | Passed: RLS simulation returned 0 other-patient rows; UI showed only Patient A's booking |
| Staff opens Security Center | Navigation hides the option and direct route access is redirected or denied | Passed: option hidden for staff; direct route access redirected or denied |
| Restore appointments in pending, confirmed, completed, and cancelled states | All statuses restore accurately; notes remain encrypted in Supabase | Passed: 24 appointments restored across all four statuses; `appointments.notes` remained `dental-aes:v1:...` ciphertext and an audit entry was logged |
| Restore a pending snapshot over a completed appointment | Admin restore reinstates the snapshot's pending status | Passed: `admin_restore_appointments` returned `restored=1`; resulting status was `pending` |
| Patient or admin directly changes completed to pending | Normal status-transition validation blocks the invalid transition | Passed: patient received `Patients may only cancel pending or confirmed appointments`; admin received `Invalid appointment status transition`; status remained unchanged |
| Patient sets `app.restore_appointments = 'on'` and changes completed to pending | Restore-specific bypass remains unavailable to non-admin callers | Passed: `validate_appointment_update` rejected the update; status remained `completed` |
| Patient calls appointment delete or restore RPCs directly | Admin-only authorization denies both calls | Passed: delete and restore returned their administrator-only authorization errors |
| Restore references a deleted/non-existent patient or doctor | Foreign-key failure rolls back the entire restore | Passed: rejected by `appointments_patient_id_fkey`; no partial restore |
| Restore malformed appointment data or an invalid status | Validation fails before any partial write | Passed: rejected by `appointments_status_check` and invalid UUID parsing |
| Restore a tampered `.enc` file through the app | HMAC verification rejects it before any database write | Passed: app reported `Backup passphrase is incorrect or the file has been modified.` |
| Enter SQL injection payloads in login and appointment notes | Login validation rejects invalid input; notes are treated as literal text | Passed: login returned `Enter a valid email`; notes were stored/displayed literally without query execution |
| Register with a weak password | Password policy rejects it with a clear message | Passed: Sign Up blocked `password` with `Include at least one number` |
| Trigger five failed logins | Account is temporarily locked and a `login_lockout` alert appears in Security Center | Passed: app reported a lock after five failures and logged a `HIGH` `login_lockout` event |
