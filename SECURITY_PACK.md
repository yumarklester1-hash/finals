# Dental App Security Pack

## PIT demo readiness

Use this checklist to describe and demonstrate the current implementation accurately. Do not present a partial control as complete.

| Required feature | Current evidence | Readiness / limitation |
|---|---|---|
| Secure login | Sign in with a demo account; Supabase Auth stores password hashes rather than plaintext passwords. | Ready after Supabase is configured. Show the hash field only in a controlled Supabase admin view; never show or share a real password. |
| Password rules and lockout | Enter a weak password on registration or password change, then make five failed login attempts on one device. | Password rules work. Lockout is device-local and keyed by email, not enforced server-side; demonstrate on the same device. |
| Roles (RBAC) | Sign in as an admin and a doctor/staff account; try opening the admin Security Center as staff. | Ready after roles and RLS migrations are applied. |
| Audit log | Open Security Center and show successful login, appointment creation, and appointment update entries with timestamps. | These actions are logged. There is no appointment-delete feature/event to demonstrate. |
| Intrusion alert | Trigger five failed attempts and refresh the admin Security Center. | Requires the security migrations and `report-login-lockout` Edge Function. Alerts are client-reported and rate-limited, not independently verified by the server. |
| Encryption | Create an encrypted backup and verify it with the passphrase. | **Partial:** AES is used for exported backup files only. Sensitive database fields are not encrypted with application-level AES, so this does not meet a requirement to show encrypted fields in the database. |
| Backup and restore | Create a backup, then verify the encrypted file and record counts. | **Partial:** the app verifies/decrypts a backup preview but does not restore records. Supabase administrator backup/PITR is a separate recovery process and is not the requested in-app restore demonstration. |
| Input validation | Try `' OR 1=1 --` in the login email or a form field and show validation/error handling without a crash. | Supabase client requests use parameterized APIs; this is not executed as SQL. |

### Demo setup and run order

Before recording or presenting:

- Apply all migrations listed in the README and deploy all three Edge Functions.
- Prepare disposable patient, staff/doctor, and admin accounts; verify each role and the admin Security Center in advance.
- Use synthetic records only. Do not show actual patient information, production credentials, service-role keys, or recovery codes.
- Keep the required feature order. Allocate about one minute per feature, with the opening/client introduction and closing extras taking the remaining time. Keep the recording under 12 minutes.
- For the backup item, clearly label the current app action as **verification/preview**, not restore. Do not claim that database fields are AES encrypted.

## Part 1 - Security Features

### 1. Secure login
- Supabase Auth stores passwords using its server-side salted password hashing and handles password verification.
- The app never stores plaintext passwords.
- Authentication tokens are stored through Supabase's authenticated AsyncStorage session.
- Password recovery is implemented with a one-time recovery link and session. Email delivery and the generated callback URL must be configured in Supabase Auth; verify this flow in both Expo Go and the installed app before treating it as operational.

### 2. Password rules and lockout
- Registration, profile password changes, and recovery require at least 8 characters, one letter, and one number.
- Temporary doctor-account passwords are randomly generated with eight characters and mixed character classes.
- Five failed sign-ins for the same email trigger a 15-minute lockout stored on that device; this is not a server-enforced authentication lock.
- A security event is recorded when server-supported reporting is available.

### 3. Roles
- `patient`: register, book appointments, view owned appointments, and manage their profile.
- `doctor`/`staff`: use the clinic-team dashboard to manage assigned appointments.
- `admin`: manage clinic appointments and dentist accounts, review security logs, and create encrypted backups.
- Initial administrator creation is deliberately database-controlled.

### 4. Audit log
- Login, appointment creation, and appointment updates are logged through `record_audit_event`.
- `audit_logs` stores actor, role, action, resource, result, details, and time.
- Only administrators can read audit logs.

### 5. Intrusion alert
- The app enforces a device-local lockout after five failed attempts and submits a client-reported event through a public Supabase Edge Function.
- The function uses a server-only service key, stores a keyed hash of the source address for throttling, and limits stored reports to 20 per source per hour.
- The administrator Security Center displays accepted lockout events; raw source addresses and submitted emails are not stored.
- A report is an alert for investigation, not proof: the server cannot independently verify failed password attempts handled by Supabase Auth.
- Apply the security migrations and deploy `report-login-lockout` before relying on alerts.

### 6. Encryption
- Exported clinic backups use AES-CBC with PKCS7 padding.
- Each backup uses a random 128-bit IV and a SHA-256-derived key.
- The current passphrase derivation is a basic project implementation, not a production-grade password-based key derivation function; strengthen it before production use.
- The backup passphrase is not stored in the app or database.
- Supabase HTTPS/TLS protects data in transit; hosted Postgres provides storage protection.
- Application-level AES encryption is not applied to sensitive profile or appointment columns in the database. Do not describe those database fields as AES-encrypted.

### 7. Backup and restore
- The Admin Security Center exports profile records and appointments as an encrypted file; profile image files and security/audit logs are not included.
- The app computes a SHA-256 checksum and submits backup metadata to Supabase.
- **Verify encrypted backup** checks the passphrase and supported format, then displays profile and appointment counts. It does not restore application data.
- Actual disaster recovery is performed through the Supabase/Postgres backup and point-in-time recovery service.
- The in-app flow does not yet satisfy a demo requiring a record to be changed/deleted and then restored from the exported file.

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
| Profile photos | Sensitive | Private storage and signed access |
| Audit/security logs | Restricted | Tamper detection and admin read-only |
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
| Backup disclosure | Unencrypted exports or weak passphrases | AES export, passphrase protection, and checksum |

### 3. Security policy and RA 10173

- Collect only data needed to register, schedule, and manage dental appointments.
- Restrict personal data to authorized roles.
- Obtain appropriate consent for collection and display of profile and appointment data.
- Support accuracy, correction, and authorized deletion.
- Notify users of privacy and security practices.
- Retain audit and business records only for legitimate operational requirements.
- Report suspected breaches promptly and contain unauthorized access.
- Apply privacy principles, security safeguards, data-subject rights, transparency, and accountability consistent with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173).

### 4. Risk assessment

| Risk | Likelihood | Impact | Rating | Treatment |
|---|---|---|---|---|
| Admin account compromise | Medium | Critical | High | MFA through hosted identity controls if enabled, least privilege, audit review |
| Patient appointment alteration | Medium | High | High | RLS, transition checks, status audit log |
| Supabase misconfiguration | Low-Medium | Critical | High | Environment review, migration review, key separation |
| Lost or stolen backup | Low-Medium | High | High | Encrypted export, strong passphrase, restricted sharing |
| Mobile account lockout abuse | Medium | Medium | Medium | Device-local per-email 15-minute lockout and client-reported security alert |

### 5. Incident response and contingency

1. Detect: review security-events and audit logs.
2. Contain: lock/disable account, rotate credentials, revoke Supabase sessions.
3. Eradicate: remove unauthorized role/data changes and patch the cause.
4. Recover: restore approved state from Supabase/PITR or encrypted backup.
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
| 5 | Add Security Center and AES backup | Security Center and encrypted export/verification implemented; database-field AES and in-app restore remain |
| 6 | Enable migration and production environment controls | Deployment step |
| 7 | Test role boundaries and injection payloads | Required verification |
| 8 | Train clinic staff and document incidents | Operational step |
