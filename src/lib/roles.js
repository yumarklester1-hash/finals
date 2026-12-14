export function isClinicTeamRole(role) {
  return role === 'doctor' || role === 'staff';
}

export function dashboardRouteForRole(role) {
  if (role === 'admin') return '/admin';
  return isClinicTeamRole(role) ? '/doctor' : '/home';
}
