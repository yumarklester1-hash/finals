# Dental App

A mobile application developed as a final project for Mobile Programming using React Native and Expo.

## Technologies Used
- React Native
- Expo
- JavaScript
- Supabase Auth and Postgres

## Supabase setup

1. Copy `.env.example` to `.env.local` and fill in the project's URL and publishable key from Supabase **Project Settings → API**. Never put a `service_role` key in the app.
2. In the Supabase SQL Editor, run [`supabase/migrations/20261122152000_initial_schema.sql`](./supabase/migrations/20261122152000_initial_schema.sql) if you have not already applied it.
3. Run [`supabase/migrations/20261123003000_profile_photo_storage.sql`](./supabase/migrations/20261123003000_profile_photo_storage.sql) to add private profile-photo storage. Existing on-device photos are not uploaded automatically; each user must choose their photo again to share it.
4. Run [`supabase/migrations/20261123005000_doctor_profile_photos.sql`](./supabase/migrations/20261123005000_doctor_profile_photos.sql) so patients can see doctor profile photos when choosing a dentist.
5. Run [`supabase/migrations/20261126070000_admin_and_live_appointments.sql`](./supabase/migrations/20261126070000_admin_and_live_appointments.sql) to enable the in-app clinic dashboard, secure administrator permissions, and appointment change notifications.
6. Run [`supabase/migrations/20261127080000_security_controls.sql`](./supabase/migrations/20261127080000_security_controls.sql) to enable staff roles, audit logs, security events, and backup metadata.
7. Run [`supabase/migrations/20261127100000_login_lockout_alerts.sql`](./supabase/migrations/20261127100000_login_lockout_alerts.sql) to enable private, rate-limited login-lockout event ingestion.
8. Run [`supabase/migrations/20261214120000_admin_appointment_restore.sql`](./supabase/migrations/20261214120000_admin_appointment_restore.sql) to enable administrator appointment deletion and audited appointment restore.
9. Run [`supabase/migrations/20261214130000_restore_appointment_statuses.sql`](./supabase/migrations/20261214130000_restore_appointment_statuses.sql) to let the admin-only restore operation reinstate the backup's appointment state. Normal appointment status transitions remain enforced outside that restore operation.
10. In Supabase **Authentication → Providers**, enable email/password sign-in. Email confirmation may remain enabled; new patients will be prompted to confirm before signing in.
11. In Supabase **Authentication → URL Configuration**, add `dental-app://login` and `dental-app://reset-password` to the allowed redirect URLs for email confirmation and password resets.
12. Install the Supabase CLI in the project, sign in, link the project, and deploy the secure server functions:

   ```sh
   npm install --save-dev supabase
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase functions deploy create-doctor-account
   npx supabase functions deploy reset-doctor-password
   npx supabase functions deploy report-login-lockout
   ```

   The functions use Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY`; never add that key to the app or commit it. The public lockout-report function stores only a keyed source hash for rate limiting and accepts at most 20 reports per source per hour. Administrators can create doctor accounts and reset a selected doctor's password in the app's **Dentists** section. Both actions generate a unique eight-character temporary password shown once to the administrator. The app does not force a password change at first login; have the doctor change it immediately. Existing doctor accounts remain available.

   To provision the clinic's first administrator, create a regular account for that person, then run this one-time statement in the Supabase SQL Editor (replace the email):

   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'clinic-admin@example.com';
   ```

   Administrator access is intentionally not self-service: only the initial account needs this one-time database step. After that, clinic staff can review all bookings, change appointment statuses, create doctor accounts, reset doctor passwords, update dentist specialties, and manage dentist profile photos in the app. Patient registration remains available through the normal sign-up flow.
13. Restart Expo after setting environment variables: `npx expo start -c`.

For local development, set `EXPO_PUBLIC_DEMO_FIELD_ENCRYPTION_KEY` in `.env.local` to a random value of at least 32 characters. Use the same value in every client build that must read these records. For EAS builds, also define `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `EXPO_PUBLIC_DEMO_FIELD_ENCRYPTION_KEY` in the EAS environment used by the build. The `EXPO_PUBLIC_` key is bundled in the client and is demo-level obfuscation, not a production secret. Do not include `.env.local` in a source ZIP or Drive submission. Backup passphrases use SHA-256 derivation, which does not slow offline guessing; choose a high-entropy passphrase and use only synthetic data.

The client-side login lockout is not a production brute-force defense; configure Supabase Auth rate limits and CAPTCHA. Admin MFA and server-side AAL2 enforcement are not implemented in the app; do not use this configuration for real patient data.

The app stores authentication, appointments, and profile photos in Supabase; row-level security limits patients to their own appointments and photos, doctors to appointments and photos for their assigned patients, and administrators to clinic operations. Appointment changes synchronize live between signed-in users; appointment lists can also be refreshed by pulling down. A saved light/dark appearance toggle is available from the dashboard or profile. The existing on-device accounts and appointments are not imported: users need to register again.

## PIT final demo handoff

For the submission, include this README, the completed Security Pack, source code, and a recorded demo in the group's shared Drive folder. Use the filenames specified by the instructor. Use a throwaway Supabase project with synthetic records and disposable accounts. The folder link exposes any credentials in the README; restrict sharing to the instructor if permitted, and disable/delete demo accounts after grading. Never use production credentials or patient records. Exclude `.env.local` from the ZIP and Drive folder. Track all exported `.enc` copies and destroy them when the retention policy permits, especially if they contain data later erased from the live database.

Before recording, confirm that all Supabase migrations and Edge Functions above are deployed and that the admin, staff/doctor, and patient demo accounts work. The current lockout is device-local. Appointment notes are AES-encrypted in the database with a demo key bundled in the client; the admin can restore appointments from an encrypted backup, but profiles are not restored. See the readiness checklist in [`SECURITY_PACK.md`](./SECURITY_PACK.md).