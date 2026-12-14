# Dental App User Manual

## 1. Patient registration
1. Open the app and tap **Sign Up**.
2. Enter first name, last name, valid email, Philippine mobile number, and password.
3. Passwords require at least 8 characters, one letter, and one number.
4. Re-enter the password and accept the terms.
5. Tap **Create Account**.
6. If email confirmation is enabled, open the confirmation email and return to sign in.

The Terms/Privacy checkbox does not itself provide the clinic's approved privacy notice or specific health-data consent. Do not use real patient data until the DPO supplies and approves those materials.

## 2. Patient sign-in
1. Enter the registered email and password.
2. Tap **Log In**.
3. Five failed attempts on the same device temporarily lock that email for 15 minutes.

## 3. Recover a password
1. On the sign-in screen, tap **Forgot Password?**.
2. Enter the email address for the account and tap **Send reset link**.
3. Open the recovery link from the email.
4. Enter a new password with at least 8 characters, including a letter and a number, then confirm it.
5. Return to the app and sign in with the new password.

Password recovery requires Supabase Auth email delivery to be configured and the callback URL to be allow-listed. Expo Go and an installed APK use different callback URLs; test the flow in the environment you plan to use.

## 4. Book an appointment
1. From Patient Home, tap **Book an appointment**.
2. Choose a dentist, dental service, date, and available time.
3. Add optional notes.
4. Tap **Request appointment**.
5. Open the appointment details to verify the booking.

## 5. Find a dentist or service
1. From Patient Home, tap **Find a dentist**.
2. Search by dentist name or specialty.
3. Tap a dentist to open the booking form with that dentist selected.
4. Choose a service, date, and available time to complete the booking.
5. To book a specific service, open **My Appointments**, scroll to **Explore dental services**, and select a service.
6. On the service detail page, tap **Book this service**; the booking form will have that service selected.

## 6. Manage appointments
1. From Patient Home, tap **View** beside the appointment count to open **My Appointments**.
2. Search or filter by status.
3. Tap an appointment to view details.
4. Pending or confirmed appointments may be cancelled by the patient.

## 7. Manage profile
1. Open **Profile**.
2. Update personal details or select a profile photo.
3. Change the password using the current password and a new compliant password.
4. Tap **Save profile** or **Update password**.

## 8. Staff
1. Sign in with a staff/doctor account.
2. The clinic-team dashboard shows appointments assigned to that account; search or filter the list.
3. Confirm pending appointments or complete confirmed appointments.
4. Cancel an appointment when necessary.

## 9. Administrator
1. Sign in with an administrator account.
2. Review all clinic appointments.
3. Use the trash button beside an appointment to permanently delete it; confirm the prompt. The deletion is recorded in the audit log.
4. Create doctor accounts and reset doctor passwords.
5. Share temporary doctor passwords privately and have doctors change them immediately; the app does not force a change at first login.
6. Update dentist specialties and profile photos.
7. Open **Security Center** to review audit and intrusion events.

## 10. Encrypted backup
1. Open Admin Dashboard, then **Open Security Center**.
2. Enter a passphrase of at least 12 characters.
3. Tap **Create encrypted backup**.
4. Save or share the `.enc` file through the device sharing sheet.
5. Keep the passphrase separate from the backup file. The export contains profile records and appointments, not profile image files or security/audit logs. Version-2 backups include HMAC-SHA256 integrity protection; older backups must be recreated.

## 11. Verify a backup
1. Open Security Center.
2. Enter the original passphrase.
3. Tap **Verify encrypted backup**.
4. Select the `.enc` backup.
5. Confirm the HMAC/passphrase check succeeds and profile/appointment counts are displayed. Verification does not change app data.

## 12. Restore appointments
1. Open Security Center and enter the passphrase used to create the backup.
2. Tap **Restore appointments from backup** and select the `.enc` file.
3. Confirm the restore. Matching IDs are overwritten with the backup snapshot (newer changes are lost); missing appointment IDs are inserted. If a referenced patient/doctor account has been deleted, the entire restore fails and no rows are restored.
4. Check the admin dashboard and Security Center audit log for the restored appointments and restore event.
5. This app restore does not restore profiles, profile images, security events, or audit logs. Re-apply any approved patient erasure requests after restoring, and track/destroy all backup copies under the clinic's retention policy.
6. Use the Supabase administrator backup/PITR process for production database recovery.

Appointment notes are encrypted in Supabase using a demo key configured in the app environment. That key is bundled in the client and is not suitable for production data.

## 13. Privacy requests

Patients should contact the clinic's Data Protection Officer for access, correction, or deletion requests. The app does not provide a request-submission workflow; the clinic must publish the DPO's actual contact details and follow its approved privacy process. Profile erasure must be handled manually by the DPO through the approved Supabase administration process; the app only deletes appointments.
