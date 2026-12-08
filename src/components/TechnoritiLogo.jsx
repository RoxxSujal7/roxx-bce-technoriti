import React, { useId } from 'react';
import { useTheme } from '../context/ThemeContext';

export const MONOGRAM_PATHS = [
  'M 278 278 L 685 278 L 561 402 L 561 568 L 515 522 L 515 328 L 543 300 L 535 292 L 496 331 L 353 331 L 342 342 Z',
  'M 415 355 L 496 355 L 496 576 L 516 596 L 516 610 L 485 641 L 454 610 L 454 388 L 382 388 Z',
];

export const WORDMARK_GLYPHS = [
  {
    key: 'T-start',
    idx: 0,
    paths: [
      {
        d: 'M 144 778 C 148 762, 157 755, 173 755 L 209 755 L 203 767 L 182.5 767 L 182.5 824 C 182.5 839, 173 849, 160 853 C 166.5 843, 169.5 834, 169.5 822 L 169.5 767 L 158.5 767 C 151.5 767, 147.5 771, 144 778 Z',
      },
    ],
  },
  {
    key: 'E',
    idx: 1,
    paths: [
      {
        d: 'M 259 777 L 231 777 C 226.5 777, 224.5 779, 224.5 783.5 L 224.5 793.5 L 254 793.5 L 249.5 804 L 224.5 804 L 224.5 814.5 C 224.5 819, 226.5 821, 231 821 L 262 821 L 256.5 832 L 227 832 C 216.5 832, 211.5 826.5, 211.5 815.5 L 211.5 782.5 C 211.5 771.5, 216.5 766, 227 766 L 263.5 766 Z',
      },
    ],
  },
  {
    key: 'C',
    idx: 2,
    paths: [
      {
        d: 'M 315 779 C 308 776.5, 300 776, 294 776 C 287.5 776, 284.5 782.5, 284.5 799 C 284.5 815.5, 287.5 822, 294 822 C 300.5 822, 308 821.5, 315 819 L 311.5 830.5 C 304 832.5, 297 833, 291.5 833 C 276 833, 271 819.5, 271 799 C 271 778.5, 276 765, 291.5 765 C 298 765, 305.5 765.8, 317.5 768.5 Z',
      },
    ],
  },
  {
    key: 'H',
    idx: 3,
    paths: [
      {
        d: 'M 328 766 L 341 766 L 341 793.5 L 368 793.5 L 368 766 L 381 766 L 381 823 C 381 838, 372.5 848, 360 852 C 365.5 843, 368 834, 368 822 L 368 804 L 341 804 L 341 832 L 328 832 Z',
      },
    ],
  },
  {
    key: 'N',
    idx: 4,
    paths: [
      {
        d: 'M 394 832 L 394 766 L 407.5 766 L 434 810.5 L 434 766 L 447 766 L 447 832 L 433.5 832 L 407 787.5 L 407 832 Z',
      },
    ],
  },
  {
    key: 'O',
    idx: 5,
    paths: [
      {
        d: 'M 490 765.1 A 34 34 0 0 0 490 832.9 L 490 820.3 A 21.5 21.5 0 0 1 490 777.7 Z',
      },
      {
        d: 'M 496 765.1 A 34 34 0 0 1 496 832.9 L 496 820.3 A 21.5 21.5 0 0 0 496 777.7 Z',
      },
      {
        d: 'M 493 787 Q 493.8 798 504 799 Q 493.8 800 493 811 Q 492.2 800 482 799 Q 492.2 798 493 787 Z',
        isStar: true,
      },
    ],
  },
  {
    key: 'R',
    idx: 6,
    paths: [
      {
        d: 'M 539 832 L 539 766 L 569.5 766 C 581.5 766, 588.5 772.5, 588.5 785.5 C 588.5 796.5, 582 802.5, 571.5 804.5 L 591 832 L 575.5 832 L 557.5 805.5 L 552 805.5 L 552 832 Z M 552 777 L 552 795 L 567.5 795 C 573 795, 576 792, 576 786 C 576 780, 573 777, 567.5 777 Z',
      },
    ],
  },
  {
    key: 'I-left',
    idx: 7,
    paths: [{ d: 'M 601 766 L 614 766 L 614 832 L 601 832 Z' }],
  },
  {
    key: 'T-mid',
    idx: 8,
    paths: [
      {
        d: 'M 625 766 L 679 766 L 674 777.5 L 658.5 777.5 L 658.5 832 L 645.5 832 L 645.5 777.5 L 630 777.5 Z',
      },
    ],
  },
  {
    key: 'I-right',
    idx: 9,
    paths: [{ d: 'M 690 766 L 703 766 L 703 832 L 690 832 Z' }],
  },
  {
    key: 'apostrophe',
    idx: 10,
    paths: [
      {
        d: 'M 725 759 C 734.5 759, 736 766, 734 774 C 732 781.5, 725.5 786, 718 788 C 722.5 781.5, 724 776, 723.5 770.5 C 723.2 764, 722.5 760.5, 725 759 Z',
      },
    ],
  },
  {
    key: '2',
    idx: 11,
    paths: [
      {
        d: 'M 747.5 783 C 750.5 770, 759 765, 770.5 765 C 785.5 765, 793.5 772.5, 793.5 784 C 793.5 795, 786.5 802, 774.5 811.5 L 763 820.5 L 794.5 820.5 L 790.5 832 L 745 832 L 745 821.5 L 767 803.5 C 776.5 795.5, 780.5 790.5, 780.5 784.5 C 780.5 778.5, 776.5 775.5, 770 775.5 C 763 775.5, 759 778.5, 756.5 785.5 Z',
      },
    ],
  },
  {
    key: '7',
    idx: 12,
    paths: [
      {
        d: 'M 804 766 L 854 766 L 849.5 777.5 L 823 832 L 809 832 L 835.5 777.5 L 804 777.5 Z',
      },
    ],
  },
];

const STAR_PATH =
  'M 341 166 Q 341 207 387 213 Q 341 219 341 260 Q 341 219 295 213 Q 341 207 341 166 Z';
const LEFT_FILAMENT_PATH =
  'M 382 418 C 346 438, 312 464, 286 492 C 316 468, 348 446, 382 430 Z';
const BACK_ORBIT_PATH =
  'M 556 396 C 646 352, 738 350, 756 385 C 774 420, 706 506, 594 594 C 694 498, 740 426, 724 396 C 708 368, 634 374, 556 414 Z';
const SWOOSH_PATH =
  'M 346 436 C 286 478, 246 528, 246 554 C 246 572, 274 570, 336 546 C 444 502, 596 396, 760 232 L 768 240 C 606 408, 452 522, 334 572 C 252 606, 212 602, 212 572 C 212 538, 266 482, 346 436 Z';
const SWOOSH_SHADOW_PATH =
  'M 378 538 C 484 494, 594 416, 675 338 L 683 354 C 598 434, 488 512, 382 556 Z';

/**
 * Canonical TECHNORITI '27 emblem matching the animated intro logo.
 * Automatically adapts contrast for dark (#000) and light (#fff) surfaces.
 * @param {object} [props]
 * @param {string} [props.className]
 * @param {import('react').CSSProperties} [props.style]
 * @param {'dark' | 'light'} [props.variant]
 * @param {string} [props.ariaLabel]
 * @param {boolean} [props.ariaHidden]
 */
export function TechnoritiEmblem({
  className = '',
  style = undefined,
  variant = undefined,
  ariaLabel = "TECHNORITI '27 Logo",
  ariaHidden = true,
}) {
  const { isLight } = useTheme();
  const useLightPalette = variant ? variant === 'light' : Boolean(isLight);
  const uid = useId().replace(/:/g, '');

  const tMainGradId = `te-main-${uid}`;
  const tLeftGradId = `te-left-${uid}`;
  const tSpearShadeId = `te-spear-${uid}`;
  const orbitBackGradId = `te-orbit-${uid}`;
  const swooshGradId = `te-swoosh-${uid}`;
  const rocketLitGradId = `te-rlit-${uid}`;
  const rocketShadeGradId = `te-rshade-${uid}`;
  const clipMonoId = `te-clip-${uid}`;

  return (
    <svg
      viewBox="195 140 650 515"
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="geometricPrecision"
      className={className}
      style={style}
      role={ariaHidden ? undefined : 'img'}
      aria-hidden={ariaHidden || undefined}
      aria-label={ariaHidden ? undefined : ariaLabel}
    >
      <defs>
        <linearGradient id={tMainGradId} x1="25%" y1="26%" x2="64%" y2="66%">
          <stop offset="0%" stopColor={useLightPalette ? '#1E1B4B' : '#FFFFFF'} />
          <stop offset="38%" stopColor={useLightPalette ? '#312E81' : '#F6F8FF'} />
          <stop offset="72%" stopColor={useLightPalette ? '#4F46E5' : '#BAC8FF'} />
          <stop offset="100%" stopColor={useLightPalette ? '#7C3AED' : '#7A8CF2'} />
        </linearGradient>

        <linearGradient id={tLeftGradId} x1="36%" y1="36%" x2="54%" y2="72%">
          <stop offset="0%" stopColor={useLightPalette ? '#312E81' : '#E3EAFF'} />
          <stop offset="50%" stopColor={useLightPalette ? '#4338CA' : '#EDF2FF'} />
          <stop offset="100%" stopColor={useLightPalette ? '#6D28D9' : '#8395F5'} />
        </linearGradient>

        <linearGradient id={tSpearShadeId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={useLightPalette ? '#4F46E5' : '#8A9CF8'} />
          <stop offset="100%" stopColor={useLightPalette ? '#3730A3' : '#5869DE'} />
        </linearGradient>

        <linearGradient id={orbitBackGradId} x1="56%" y1="36%" x2="62%" y2="62%">
          <stop offset="0%" stopColor={useLightPalette ? '#4338CA' : '#485CE0'} />
          <stop offset="48%" stopColor={useLightPalette ? '#7C3AED' : '#7949F2'} />
          <stop offset="82%" stopColor={useLightPalette ? '#9333EA' : '#8C52EB'} />
          <stop offset="100%" stopColor={useLightPalette ? '#0891B2' : '#56D4D8'} />
        </linearGradient>

        <linearGradient id={swooshGradId} x1="22%" y1="60%" x2="78%" y2="24%">
          <stop offset="0%" stopColor={useLightPalette ? '#4F46E5' : '#F2F6FF'} />
          <stop offset="45%" stopColor={useLightPalette ? '#7C3AED' : '#FFFFFF'} />
          <stop offset="100%" stopColor={useLightPalette ? '#06B6D4' : '#E4ECFF'} />
        </linearGradient>

        <linearGradient id={rocketLitGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={useLightPalette ? '#1E1B4B' : '#FFFFFF'} />
          <stop offset="70%" stopColor={useLightPalette ? '#4338CA' : '#EDF2FF'} />
          <stop offset="100%" stopColor={useLightPalette ? '#6366F1' : '#C8D4FF'} />
        </linearGradient>

        <linearGradient id={rocketShadeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={useLightPalette ? '#6366F1' : '#CED9FF'} />
          <stop offset="55%" stopColor={useLightPalette ? '#7C3AED' : '#8F9FF8'} />
          <stop offset="100%" stopColor={useLightPalette ? '#4F46E5' : '#6475E2'} />
        </linearGradient>

        <clipPath id={clipMonoId}>
          {MONOGRAM_PATHS.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </clipPath>
      </defs>

      <path d={LEFT_FILAMENT_PATH} fill={useLightPalette ? '#4F46E5' : '#6A7CEB'} opacity="0.65" />
      <path d={BACK_ORBIT_PATH} fill={`url(#${orbitBackGradId})`} />

      <path d={STAR_PATH} fill={useLightPalette ? '#7C3AED' : '#FFFFFF'} />

      <g>
        <path d={MONOGRAM_PATHS[1]} fill={`url(#${tLeftGradId})`} />
        <path
          d="M 485 576 L 496 576 L 516 596 L 516 610 L 485 641 Z"
          fill={`url(#${tSpearShadeId})`}
        />
        <path d={MONOGRAM_PATHS[0]} fill={`url(#${tMainGradId})`} />
        <g clipPath={`url(#${clipMonoId})`}>
          <path
            d={SWOOSH_SHADOW_PATH}
            fill={useLightPalette ? '#0F172A' : '#28359B'}
            opacity={useLightPalette ? '0.28' : '0.48'}
          />
        </g>
      </g>

      <path d={SWOOSH_PATH} fill={`url(#${swooshGradId})`} />

      <g transform="translate(796, 200) rotate(44)">
        <path d="M -13 13 L -34 36 L -30 44 L -11 31 Z" fill={`url(#${rocketLitGradId})`} />
        <path d="M 13 13 L 34 36 L 30 44 L 11 31 Z" fill={`url(#${rocketShadeGradId})`} />
        <path d="M -9 34 L 9 34 L 12 42 L -12 42 Z" fill="#0D1128" />
        <path d="M 0 -48 C -16 -24, -18 10, -11 35 L 0 35 Z" fill={`url(#${rocketLitGradId})`} />
        <path d="M 0 -48 C 16 -24, 18 10, 11 35 L 0 35 Z" fill={`url(#${rocketShadeGradId})`} />
        <path d="M 0 15 L 3.5 43 L -3.5 43 Z" fill={useLightPalette ? '#A5B4FC' : '#5F71DF'} />
        <circle cx="0" cy="-10" r="9.5" fill="#FFFFFF" />
        <circle cx="0" cy="-10" r="7.2" fill="#060814" />
        <circle cx="-2.4" cy="-12.4" r="1.7" fill="#FFFFFF" opacity="0.9" />
      </g>
    </svg>
  );
}

const WORDMARK_SEGMENTS = {
  full: {
    viewBox: '138 748 720 110',
    clipRect: { x: 138, y: 748, width: 720, height: 110 },
    filter: () => true,
  },
  title: {
    viewBox: '138 748 572 110',
    clipRect: { x: 138, y: 748, width: 572, height: 110 },
    filter: (glyph) => glyph.idx < 10,
  },
  year: {
    viewBox: '714 748 148 110',
    clipRect: { x: 714, y: 748, width: 148, height: 110 },
    filter: (glyph) => glyph.idx >= 10,
  },
};

/**
 * Canonical TECHNORITI '27 vector wordmark matching the intro typography.
 * @param {object} [props]
 * @param {string} [props.className]
 * @param {import('react').CSSProperties} [props.style]
 * @param {'dark' | 'light'} [props.variant]
 * @param {'full' | 'title' | 'year'} [props.segment]
 * @param {boolean} [props.showDot]
 * @param {string} [props.ariaLabel]
 * @param {boolean} [props.ariaHidden]
 */
export function TechnoritiWordmark({
  className = '',
  style = undefined,
  variant = undefined,
  segment = 'full',
  showDot = false,
  ariaLabel = "TECHNORITI '27",
  ariaHidden = false,
}) {
  const { isLight } = useTheme();
  const useLightPalette = variant ? variant === 'light' : Boolean(isLight);
  const uid = useId().replace(/:/g, '');
  const gradId = `tw-grad-${uid}`;
  const starGradId = `tw-star-${uid}`;
  const dotGradId = `tw-dot-${uid}`;
  const bevelGradId = `tw-bevel-${uid}`;
  const clipId = `tw-clip-${uid}`;
  const segmentConfig = WORDMARK_SEGMENTS[segment] || WORDMARK_SEGMENTS.full;
  const segmentGlyphs = WORDMARK_GLYPHS.filter(segmentConfig.filter);

  return (
    <svg
      viewBox={segmentConfig.viewBox}
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="geometricPrecision"
      className={className}
      style={style}
      role={ariaHidden ? undefined : 'img'}
      aria-hidden={ariaHidden || undefined}
      aria-label={ariaHidden ? undefined : ariaLabel}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={useLightPalette ? '#0F172A' : '#FFFFFF'} />
          <stop offset="32%" stopColor={useLightPalette ? '#1E1B4B' : '#EEF2FF'} />
          <stop offset="68%" stopColor={useLightPalette ? '#4338CA' : '#A8B8FF'} />
          <stop offset="100%" stopColor={useLightPalette ? '#7C3AED' : '#6071E4'} />
        </linearGradient>
        <linearGradient id={starGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={useLightPalette ? '#6D28D9' : '#FFFFFF'} />
          <stop offset="100%" stopColor={useLightPalette ? '#0891B2' : '#56D4D8'} />
        </linearGradient>
        <linearGradient id={dotGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={useLightPalette ? '#312E81' : '#A8B8FF'} />
          <stop offset="52%" stopColor={useLightPalette ? '#4338CA' : '#6071E4'} />
          <stop offset="100%" stopColor={useLightPalette ? '#0891B2' : '#56D4D8'} />
        </linearGradient>
        <linearGradient id={bevelGradId} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop
            offset="0%"
            stopColor={useLightPalette ? '#818CF8' : '#FFFFFF'}
            stopOpacity={useLightPalette ? '0.18' : '0.42'}
          />
          <stop
            offset="48%"
            stopColor={useLightPalette ? '#6366F1' : '#E0E7FF'}
            stopOpacity={useLightPalette ? '0.08' : '0.14'}
          />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clipId}>
          {segmentGlyphs.flatMap((glyph) =>
            glyph.paths
              .filter((p) => !p.isStar)
              .map((p, pIdx) => (
                <path key={`clip-${glyph.key}-${pIdx}`} d={p.d} />
              ))
          )}
        </clipPath>
      </defs>
      <g>
        {segmentGlyphs.map((glyph) =>
          glyph.paths.map((p, pIdx) =>
            p.isStar ? (
              <path
                key={`${glyph.key}-${pIdx}`}
                d={p.d}
                fill={`url(#${starGradId})`}
              />
            ) : (
              <path
                key={`${glyph.key}-${pIdx}`}
                d={p.d}
                fill={`url(#${gradId})`}
                fillRule={p.fillRule}
              />
            )
          )
        )}
      </g>
      <g clipPath={`url(#${clipId})`} pointerEvents="none">
        <rect
          x={segmentConfig.clipRect.x}
          y={segmentConfig.clipRect.y}
          width={segmentConfig.clipRect.width}
          height={segmentConfig.clipRect.height}
          fill={`url(#${bevelGradId})`}
        />
      </g>
      {segment === 'year' && showDot && (
        <circle cx="846" cy="824" r="8" fill={`url(#${dotGradId})`} />
      )}
    </svg>
  );
}

export default TechnoritiEmblem;
