import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import NeuralAccessLogin from '../components/ui/neural-access-login';
import { sanitizeInternalRedirect, useAuth } from '../context/AuthContext';

const ALLOWED_ADMIN_ROLES = new Set(['super_admin', 'admin', 'coordinator', 'gate_staff']);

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
  const postLoginTarget = profile?.role === 'gate_staff' ? '/staff' : requestedTarget;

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
