import { Navigate, useLocation } from 'react-router-dom';

export function homeForRole(role) {
  if (role === 'admin') return '/admin';
  if (role === 'expert') return '/expert';
  return '/app';
}

export function accessState({ ready, user, roles }) {
  if (!ready) return 'loading';
  if (!user) return 'login';
  if (roles?.length && !roles.includes(user.role)) return 'forbidden';
  return 'allowed';
}

export default function AccessGate({ ready, user, roles, fallback, children }) {
  const location = useLocation();
  const access = accessState({ ready, user, roles });
  if (access === 'loading') return fallback;
  if (access === 'login') return <Navigate to="/login" state={{ from: location }} replace/>;
  if (access === 'forbidden') return <Navigate to={homeForRole(user.role)} replace/>;
  return children;
}
