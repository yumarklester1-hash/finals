import React, { useRef, useState } from 'react';
import { Alert } from 'react-native';
import AppButton from './AppButton';
import { useAuth } from '../context/AuthContext';

export default function LogoutButton({ style }) {
  const { logout } = useAuth();
  const [loading, setLoading] = useState(false);
  const logoutInProgress = useRef(false);

  const handleLogout = async () => {
    if (logoutInProgress.current) return;
    logoutInProgress.current = true;
    setLoading(true);
    try {
      await logout();
    } catch (error) {
      Alert.alert('Unable to log out', error.message || 'Please try again.');
      setLoading(false);
    } finally {
      logoutInProgress.current = false;
    }
  };

  return (
    <AppButton
      title="Log out"
      variant="outline"
      onPress={handleLogout}
      loading={loading}
      style={style}
    />
  );
}
