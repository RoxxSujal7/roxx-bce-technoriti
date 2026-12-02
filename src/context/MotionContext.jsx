import React, { createContext, useContext, useMemo, useState } from 'react';

const DEFAULT_MOTION_CONTEXT = {
  introStage: 'done',
  isIntroDone: true,
  isLowResource: false,
  setIntroStage: () => {},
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
  const [introStage, setIntroStage] = useState(initialIntroStage);
  const [isLowResource] = useState(detectLowResourceDevice);

  const isIntroDone = introStage === 'done';

  const value = useMemo(
    () => ({
      introStage,
      isIntroDone,
      isLowResource,
      setIntroStage,
    }),
    [introStage, isIntroDone, isLowResource]
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export function useMotion() {
  return useContext(MotionContext) || DEFAULT_MOTION_CONTEXT;
}

export default MotionContext;
