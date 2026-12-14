# Dental App System Flowcharts

The system is split into task-based figures so each workflow can be read on its own. The steps reflect the app and its Supabase integration.

To render a figure, copy its complete Mermaid block into [Mermaid Live Editor](https://mermaid.live). Use the editor's export menu to save it as PNG or SVG. Keep each closing code fence on its own line.

## Figure 1. App opening and sign-in

```mermaid
flowchart LR
    Start([Open app]) --> LoadSession[[Check saved Supabase session]]
    LoadSession -.-> AuthStore[(Supabase Auth)]
    LoadSession --> HasSession{Session found?}
    HasSession -->|Yes| LoadProfile[[Load profile and appointments]]
    HasSession -->|No| Login[/Sign-in screen/]

    Login --> Credentials[/Enter email and password/]
    Credentials --> FieldsValid{Fields valid?}
    FieldsValid -->|No| FieldError[/Show field errors/]
    FieldError --> Login
    FieldsValid -->|Yes| CheckLockout[[Check this device's failed-attempt state]]
    CheckLockout --> IsLocked{Email temporarily locked?}
    IsLocked -->|Yes| LockedMessage[/Show remaining lockout time/]
    LockedMessage --> Login
    IsLocked -->|No| Authenticate[[Authenticate with Supabase]]
    Authenticate -.-> AuthStore
    Authenticate --> SignInValid{Credentials accepted?}
    SignInValid -->|No| RecordFailure[[Record failed attempt on device]]
    RecordFailure --> Threshold{Five failed attempts reached?}
    Threshold -->|No| CredentialError[/Show sign-in error and attempt count/]
    CredentialError --> Login
    Threshold -->|Yes| ApplyLockout{{Lock this email on this device for 15 minutes}}
    ApplyLockout --> ReportLockout[[Report lockout event]]
    ReportLockout -.-> SecurityEvents[(Security events)]
    ReportLockout --> Login
    SignInValid -->|Yes| ClearFailures[[Clear failed attempts and record login audit]]
    ClearFailures -.-> AuditLogs[(Audit logs)]
    ClearFailures --> LoadProfile

    LoadProfile -.-> Profiles[(Profiles and appointments)]
    LoadProfile --> Role{Account role?}
    Role -->|Patient| PatientHome[/Patient home/]
    Role -->|Doctor or staff| TeamHome[/Clinic-team dashboard/]
    Role -->|Administrator| AdminHome[/Admin dashboard/]
    PatientHome --> End([Ready])
    TeamHome --> End
    AdminHome --> End
```

The failed-attempt counter is stored on the device and keyed by email. A successful sign-in clears it. The lockout report is client-reported; it is not proof of an attack.

## Figure 2. Patient registration and password recovery

```mermaid
flowchart LR
    Start([Open account access]) --> Task{Choose a task}

    Task -->|Register| Registration[/Enter name, email, Philippine mobile, and passwords/]
    Registration --> AcceptTerms[/Accept terms and privacy policy/]
    AcceptTerms --> RegistrationValid{Details valid and passwords match?}
    RegistrationValid -->|No| RegistrationError[/Show validation errors/]
    RegistrationError --> Registration
    RegistrationValid -->|Yes| CreateAccount[[Create patient account in Supabase]]
    CreateAccount -.-> AuthStore[(Supabase Auth)]
    CreateAccount --> SessionCreated{Session returned?}
    SessionCreated -->|Yes| PatientHome[/Open patient home/]
    SessionCreated -->|No| ConfirmationEmail@{ shape: doc, label: "Email confirmation link" }
    ConfirmationEmail --> WaitForConfirmation@{ shape: delay, label: "Wait for email confirmation" }
    WaitForConfirmation --> ConfirmEmail[/Open confirmation link, then return to sign in/]
    PatientHome --> End([End])
    ConfirmEmail --> End

    Task -->|Recover password| ResetRequest[/Enter account email/]
    ResetRequest --> SendReset[[Request password reset from Supabase]]
    SendReset -.-> AuthStore
    SendReset --> ResetEmail@{ shape: doc, label: "Password reset email and link" }
    ResetEmail --> OpenRecovery[/Open recovery link/]
    OpenRecovery --> LinkValid{Recovery link valid?}
    LinkValid -->|No| RecoveryError[/Show link or session error/]
    RecoveryError --> Login[/Return to sign in/]
    LinkValid -->|Yes| NewPassword[/Enter and confirm a compliant password/]
    NewPassword --> PasswordValid{At least 8 characters, a letter, and a number?}
    PasswordValid -->|No| PasswordError[/Show password validation error/]
    PasswordError --> NewPassword
    PasswordValid -->|Yes| SavePassword[[Update password and sign out]]
    SavePassword -.-> AuthStore
    SavePassword --> Login
    Login --> End
```

Registration also requires first and last name, a valid email and Philippine mobile number, matching passwords, and acceptance of the terms. Email confirmation and password recovery require Supabase email delivery and the correct app callback URL to be configured.

## Figure 3. Patient dentist, service, and direct booking

```mermaid
flowchart LR
    Start([Patient home]) --> Route{How will you start booking?}

    Route -->|Book directly| DirectBooking[/Choose Book an appointment/]
    Route -->|Find a dentist| SearchDentist[/Search by dentist name or specialty/]
    SearchDentist --> FindDentists[[Search dentist directory]]
    FindDentists -.-> DentistData[(Dentist profiles)]
    FindDentists --> DentistResults[/Show matching dentists/]
    DentistResults --> SelectDentist[/Select a dentist/]
    SelectDentist --> DentistRoute((B))

    Route -->|Choose a service| MyAppointments[/Open My Appointments and explore services/]
    MyAppointments --> SelectService[/Select a dental service/]
    SelectService --> ServiceDetails[/Review service details/]
    ServiceDetails --> BookService[/Choose Book this service/]
    BookService --> ServiceRoute((B))

    DirectBooking --> BookingForm[/Choose dentist, service, date, time, and optional notes/]
    DentistRoute --> BookingForm
    ServiceRoute --> BookingForm
    BookingForm --> CheckBooking[[Check required selections and slot availability]]
    CheckBooking --> BookingValid{Dentist, service, date, and available time selected?}
    BookingValid -->|No| BookingError[/Show validation or unavailable-slot message/]
    BookingError --> BookingForm
    BookingValid -->|Yes| SaveAppointment[[Create pending appointment]]
    SaveAppointment -.-> AppointmentData[(Appointments)]
    SaveAppointment --> AuditAppointment[[Record appointment-creation audit event]]
    AuditAppointment -.-> AuditLogs[(Audit logs)]
    AuditAppointment --> Details[/Open appointment details/]
    Details --> End([End])
```

The dentist and service entry points preselect the chosen item in the booking form. Appointment time conflicts are checked again when the booking is saved.

## Figure 4. Patient and clinic-team appointment actions

```mermaid
flowchart LR
    Start([Open appointments]) --> Role{Account role?}
    Role -->|Patient| PatientList[/View own appointments and search or filter/]
    Role -->|Doctor or staff| TeamList[/View assigned appointments and search or filter/]
    Role -->|Administrator| AdminList[/Review all clinic appointments/]

    PatientList --> PatientSelect[/Open an appointment/]
    TeamList --> TeamSelect[/Open an assigned appointment/]
    AdminList --> AdminSelect[/Open an appointment/]
    PatientSelect --> Details((A))
    TeamSelect --> Details
    AdminSelect --> Details
    Details --> CurrentStatus{Which action is allowed for this status and role?}

    CurrentStatus -->|Patient, doctor, staff, or admin cancels pending or confirmed| Cancel[/Confirm cancellation/]
    CurrentStatus -->|Doctor, staff, or admin confirms pending| Confirm[Set status to confirmed]
    CurrentStatus -->|Doctor, staff, or admin completes confirmed| Complete[Set status to completed]
    CurrentStatus -->|No action available| ReadOnly[/View appointment details/]

    Cancel --> SaveStatus[[Save appointment status]]
    Confirm --> SaveStatus
    Complete --> SaveStatus
    SaveStatus -.-> AppointmentData[(Appointments)]
    SaveStatus --> AuditStatus[[Record appointment status audit event]]
    AuditStatus -.-> AuditLogs[(Audit logs)]
    AuditStatus --> Updated[/Show updated appointment/]
    ReadOnly --> End([End])
    Updated --> End
```

Clinic-team accounts see appointments assigned to them; administrators can review all appointments. Pending appointments can be confirmed or cancelled, confirmed appointments can be completed or cancelled, and terminal statuses cannot be changed.

## Figure 5. Administrator clinic and security management

```mermaid
flowchart LR
    Start([Administrator dashboard]) --> Choice{Choose an admin task}

    Choice -->|Create doctor account| DoctorDetails[/Enter doctor name, email, phone, and specialty/]
    DoctorDetails --> DoctorValid{Required details valid?}
    DoctorValid -->|No| DoctorError[/Show validation errors/]
    DoctorError --> DoctorDetails
    DoctorValid -->|Yes| CreateDoctor[[Create doctor account]]
    CreateDoctor -.-> AuthProfiles[(Auth accounts and profiles)]
    CreateDoctor --> TemporaryCredentials@{ shape: doc, label: "Show temporary login credentials" }
    TemporaryCredentials --> End([End])

    Choice -->|Manage dentist| ManageDentist{Choose profile change}
    ManageDentist -->|Update specialty| SaveSpecialty[[Save dentist profile]]
    ManageDentist -->|Update photo| UploadPhoto[[Upload photo and save profile path]]
    ManageDentist -->|Reset password| ResetDoctor[[Reset doctor password]]
    SaveSpecialty -.-> AuthProfiles
    UploadPhoto -.-> ProfilePhotos[(Profile photo storage)]
    UploadPhoto -.-> AuthProfiles
    ResetDoctor -.-> AuthProfiles
    SaveSpecialty --> End
    UploadPhoto --> End
    ResetDoctor --> TemporaryCredentials

    Choice -->|Review appointments| ReviewAppointments[/Search, filter, and open clinic appointments/]
    ReviewAppointments -.-> AppointmentData[(Appointments)]
    ReviewAppointments --> End

    Choice -->|Review security| SecurityCenter[[Open Security Center]]
    SecurityCenter --> LoadRecords[[Load recent audit logs and intrusion events]]
    LoadRecords -.-> AuditLogs[(Audit logs)]
    LoadRecords -.-> SecurityEvents[(Security events)]
    LoadRecords --> ReviewRecords[/Review event details/]
    ReviewRecords --> End
```

The Security Center displays recent audit and intrusion-event records. It also provides the separate backup and verification tasks in Figure 6.

## Figure 6. Encrypted backup and preview-only verification

```mermaid
flowchart LR
    Start([Open Security Center]) --> Task{Choose a backup task}

    Task -->|Create backup| CreatePassphrase[/Enter backup passphrase/]
    CreatePassphrase --> CreatePassphraseValid{At least 12 characters?}
    CreatePassphraseValid -->|No| PassphraseError[/Show passphrase requirement/]
    PassphraseError --> CreatePassphrase
    CreatePassphraseValid -->|Yes| GatherData{{Assemble profile and appointment backup package}}
    GatherData -.-> Profiles[(Profiles)]
    GatherData -.-> Appointments[(Appointments)]
    GatherData --> EncryptBackup[[Encrypt backup data]]
    EncryptBackup --> BackupFile@{ shape: doc, label: "Encrypted .enc backup file" }
    BackupFile --> HashBackup[[Compute SHA-256 and record backup metadata]]
    HashBackup -.-> BackupRecords[(Backup metadata)]
    HashBackup --> ShareBackup[/Save or share encrypted file/]
    ShareBackup --> Created([Backup created])

    Task -->|Verify backup| VerifyPassphrase[/Enter original passphrase and select backup file/]
    VerifyPassphrase --> ReadBackup[[Read and decrypt selected file]]
    ReadBackup --> BackupValid{Passphrase and backup format valid?}
    BackupValid -->|No| VerifyError[/Show verification error/]
    VerifyError --> End([End])
    BackupValid -->|Yes| Preview[/Show profile and appointment counts/]
    Preview --> NoRestore[/Do not restore app data/]
    NoRestore --> End
    BackupNote@{ shape: comment, label: "Verification is preview-only; no app data is restored." }
    BackupNote -.-> Preview
```

The export contains profile records and appointments; it does not include profile image files or audit/security logs. Verification only decrypts and previews the file—it does not restore data. Use the Supabase administrator backup/PITR process for production database restoration.

## Symbol key

| Category | Symbols used |
| --- | --- |
| Basic & Core Symbols | Start/end terminators, process, decision, input/output |
| Process & Control Symbols | Predefined process, preparation, delay |
| Data, Document & Storage Symbols | Database, document |
| Connectors, Routing & Notes | On-page connectors, labeled routes, dashed data references, note callout |
