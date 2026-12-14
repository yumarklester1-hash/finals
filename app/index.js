import { Redirect } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { dashboardRouteForRole } from '../src/lib/roles';

export default function Index() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/login" />;
  return <Redirect href={dashboardRouteForRole(user.role)} />;
}