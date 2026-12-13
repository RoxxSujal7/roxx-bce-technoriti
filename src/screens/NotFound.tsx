import React, { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import DriftSpace404 from '@/features/space-404/DriftSpace404';

export default function NotFound() {
  const navigate = useNavigate();

  const handleGoHome = useCallback(() => {
    navigate('/');
  }, [navigate]);

  const handleGoBack = useCallback(() => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/events');
    }
  }, [navigate]);

  return <DriftSpace404 onGoHome={handleGoHome} onGoBack={handleGoBack} />;
}
