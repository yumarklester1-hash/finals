import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { dashboardRouteForRole } from '../lib/roles';
import { radius, spacing } from '../theme/theme';

export default function DentistsScreen() {
  const router = useRouter();
  const { user, doctors } = useAuth();
  const { colors, typography } = useTheme();
  const styles = createStyles(colors, typography);
  const [search, setSearch] = useState('');

  const visibleDoctors = useMemo(() => {
    const query = search.trim().toLowerCase();
    return doctors
      .filter((doctor) => (
        !query
        || [doctor.name, doctor.specialty].some((value) => value?.toLowerCase().includes(query))
      ))
      .sort((first, second) => (first.name || '').localeCompare(second.name || ''));
  }, [doctors, search]);

  useEffect(() => {
    if (!user) router.replace('/login');
    else if (user.role !== 'patient') router.replace(dashboardRouteForRole(user.role));
  }, [router, user?.role]);

  if (user?.role !== 'patient') return null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <FlatList
        data={visibleDoctors}
        keyExtractor={(doctor) => doctor.id}
        contentContainerStyle={[styles.content, visibleDoctors.length === 0 && styles.emptyContent]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Back to patient home"
            >
              <Ionicons name="arrow-back" size={22} color={colors.secondary} />
              <Text style={styles.backText}>Home</Text>
            </TouchableOpacity>
            <Text style={styles.title}>Find a dentist</Text>
            <Text style={styles.subtitle}>
              Browse our dentists by name or specialty, then choose one to start booking.
            </Text>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={19} color={colors.placeholder} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search dentists or specialties"
                placeholderTextColor={colors.placeholder}
                style={styles.searchInput}
                accessibilityLabel="Search dentists by name or specialty"
              />
            </View>
            <Text style={styles.resultCount}>
              {visibleDoctors.length} {visibleDoctors.length === 1 ? 'dentist' : 'dentists'}
              {search.trim() ? ' found' : ' available'}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.dentistCard}
            onPress={() => router.push({
              pathname: '/appointment-new',
              params: { doctorId: item.id },
            })}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Book an appointment with ${item.name || 'this dentist'}`}
          >
            <View style={styles.avatar}>
              {item.profilePhoto ? (
                <Image source={{ uri: item.profilePhoto }} style={styles.photo} />
              ) : (
                <Ionicons name="person-circle-outline" size={48} color={colors.primary} />
              )}
            </View>
            <View style={styles.dentistInfo}>
              <Text style={styles.dentistName}>{item.name || 'Dentist'}</Text>
              <Text style={styles.dentistSpecialty}>
                {item.specialty || 'Specialty not listed'}
              </Text>
              <Text style={styles.bookAction}>Book with this dentist</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.primary} />
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="people-outline" size={44} color={colors.primary} />
            <Text style={styles.emptyTitle}>
              {doctors.length ? 'No dentists match your search' : 'No dentists available yet'}
            </Text>
            <Text style={styles.emptyText}>
              {doctors.length
                ? 'Try another name or specialty.'
                : 'Please check back later or contact the clinic.'}
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

function createStyles(colors, typography) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.lg, paddingBottom: spacing.xl },
    emptyContent: { flexGrow: 1 },
    backButton: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg },
    backText: { ...typography.body, color: colors.secondary, marginLeft: spacing.sm },
    title: { ...typography.h1 },
    subtitle: { ...typography.body, color: colors.textMuted, marginTop: spacing.sm, marginBottom: spacing.lg },
    searchBox: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: spacing.md, marginBottom: spacing.md },
    searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: spacing.md, marginLeft: spacing.sm },
    resultCount: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm },
    dentistCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, padding: spacing.md, marginBottom: spacing.sm },
    avatar: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.primaryLight, overflow: 'hidden' },
    photo: { width: '100%', height: '100%' },
    dentistInfo: { flex: 1, marginHorizontal: spacing.md },
    dentistName: { ...typography.body, fontWeight: '700' },
    dentistSpecialty: { ...typography.caption, marginTop: spacing.xs },
    bookAction: { ...typography.caption, color: colors.primary, fontWeight: '700', marginTop: spacing.sm },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl },
    emptyTitle: { ...typography.h2, textAlign: 'center', marginTop: spacing.md },
    emptyText: { ...typography.body, color: colors.textMuted, textAlign: 'center', marginTop: spacing.sm },
  });
}
