import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Crypto from 'expo-crypto';
import AppButton from '../components/AppButton';
import InputField from '../components/InputField';
import LogoutButton from '../components/LogoutButton';
import { useAuth } from '../context/AuthContext';
import { useAppointments } from '../context/AppointmentContext';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { aesDecryptJson, aesEncryptJson } from '../lib/security';
import { dashboardRouteForRole } from '../lib/roles';
import { spacing, radius } from '../theme/theme';

async function readBackupFile(uri) {
  let fileSystemError;
  try {
    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  } catch (error) {
    fileSystemError = error;
  }

  try {
    const response = await fetch(uri);
    if (!response.ok && response.status !== 0) {
      throw new Error(`File read returned status ${response.status}.`);
    }
    return await response.text();
  } catch (fetchError) {
    const fileSystemMessage = fileSystemError?.message || String(fileSystemError);
    const fetchMessage = fetchError?.message || String(fetchError);
    throw new Error(`Unable to read the selected backup. FileSystem: ${fileSystemMessage}. Fetch: ${fetchMessage}`);
  }
}

export default function SecurityScreen() {
  const router = useRouter();
  const { user, users } = useAuth();
  const { appointments, restoreAppointments } = useAppointments();
  const { colors, typography } = useTheme();
  const styles = createStyles(colors, typography);
  const [passphrase, setPassphrase] = useState('');
  const [auditLogs, setAuditLogs] = useState([]);
  const [securityEvents, setSecurityEvents] = useState([]);
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [recordsError, setRecordsError] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showAllSecurityEvents, setShowAllSecurityEvents] = useState(false);
  const [showAllAuditLogs, setShowAllAuditLogs] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!user) router.replace('/login');
    else if (user.role !== 'admin') router.replace(dashboardRouteForRole(user.role));
  }, [router, user]);

  const loadSecurityRecords = useCallback(async () => {
    if (!supabase || user?.role !== 'admin') return;
    setRecordsLoading(true);
    setRecordsError('');
    try {
      const [auditResult, eventResult] = await Promise.all([
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('security_events').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      if (auditResult.error) throw auditResult.error;
      if (eventResult.error) throw eventResult.error;
      setAuditLogs(auditResult.data || []);
      setSecurityEvents(eventResult.data || []);
    } catch (error) {
      setRecordsError(error.message || 'Unable to load security records.');
    } finally {
      setRecordsLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    loadSecurityRecords();
  }, [loadSecurityRecords]);

  const exportBackup = async () => {
    if (passphrase.length < 12) {
      Alert.alert('Passphrase required', 'Use at least 12 characters for the encrypted backup.');
      return;
    }
    if (!supabase) return;
    setWorking(true);
    setMessage('');
    try {
      const backup = {
        format: 'dental-app-security-backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        profiles: users,
        appointments,
      };
      const encrypted = await aesEncryptJson(backup, passphrase);
      const fileName = `dental-app-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.enc`;
      const uri = `${FileSystem.cacheDirectory}${fileName}`;
      await FileSystem.writeAsStringAsync(uri, encrypted, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      const hash = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        encrypted,
      );
      await supabase.from('backup_records').insert({
        created_by: user.id,
        file_name: fileName,
        encrypted: true,
        record_count: users.length + appointments.length,
        sha256: hash,
      });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
      setMessage('Encrypted backup created and recorded.');
    } catch (error) {
      Alert.alert('Backup failed', error.message || 'Unable to create the backup.');
    } finally {
      setWorking(false);
    }
  };

  const restorePreview = async () => {
    if (passphrase.length < 12) {
      Alert.alert('Passphrase required', 'Enter the passphrase used to create the backup.');
      return;
    }
    setWorking(true);
    setMessage('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: false,
      });
      if (picked.canceled || !picked.assets?.length) return;
      const payload = await readBackupFile(picked.assets[0].uri);
      const backup = aesDecryptJson(payload, passphrase);
      if (
        backup.format !== 'dental-app-security-backup'
        || backup.version !== 2
        || !Array.isArray(backup.appointments)
      ) {
        throw new Error('This is not a supported Dental App backup.');
      }
      setMessage(`Backup verified: ${backup.profiles?.length || 0} profiles and ${backup.appointments.length} appointments.`);
      Alert.alert(
        'Backup verified',
        'The encrypted backup is valid. Verification made no changes. Use Restore appointments from backup to restore appointments; use Supabase backup/PITR for profiles and other production data.',
      );
    } catch (error) {
      Alert.alert('Backup verification failed', error.message || 'Unable to verify the backup.');
    } finally {
      setWorking(false);
    }
  };

  const applyAppointmentRestore = async (backupAppointments) => {
    setWorking(true);
    setMessage('');
    try {
      const restoredCount = await restoreAppointments(backupAppointments);
      setMessage(`Restored ${restoredCount} appointments. Profiles were not restored.`);
      await loadSecurityRecords();
      Alert.alert(
        'Appointments restored',
        `${restoredCount} appointments were restored. The action was recorded in the audit log.`,
      );
    } catch (error) {
      Alert.alert('Restore failed', error.message || 'Unable to restore appointments.');
    } finally {
      setWorking(false);
    }
  };

  const restoreAppointmentsFromBackup = async () => {
    if (passphrase.length < 12) {
      Alert.alert('Passphrase required', 'Enter the passphrase used to create the backup.');
      return;
    }
    setWorking(true);
    setMessage('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: false,
      });
      if (picked.canceled || !picked.assets?.length) return;
      const payload = await readBackupFile(picked.assets[0].uri);
      const backup = aesDecryptJson(payload, passphrase);
      if (
        backup.format !== 'dental-app-security-backup'
        || backup.version !== 2
        || !Array.isArray(backup.appointments)
        || backup.appointments.length === 0
      ) {
        throw new Error('This backup has no supported appointments to restore.');
      }

      setWorking(false);
      Alert.alert(
        'Restore appointments?',
        `Restore ${backup.appointments.length} appointments? Matching IDs will be overwritten. Profiles are not restored.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: () => applyAppointmentRestore(backup.appointments),
          },
        ],
      );
    } catch (error) {
      Alert.alert('Restore failed', error.message || 'Unable to read the backup.');
    } finally {
      setWorking(false);
    }
  };

  if (!user || user.role !== 'admin') return null;
  const selectedDetails = selectedRecord
    ? selectedRecord.kind === 'alert'
      ? [
        ['Event', selectedRecord.record.event_type],
        ['Severity', selectedRecord.record.severity],
        ['User ID', selectedRecord.record.user_id || 'Not associated with a signed-in user'],
        ['Created', new Date(selectedRecord.record.created_at).toLocaleString()],
        ['Details', JSON.stringify(selectedRecord.record.details || {}, null, 2)],
        ['Record ID', selectedRecord.record.id],
      ]
      : [
        ['Action', selectedRecord.record.action],
        ['Resource', selectedRecord.record.resource_type],
        ['Resource ID', selectedRecord.record.resource_id || '—'],
        ['Actor role', selectedRecord.record.actor_role || 'unknown'],
        ['Actor ID', selectedRecord.record.actor_id || '—'],
        ['Result', selectedRecord.record.result],
        ['Created', new Date(selectedRecord.record.created_at).toLocaleString()],
        ['Details', JSON.stringify(selectedRecord.record.details || {}, null, 2)],
        ['Record ID', selectedRecord.record.id],
      ]
    : [];

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={colors.secondary} />
          <Text style={styles.backText}>Admin dashboard</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Security Center</Text>
        <Text style={styles.subtitle}>Audit activity, intrusion alerts, encryption, and backups.</Text>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Encrypted backup</Text>
          <InputField
            label="Strong backup passphrase"
            icon="key-outline"
            isPassword
            value={passphrase}
            onChangeText={setPassphrase}
            placeholder="At least 12 characters"
          />
          <AppButton title="Create encrypted backup" onPress={exportBackup} loading={working} />
          <AppButton title="Verify encrypted backup" variant="outline" onPress={restorePreview} loading={working} style={styles.secondButton} />
          <AppButton title="Restore appointments from backup" variant="outline" onPress={restoreAppointmentsFromBackup} loading={working} style={styles.secondButton} />
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Intrusion alerts</Text>
          <Text style={styles.helperText}>
            The app reports a lockout after five failed attempts. Reports are rate-limited and client-reported, so they are not proof of an attack.
          </Text>
          {recordsLoading ? <Text style={styles.emptyText}>Loading security records…</Text> : null}
          {recordsError ? (
            <View>
              <Text style={styles.errorText}>{recordsError}</Text>
              <AppButton title="Retry loading records" variant="outline" onPress={loadSecurityRecords} />
            </View>
          ) : null}
          {!recordsLoading && !recordsError && securityEvents.length ? (
            <>
              {(showAllSecurityEvents ? securityEvents : securityEvents.slice(0, 10)).map((event) => (
                <TouchableOpacity
                  key={event.id}
                  style={styles.listItem}
                  onPress={() => setSelectedRecord({ kind: 'alert', record: event })}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${event.severity} security alert details`}
                >
                  <View style={styles.recordRow}>
                    <View style={styles.recordCopy}>
                      <Text style={styles.listTitle}>{event.event_type}</Text>
                      <Text style={styles.listMeta}>
                        {event.severity.toUpperCase()} · {new Date(event.created_at).toLocaleString()}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={19} color={colors.placeholder} />
                  </View>
                </TouchableOpacity>
              ))}
              {securityEvents.length > 10 ? (
                <TouchableOpacity
                  style={styles.showMoreButton}
                  onPress={() => setShowAllSecurityEvents((shown) => !shown)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showAllSecurityEvents }}
                >
                  <Text style={styles.showMoreText}>
                    {showAllSecurityEvents
                      ? 'Show fewer alerts'
                      : `Show all ${securityEvents.length} alerts`}
                  </Text>
                  <Ionicons
                    name={showAllSecurityEvents ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.primary}
                  />
                </TouchableOpacity>
              ) : null}
            </>
          ) : null}
          {!recordsLoading && !recordsError && !securityEvents.length
            ? <Text style={styles.emptyText}>No intrusion alerts recorded.</Text>
            : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Recent audit log</Text>
          {recordsLoading ? <Text style={styles.emptyText}>Loading security records…</Text> : null}
          {!recordsLoading && !recordsError && auditLogs.length ? (
            <>
              {(showAllAuditLogs ? auditLogs : auditLogs.slice(0, 10)).map((entry) => (
                <TouchableOpacity
                  key={entry.id}
                  style={styles.listItem}
                  onPress={() => setSelectedRecord({ kind: 'audit', record: entry })}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${entry.action} audit details`}
                >
                  <View style={styles.recordRow}>
                    <View style={styles.recordCopy}>
                      <Text style={styles.listTitle}>{entry.action} · {entry.resource_type}</Text>
                      <Text style={styles.listMeta}>{entry.actor_role || 'unknown'} · {entry.result}</Text>
                      <Text style={styles.listMeta}>
                        {new Date(entry.created_at).toLocaleString()}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={19} color={colors.placeholder} />
                  </View>
                </TouchableOpacity>
              ))}
              {auditLogs.length > 10 ? (
                <TouchableOpacity
                  style={styles.showMoreButton}
                  onPress={() => setShowAllAuditLogs((shown) => !shown)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showAllAuditLogs }}
                >
                  <Text style={styles.showMoreText}>
                    {showAllAuditLogs
                      ? 'Show fewer audit events'
                      : `Show all ${auditLogs.length} audit events`}
                  </Text>
                  <Ionicons
                    name={showAllAuditLogs ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.primary}
                  />
                </TouchableOpacity>
              ) : null}
            </>
          ) : null}
          {!recordsLoading && !recordsError && !auditLogs.length
            ? <Text style={styles.emptyText}>No audit events recorded.</Text>
            : null}
        </View>
        <LogoutButton />
      </ScrollView>
      <Modal
        visible={Boolean(selectedRecord)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedRecord(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>
                {selectedRecord?.kind === 'alert' ? 'Security alert details' : 'Audit event details'}
              </Text>
              <TouchableOpacity
                onPress={() => setSelectedRecord(null)}
                accessibilityRole="button"
                accessibilityLabel="Close record details"
              >
                <Ionicons name="close" size={24} color={colors.secondary} />
              </TouchableOpacity>
            </View>
            <ScrollView>
              {selectedDetails.map(([label, value]) => (
                <View key={label} style={styles.detailItem}>
                  <Text style={styles.detailLabel}>{label}</Text>
                  <Text selectable style={styles.detailValue}>{String(value)}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(colors, typography) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.lg, paddingBottom: spacing.xl },
    backButton: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg },
    backText: { ...typography.body, color: colors.secondary, marginLeft: spacing.sm },
    title: { ...typography.h1 },
    subtitle: { ...typography.body, color: colors.textMuted, marginTop: spacing.xs, marginBottom: spacing.lg },
    card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md },
    sectionTitle: { ...typography.h2, marginBottom: spacing.md },
    secondButton: { marginTop: spacing.sm },
    message: { ...typography.caption, color: colors.primaryDark, marginTop: spacing.md },
    helperText: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm },
    errorText: { ...typography.body, color: colors.danger, marginBottom: spacing.md },
    listItem: { borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: spacing.sm },
    recordRow: { flexDirection: 'row', alignItems: 'center' },
    recordCopy: { flex: 1 },
    showMoreButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: spacing.md },
    showMoreText: { ...typography.body, color: colors.primary, fontWeight: '700', marginRight: spacing.xs },
    listTitle: { ...typography.body, fontWeight: '600' },
    listMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
    emptyText: { ...typography.body, color: colors.textMuted },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: spacing.lg },
    modalCard: { maxHeight: '85%', backgroundColor: colors.background, borderRadius: radius.lg, padding: spacing.lg },
    modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
    detailItem: { paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
    detailLabel: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    detailValue: { ...typography.body, marginTop: spacing.xs },
  });
}
