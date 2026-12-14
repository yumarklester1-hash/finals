import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import CryptoJS from 'crypto-js';
import { supabase } from './supabase';

const LOCKOUT_KEY = 'dental-app-login-lockout';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const FIELD_ENCRYPTION_PREFIX = 'dental-aes:v1';
const BACKUP_ENCRYPTION_PREFIX = 'dental-app-backup:v2';

function getDemoFieldKeys() {
  const secret = process.env.EXPO_PUBLIC_DEMO_FIELD_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) {
    throw new Error('Set EXPO_PUBLIC_DEMO_FIELD_ENCRYPTION_KEY to a random value of at least 32 characters.');
  }
  return {
    encryptionKey: CryptoJS.SHA256(`encryption:${secret}`),
    authenticationKey: CryptoJS.SHA256(`authentication:${secret}`),
  };
}

export function validatePassword(password) {
  if (password.length < 8) return 'Use at least 8 characters';
  if (!/[a-z]/i.test(password)) return 'Include at least one letter';
  if (!/\d/.test(password)) return 'Include at least one number';
  return '';
}

export function validatePhone(phone) {
  const normalized = phone.replace(/[\s()-]/g, '');
  return /^(\+63|0)9\d{9}$/.test(normalized);
}

export async function checkLoginLockout(email) {
  const key = `${LOCKOUT_KEY}:${email.trim().toLowerCase()}`;
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return { blocked: false, attempts: 0 };

  let state;
  try {
    state = JSON.parse(raw);
  } catch (error) {
    console.warn('Invalid saved login-attempt state; clearing it.', error);
    await AsyncStorage.removeItem(key);
    return { blocked: false, attempts: 0 };
  }

  if (state.lockedUntil && state.lockedUntil > Date.now()) {
    return {
      blocked: true,
      attempts: state.attempts,
      remainingMinutes: Math.ceil((state.lockedUntil - Date.now()) / 60000),
    };
  }

  if (state.lockedUntil && state.lockedUntil <= Date.now()) {
    await AsyncStorage.removeItem(key);
    return { blocked: false, attempts: 0 };
  }

  return { blocked: false, attempts: state.attempts || 0 };
}

export async function recordFailedLogin(email) {
  const key = `${LOCKOUT_KEY}:${email.trim().toLowerCase()}`;
  const raw = await AsyncStorage.getItem(key);
  const state = raw ? JSON.parse(raw) : { attempts: 0, lockedUntil: null };
  const attempts = state.attempts + 1;
  const next = attempts >= MAX_FAILED_ATTEMPTS
    ? { attempts, lockedUntil: Date.now() + LOCKOUT_MS }
    : { attempts, lockedUntil: null };
  await AsyncStorage.setItem(key, JSON.stringify(next));
  return {
    attempts,
    blocked: attempts >= MAX_FAILED_ATTEMPTS,
  };
}

export async function clearLoginFailures(email) {
  await AsyncStorage.removeItem(`${LOCKOUT_KEY}:${email.trim().toLowerCase()}`);
}

async function callSecurityRpc(functionName, parameters) {
  if (!supabase) return;

  try {
    const { error } = await supabase.rpc(functionName, parameters);
    if (error) {
      console.warn(`Unable to call ${functionName}.`, error);
    }
  } catch (error) {
    console.warn(`Unable to call ${functionName}.`, error);
  }
}

export async function recordLoginAudit(userId) {
  await callSecurityRpc('record_audit_event', {
    p_action: 'login',
    p_resource_type: 'authentication',
    p_resource_id: userId,
    p_result: 'success',
    p_details: {},
  });
}

export async function reportLoginLockout() {
  if (!supabase) return;

  try {
    const { error } = await supabase.functions.invoke('report-login-lockout', {
      body: { attempts: 5 },
    });
    if (error) {
      console.warn('Unable to report the login lockout.', error);
    }
  } catch (error) {
    console.warn('Unable to report the login lockout.', error);
  }
}

export async function recordAppointmentAudit(action, appointmentId, details) {
  await callSecurityRpc('record_audit_event', {
    p_action: action,
    p_resource_type: 'appointment',
    p_resource_id: appointmentId,
    p_result: 'success',
    p_details: details,
  });
}

export async function aesEncryptJson(value, passphrase) {
  const ivBytes = await Crypto.getRandomBytesAsync(16);
  const iv = CryptoJS.lib.WordArray.create(Array.from(ivBytes));
  const encryptionKey = CryptoJS.SHA256(`backup-encryption:${passphrase}`);
  const authenticationKey = CryptoJS.SHA256(`backup-authentication:${passphrase}`);
  const encrypted = CryptoJS.AES.encrypt(JSON.stringify(value), encryptionKey, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  const ivBase64 = CryptoJS.enc.Base64.stringify(iv);
  const ciphertext = encrypted.ciphertext.toString(CryptoJS.enc.Base64);
  const authenticatedPayload = `${BACKUP_ENCRYPTION_PREFIX}:${ivBase64}:${ciphertext}`;
  const tag = CryptoJS.HmacSHA256(authenticatedPayload, authenticationKey)
    .toString(CryptoJS.enc.Base64);
  return `${authenticatedPayload}:${tag}`;
}

export function aesDecryptJson(payload, passphrase) {
  const [prefix, version, ivBase64, ciphertextBase64, tag, ...extra] = payload.split(':');
  if (
    prefix !== 'dental-app-backup'
    || version !== 'v2'
    || !ivBase64
    || !ciphertextBase64
    || !tag
    || extra.length
  ) {
    throw new Error('Unsupported or unauthenticated backup. Create a new backup with the current app.');
  }

  const encryptionKey = CryptoJS.SHA256(`backup-encryption:${passphrase}`);
  const authenticationKey = CryptoJS.SHA256(`backup-authentication:${passphrase}`);
  const authenticatedPayload = `${BACKUP_ENCRYPTION_PREFIX}:${ivBase64}:${ciphertextBase64}`;
  const expectedTag = CryptoJS.HmacSHA256(authenticatedPayload, authenticationKey)
    .toString(CryptoJS.enc.Base64);
  if (tag !== expectedTag) {
    throw new Error('Backup passphrase is incorrect or the file has been modified.');
  }

  const iv = CryptoJS.enc.Base64.parse(ivBase64);
  const ciphertext = CryptoJS.enc.Base64.parse(ciphertextBase64);
  const decrypted = CryptoJS.AES.decrypt(
    { ciphertext },
    encryptionKey,
    { iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 },
  );
  const text = decrypted.toString(CryptoJS.enc.Utf8);
  if (!text) throw new Error('Incorrect backup passphrase.');
  return JSON.parse(text);
}

export async function encryptDemoField(value) {
  if (typeof value !== 'string') throw new Error('Encrypted field values must be text.');
  if (!value) return '';

  const { encryptionKey, authenticationKey } = getDemoFieldKeys();
  const ivBytes = await Crypto.getRandomBytesAsync(16);
  const iv = CryptoJS.lib.WordArray.create(Array.from(ivBytes));
  const encrypted = CryptoJS.AES.encrypt(value, encryptionKey, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  const ivBase64 = CryptoJS.enc.Base64.stringify(iv);
  const ciphertext = encrypted.ciphertext.toString(CryptoJS.enc.Base64);
  const authenticatedPayload = `${FIELD_ENCRYPTION_PREFIX}:${ivBase64}:${ciphertext}`;
  const tag = CryptoJS.HmacSHA256(authenticatedPayload, authenticationKey)
    .toString(CryptoJS.enc.Base64);
  return `${authenticatedPayload}:${tag}`;
}

export function decryptDemoField(value) {
  if (typeof value !== 'string') throw new Error('Encrypted field values must be text.');
  if (!value.startsWith('dental-aes:')) return value;

  const [prefix, version, ivBase64, ciphertextBase64, tag, ...extra] = value.split(':');
  if (
    prefix !== 'dental-aes'
    || version !== 'v1'
    || !ivBase64
    || !ciphertextBase64
    || !tag
    || extra.length
  ) {
    throw new Error('Unsupported encrypted field format.');
  }

  const { encryptionKey, authenticationKey } = getDemoFieldKeys();
  const authenticatedPayload = `${FIELD_ENCRYPTION_PREFIX}:${ivBase64}:${ciphertextBase64}`;
  const expectedTag = CryptoJS.HmacSHA256(authenticatedPayload, authenticationKey)
    .toString(CryptoJS.enc.Base64);
  if (tag !== expectedTag) {
    throw new Error('Encrypted field integrity check failed. Check the demo key and stored value.');
  }

  const decrypted = CryptoJS.AES.decrypt(
    { ciphertext: CryptoJS.enc.Base64.parse(ciphertextBase64) },
    encryptionKey,
    {
      iv: CryptoJS.enc.Base64.parse(ivBase64),
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    },
  );
  return decrypted.toString(CryptoJS.enc.Utf8);
}
