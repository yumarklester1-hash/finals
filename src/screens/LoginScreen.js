import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import BrandHeader from '../components/BrandHeader';
import InputField from '../components/InputField';
import AppButton from '../components/AppButton';
import ThemeModeToggle from '../components/ThemeModeToggle';
import { useTheme } from '../context/ThemeContext';
import { spacing } from '../theme/theme';
import { useAuth } from '../context/AuthContext';
import { dashboardRouteForRole } from '../lib/roles';
import {
  checkLoginLockout,
  clearLoginFailures,
  recordFailedLogin,
  recordLoginAudit,
  reportLoginLockout,
} from '../lib/security';

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const { colors, typography } = useTheme();
  const styles = createStyles(colors, typography);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const loginInProgress = useRef(false);

  const validate = () => {
    const next = {};
    if (!email.trim()) next.email = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(email)) next.email = 'Enter a valid email';
    if (!password) next.password = 'Password is required';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleLogin = async () => {
    if (loginInProgress.current) return;
    if (!validate()) return;
    loginInProgress.current = true;
    setLoading(true);
    let navigating = false;
    try {
      const lockout = await checkLoginLockout(email);
      if (lockout.blocked) {
        setErrors({
          credentials: `Too many failed attempts. Try again in ${lockout.remainingMinutes} minute(s).`,
        });
        return;
      }

      const user = await login(email, password);
      if (!user) {
        const failure = await recordFailedLogin(email);
        if (failure.blocked) {
          setErrors({ credentials: 'Account temporarily locked after 5 failed attempts.' });
          await reportLoginLockout();
        } else {
          setErrors({
            credentials: `Email or password is incorrect (${failure.attempts}/5 attempts).`,
          });
        }
        return;
      }
      await clearLoginFailures(email).catch((storageError) => {
        console.warn('Unable to clear saved login failures after successful login.', storageError);
      });
      await recordLoginAudit(user.id);
      router.replace(dashboardRouteForRole(user.role));
      navigating = true;
    } catch (error) {
      setErrors({ credentials: error.message || 'Unable to sign in. Please try again.' });
    } finally {
      loginInProgress.current = false;
      if (!navigating) setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <BrandHeader
            title="Welcome Back"
            subtitle="Sign in to manage your dental appointments"
          />
          <ThemeModeToggle />

          <InputField
            label="Email"
            icon="mail-outline"
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
            error={errors.email}
          />

          <InputField
            label="Password"
            icon="lock-closed-outline"
            placeholder="Enter your password"
            isPassword
            value={password}
            onChangeText={setPassword}
            error={errors.password}
          />

          {errors.credentials ? (
            <Text style={styles.errorText}>{errors.credentials}</Text>
          ) : null}

          <TouchableOpacity
            style={styles.forgotWrapper}
            onPress={() => router.push('/forgot-password')}
          >
            <Text style={styles.forgotText}>Forgot Password?</Text>
          </TouchableOpacity>

          <AppButton title="Log In" onPress={handleLogin} loading={loading} />

          <Text style={styles.doctorNote}>
            Doctor and clinic staff accounts are managed by the clinic.
          </Text>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Patient? </Text>
            <TouchableOpacity onPress={() => router.push('/register')}>
              <Text style={styles.footerLink}>Sign Up</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(colors, typography) {
  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
  },
  forgotWrapper: {
    alignSelf: 'flex-end',
    marginBottom: spacing.lg,
  },
  forgotText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  errorText: {
    color: colors.danger,
    fontSize: 12,
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
  },
  doctorNote: { ...typography.caption, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  footerText: {
    ...typography.body,
    color: colors.textMuted,
  },
  footerLink: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '700',
  },
  });
}