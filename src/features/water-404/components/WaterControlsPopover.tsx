import React from 'react';
import {
  Waves,
  MoveHorizontal,
  Sparkles,
  CircleDot,
  RotateCcw,
  Snowflake,
  Flame,
  X,
} from 'lucide-react';

interface WaterControlsPopoverProps {
  waterLevel: number; // 0.14..0.72
  gravityScale: number; // 0.3..2.0
  winterMode: boolean;
  freeze: number; // 0..1
  onSendWave: () => void;
  onShake: () => void;
  onTossDigit: () => void;
  onSpawnBubbles: () => void;
  onWaterLevelChange: (v: number) => void;
  onGravityChange: (v: number) => void;
  onToggleWinterMode: () => void;
  onThaw: () => void;
  onFreezeChange: (v: number) => void;
  onReset: () => void;
  onClose: () => void;
}

export const WaterControlsPopover: React.FC<WaterControlsPopoverProps> = ({
  waterLevel,
  gravityScale,
  winterMode,
  freeze,
  onSendWave,
  onShake,
  onTossDigit,
  onSpawnBubbles,
  onWaterLevelChange,
  onGravityChange,
  onToggleWinterMode,
  onThaw,
  onFreezeChange,
  onReset,
  onClose,
}) => {
  const btnBase =
    'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium border transition cursor-pointer select-none whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82f2e4]/80';
  const btnIdle =
    'bg-white/[0.07] hover:bg-white/[0.13] border-white/[0.12] text-white/90 hover:text-white';
  const btnActive =
    'bg-[#67e8db]/18 hover:bg-[#67e8db]/26 border-[#7aece0]/45 text-[#a4f8ef]';

  return (
    <section
      data-testid="water-controls-popover"
      aria-label="Water Controls"
      className="w-[min(276px,calc(100vw-2rem))] rounded-2xl text-white select-none backdrop-blur-md"
      style={{
        background:
          'linear-gradient(180deg, rgba(14, 27, 46, 0.92) 0%, rgba(10, 20, 36, 0.94) 100%)',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        boxShadow:
          '0 24px 56px rgba(4, 12, 26, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.09]">
        <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-white/95">
          Water Controls
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close water controls"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/[0.1] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82f2e4]/80"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Interactive Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onSendWave} className={`${btnBase} ${btnIdle}`}>
            <Waves className="w-3.5 h-3.5 text-[#82f2e4] shrink-0" />
            <span>Send wave</span>
          </button>
          <button type="button" onClick={onShake} className={`${btnBase} ${btnIdle}`}>
            <MoveHorizontal className="w-3.5 h-3.5 text-[#82f2e4] shrink-0" />
            <span>Shake tank</span>
          </button>
          <button type="button" onClick={onTossDigit} className={`${btnBase} ${btnIdle}`}>
            <Sparkles className="w-3.5 h-3.5 text-[#82f2e4] shrink-0" />
            <span>Toss a digit</span>
          </button>
          <button type="button" onClick={onSpawnBubbles} className={`${btnBase} ${btnIdle}`}>
            <CircleDot className="w-3.5 h-3.5 text-[#82f2e4] shrink-0" />
            <span>Bubbles</span>
          </button>
        </div>

        {/* Sliders */}
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between text-[12px] mb-1.5">
              <label htmlFor="water-level-slider" className="text-white/75">
                Water level
              </label>
              <span className="font-mono text-white/95 tabular-nums">
                {Math.round(waterLevel * 100)}%
              </span>
            </div>
            <input
              id="water-level-slider"
              type="range"
              aria-label="Water level"
              min={14}
              max={72}
              step={1}
              value={Math.round(waterLevel * 100)}
              onChange={(e) => onWaterLevelChange(Number(e.target.value) / 100)}
              className="tide-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-[12px] mb-1.5">
              <label htmlFor="gravity-slider" className="text-white/75">
                Gravity
              </label>
              <span className="font-mono text-white/95 tabular-nums">
                {gravityScale.toFixed(1)}×
              </span>
            </div>
            <input
              id="gravity-slider"
              type="range"
              aria-label="Gravity"
              min={0.3}
              max={2.0}
              step={0.1}
              value={gravityScale}
              onChange={(e) => onGravityChange(Number(e.target.value))}
              className="tide-slider"
            />
          </div>
        </div>

        {/* Winter & Freeze */}
        <div className="pt-3 border-t border-white/[0.09] space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleWinterMode}
              className={`${btnBase} ${winterMode ? btnActive : btnIdle}`}
            >
              <Snowflake className="w-3.5 h-3.5 shrink-0" />
              <span>{winterMode ? 'Winter on' : 'Winter off'}</span>
            </button>
            <button
              type="button"
              onClick={onThaw}
              disabled={freeze <= 0.01}
              className={`${btnBase} ${
                freeze > 0.01
                  ? 'bg-amber-400/15 hover:bg-amber-400/24 border-amber-300/40 text-amber-200'
                  : 'bg-white/[0.03] border-white/[0.06] text-white/35 cursor-not-allowed'
              }`}
            >
              <Flame className="w-3.5 h-3.5 shrink-0" />
              <span>Thaw</span>
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between text-[12px] mb-1.5">
              <label htmlFor="freeze-slider" className="text-white/75">
                Surface freeze
              </label>
              <span className="font-mono text-[#bfeaff] tabular-nums">
                {Math.round(freeze * 100)}%
              </span>
            </div>
            <input
              id="freeze-slider"
              type="range"
              aria-label="Freeze"
              min={0}
              max={100}
              step={1}
              value={Math.round(freeze * 100)}
              onChange={(e) => onFreezeChange(Number(e.target.value) / 100)}
              className="tide-slider"
            />
          </div>
        </div>

        {/* Reset */}
        <button
          type="button"
          onClick={onReset}
          className={`${btnBase} ${btnIdle} w-full`}
        >
          <RotateCcw className="w-3.5 h-3.5 text-white/75 shrink-0" />
          <span>Reset aquarium</span>
        </button>
      </div>
    </section>
  );
};
