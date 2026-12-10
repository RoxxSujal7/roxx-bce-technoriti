import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import NeuralAccessLogin from '../components/ui/neural-access-login';
import { ALL_STAFF_ROLES, resolveStaffPostLoginTarget } from '../components/StaffAuthGate';
import { sanitizeInternalRedirect, useAuth } from '../context/AuthContext';

const ALLOWED_ADMIN_ROLES = ALL_STAFF_ROLES;

const AdminLogin = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const redirectParam = new URLSearchParams(location.search).get('redirect');
  const {
    loading,
    session,
    profile,
    isPasswordRecovery,
    needsMfaChallenge,
    mfaLoadError,
  } = useAuth();
  const requestedTarget = redirectParam ? sanitizeInternalRedirect(redirectParam, '/admin') : '/admin';
  const postLoginTarget = resolveStaffPostLoginTarget(profile?.role, requestedTarget);

  const isActiveStaff = Boolean(
    session &&
    profile &&
    profile.is_active === true &&
    ALLOWED_ADMIN_ROLES.has(profile.role),
  );

  useEffect(() => {
    if (!loading && isActiveStaff && !needsMfaChallenge && !isPasswordRecovery && !mfaLoadError) {
      navigate(postLoginTarget, { replace: true });
    }
  }, [loading, isActiveStaff, needsMfaChallenge, isPasswordRecovery, mfaLoadError, navigate, postLoginTarget]);

  return (
    <NeuralAccessLogin
      isActiveStaff={isActiveStaff}
      redirectTarget={requestedTarget}
      onMfaVerified={(mfaState) => {
        if (mfaState?.currentLevel === 'aal2' && isActiveStaff && !isPasswordRecovery) {
          navigate(postLoginTarget, { replace: true });
        }
      }}
      onPasswordUpdated={() => {
        if (isActiveStaff && !needsMfaChallenge && !mfaLoadError) {
          navigate(postLoginTarget, { replace: true });
        }
      }}
    />
  );
};

export default AdminLogin;
