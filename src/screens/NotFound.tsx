import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LostAtSeaEngine } from '@/features/water-404/engine/lostAtSeaEngine';
import { AquaSoundEngine } from '@/features/water-404/audio/soundEngine';
import { NotFoundPage } from '@/features/water-404/components/NotFoundPage';

export default function NotFound() {
  const navigate = useNavigate();
  const engine = useMemo(() => {
    const inst = new LostAtSeaEngine();
    inst.winterMode = false;
    return inst;
  }, []);
  const sound = useMemo(() => new AquaSoundEngine(), []);

  const [waterLevel, setWaterLevel] = useState(engine.waterLevel);
  const [gravityScale, setGravityScale] = useState(engine.gravityScale);
  const [winterMode, setWinterMode] = useState(engine.winterMode);
  const [freeze, setFreeze] = useState(engine.freeze);
  const [muted, setMuted] = useState(false);

  const waveDirRef = useRef<1 | -1>(1);

  useEffect(() => {
    engine.audio = {
      onSplash: (intensity) => sound.playSplash(intensity),
      onWave: () => sound.playWaveCrash(),
      onBubbles: () => sound.playBubble(0.85),
      onIceCrack: (intensity) => sound.playIceCrack(intensity),
      onThaw: () => sound.playThaw(),
    };
    return () => {
      sound.dispose();
    };
  }, [engine, sound]);

  useEffect(() => {
    const id = window.setInterval(() => {
      sound.updateContinuousWater(engine.kineticEnergy, engine.waterLevel);
      setFreeze((prev) => (Math.abs(prev - engine.freeze) > 0.008 ? engine.freeze : prev));
    }, 100);
    return () => window.clearInterval(id);
  }, [engine, sound]);

  const unlockAudio = useCallback(() => {
    sound.unlock();
  }, [sound]);

  const handleSendWave = useCallback(() => {
    sound.unlock();
    engine.sendWave(waveDirRef.current, 1.15);
    waveDirRef.current = waveDirRef.current === 1 ? -1 : 1;
  }, [engine, sound]);

  const handleShake = useCallback(() => {
    sound.unlock();
    engine.shakeWindow(1.25);
  }, [engine, sound]);

  const handleTossDigit = useCallback(() => {
    sound.unlock();
    engine.tossDigit();
  }, [engine, sound]);

  const handleSpawnBubbles = useCallback(() => {
    sound.unlock();
    engine.spawnBubbles(24);
  }, [engine, sound]);

  const handleToggleMute = useCallback(() => {
    sound.unlock();
    setMuted((prev) => {
      const next = !prev;
      sound.setMuted(next);
      return next;
    });
  }, [sound]);

  const handleWaterLevelChange = useCallback(
    (v: number) => {
      sound.unlock();
      engine.waterLevel = v;
      setWaterLevel(v);
    },
    [engine, sound],
  );

  const handleGravityChange = useCallback(
    (v: number) => {
      sound.unlock();
      engine.gravityScale = v;
      setGravityScale(v);
    },
    [engine, sound],
  );

  const handleToggleWinterMode = useCallback(() => {
    sound.unlock();
    setWinterMode((prev) => {
      const next = !prev;
      engine.winterMode = next;
      if (!next && engine.freeze > 0) {
        engine.startThaw();
      }
      return next;
    });
  }, [engine, sound]);

  const handleFreezeChange = useCallback(
    (v: number) => {
      sound.unlock();
      if (v > 0.02 && !winterMode) {
        setWinterMode(true);
        engine.winterMode = true;
      }
      engine.setFreeze(v);
      setFreeze(v);
    },
    [engine, sound, winterMode],
  );

  const handleThaw = useCallback(() => {
    sound.unlock();
    engine.startThaw();
  }, [engine, sound]);

  const handleReset = useCallback(() => {
    sound.unlock();
    engine.reset();
    engine.winterMode = false;
    setWaterLevel(engine.waterLevel);
    setGravityScale(engine.gravityScale);
    setWinterMode(false);
    setFreeze(0);
  }, [engine, sound]);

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

  return (
    <NotFoundPage
      engine={engine}
      waterLevel={waterLevel}
      gravityScale={gravityScale}
      winterMode={winterMode}
      freeze={freeze}
      muted={muted}
      onSendWave={handleSendWave}
      onShake={handleShake}
      onTossDigit={handleTossDigit}
      onSpawnBubbles={handleSpawnBubbles}
      onWaterLevelChange={handleWaterLevelChange}
      onGravityChange={handleGravityChange}
      onToggleWinterMode={handleToggleWinterMode}
      onThaw={handleThaw}
      onFreezeChange={handleFreezeChange}
      onReset={handleReset}
      onToggleMute={handleToggleMute}
      onInteractAudioUnlock={unlockAudio}
      onGoHome={handleGoHome}
      onGoBack={handleGoBack}
    />
  );
}
