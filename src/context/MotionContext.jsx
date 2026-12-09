import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { detectGpuSupport } from '../lib/gpuCapabilities';

export const SITE_LOW_GPU_CLASS = 'site-low-gpu';

const DEFAULT_MOTION_CONTEXT = {
  introStage: 'done',
  isIntroDone: true,
  isLowResource: false,
  hasHardwareGpu: true,
  useStaticFallback: false,
  gpuReason: 'default',
  setIntroStage: () => {},
  enableStaticFallback: () => {},
};

const MotionContext = createContext(DEFAULT_MOTION_CONTEXT);

function detectLowResourceDevice() {
  if (typeof navigator === 'undefined') return false;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
  const memory = typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : 8;
  const saveData = Boolean(navigator.connection && navigator.connection.saveData);
  return cores <= 4 || memory <= 4 || saveData;
}

export function MotionProvider({ children, initialIntroStage = 'playing' }) {
  const [gpuSupport] = useState(detectGpuSupport);
  const [forcedRuntimeFallback, setForcedRuntimeFallback] = useState(false);
  const [introStage, setIntroStage] = useState(() =>
    gpuSupport.shouldUseStaticFallback ? 'done' : initialIntroStage
  );
  const [isLowResource] = useState(detectLowResourceDevice);

  const useStaticFallback = gpuSupport.shouldUseStaticFallback || forcedRuntimeFallback;
  const hasHardwareGpu = gpuSupport.hasHardwareGpu && !forcedRuntimeFallback;

  const enableStaticFallback = useCallback(() => {
    setForcedRuntimeFallback(true);
    setIntroStage('done');
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const root = document.documentElement;
    root.classList.toggle(SITE_LOW_GPU_CLASS, useStaticFallback);
    return () => {
      root.classList.remove(SITE_LOW_GPU_CLASS);
    };
  }, [useStaticFallback]);

  const isIntroDone = introStage === 'done';

  const value = useMemo(
    () => ({
      introStage,
      isIntroDone,
      isLowResource,
      hasHardwareGpu,
      useStaticFallback,
      gpuReason: forcedRuntimeFallback ? 'runtime-fallback' : gpuSupport.reason,
      setIntroStage,
      enableStaticFallback,
    }),
    [
      introStage,
      isIntroDone,
      isLowResource,
      hasHardwareGpu,
      useStaticFallback,
      forcedRuntimeFallback,
      gpuSupport.reason,
      enableStaticFallback,
    ]
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export function useMotion() {
  return useContext(MotionContext) || DEFAULT_MOTION_CONTEXT;
}

export default MotionContext;
