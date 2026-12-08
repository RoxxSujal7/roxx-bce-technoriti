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
        d: 'M 142 778 Q 147 755, 169 755 L 208 755 L 202 766 L 182 766 L 182 824 Q 182 846, 159 853 Q 169 840, 169 822 L 169 766 L 157 766 Q 148 766, 142 778 Z',
      },
    ],
  },
  {
    key: 'E',
    idx: 1,
    paths: [
      {
        d: 'M 250 776 L 222 776 Q 214 776, 214 785 L 214 793 L 244 793 L 240 803 L 214 803 L 214 812 Q 214 820, 224 820 L 253 820 L 247 831 L 218 831 Q 202 831, 202 812 L 202 785 Q 202 766, 220 766 L 255 766 Z',
      },
    ],
  },
  {
    key: 'C',
    idx: 2,
    paths: [
      {
        d: 'M 307 779 Q 298 776, 286 776 Q 273 776, 273 799 Q 273 821, 286 821 Q 298 821, 307 818 L 303 829 Q 293 832, 282 832 Q 260 832, 260 799 Q 260 766, 282 766 Q 294 766, 309 770 Z',
      },
    ],
  },
  {
    key: 'H',
    idx: 3,
    paths: [
      {
        d: 'M 314 766 L 331 766 L 331 793 L 357 793 L 357 766 L 370 766 L 370 824 Q 370 844, 352 851 Q 358 839, 358 824 L 358 803 L 331 803 L 331 831 L 318 831 L 318 775 Q 318 769, 314 766 Z',
      },
    ],
  },
  {
    key: 'N',
    idx: 4,
    paths: [
      {
        d: 'M 380 831 L 380 766 L 393 766 L 423 812 L 423 766 L 435 766 L 435 831 L 423 831 L 392 784 L 392 831 Z',
      },
    ],
  },
  {
    key: 'O',
    idx: 5,
    paths: [
      {
        d: 'M 474 765 A 33 33 0 0 0 474 832 Z M 470 776 L 470 821 A 22 22 0 0 1 470 776 Z',
        fillRule: 'evenodd',
      },
      {
        d: 'M 480 765 A 33 33 0 0 1 480 832 Z M 484 776 L 484 821 A 22 22 0 0 0 484 776 Z',
        fillRule: 'evenodd',
      },
      {
        d: 'M 460 791 Q 460 798 467 799 Q 460 800 460 807 Q 460 800 453 799 Q 460 798 460 791 Z',
        isStar: true,
      },
    ],
  },
  {
    key: 'R',
    idx: 6,
    paths: [
      {
        d: 'M 518 831 L 518 766 L 549 766 Q 567 766, 567 785 Q 567 800, 551 804 L 573 831 L 557 831 L 538 805 L 530 805 L 530 831 Z M 530 776 L 530 795 L 547 795 Q 555 795, 555 786 Q 555 776, 547 776 Z',
      },
    ],
  },
  {
    key: 'I-left',
    idx: 7,
    paths: [{ d: 'M 584 766 L 597 766 L 597 831 L 584 831 Z' }],
  },
  {
    key: 'T-mid',
    idx: 8,
    paths: [
      {
        d: 'M 611 766 L 667 766 L 662 777 L 645 777 L 645 831 L 632 831 L 632 777 L 616 777 Z',
      },
    ],
  },
  {
    key: 'I-right',
    idx: 9,
    paths: [{ d: 'M 681 766 L 694 766 L 694 831 L 681 831 Z' }],
  },
  {
    key: 'apostrophe',
    idx: 10,
    paths: [
      {
        d: 'M 718 756 Q 731 756, 729 771 Q 727 782, 715 788 Q 721 778, 718 769 Z',
      },
    ],
  },
  {
    key: '2',
    idx: 11,
    paths: [
      {
        d: 'M 740 777 Q 746 757, 766 757 Q 786 757, 786 776 Q 786 790, 770 802 L 752 819 L 789 819 L 785 831 L 737 831 L 737 820 L 762 796 Q 773 786, 773 777 Q 773 768, 764 768 Q 753 768, 749 779 Z',
      },
    ],
  },
  {
    key: '7',
    idx: 12,
    paths: [
      {
        d: 'M 799 757 L 850 757 L 845 768 L 817 831 L 803 831 L 831 768 L 799 768 Z',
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
        <path d="M 0 15 L 3.5 43 L -3.5 43 Z" fill={useLightPalette ? '#312E81' : '#5F71DF'} />
        <circle cx="0" cy="-10" r="9.5" fill="#FFFFFF" />
        <circle cx="0" cy="-10" r="7.2" fill="#060814" />
        <circle cx="-2.4" cy="-12.4" r="1.7" fill="#FFFFFF" opacity="0.9" />
      </g>
    </svg>
  );
}

/**
 * Canonical TECHNORITI '27 vector wordmark matching the intro typography.
 * @param {object} [props]
 * @param {string} [props.className]
 * @param {import('react').CSSProperties} [props.style]
 * @param {'dark' | 'light'} [props.variant]
 * @param {string} [props.ariaLabel]
 */
export function TechnoritiWordmark({
  className = '',
  style = undefined,
  variant = undefined,
  ariaLabel = "TECHNORITI '27",
}) {
  const { isLight } = useTheme();
  const useLightPalette = variant ? variant === 'light' : Boolean(isLight);
  const uid = useId().replace(/:/g, '');
  const gradId = `tw-grad-${uid}`;

  return (
    <svg
      viewBox="136 748 722 110"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={useLightPalette ? '#1E1B4B' : '#FFFFFF'} />
          <stop offset="40%" stopColor={useLightPalette ? '#312E81' : '#F5F8FF'} />
          <stop offset="72%" stopColor={useLightPalette ? '#4F46E5' : '#9CAEFF'} />
          <stop offset="100%" stopColor={useLightPalette ? '#7C3AED' : '#5D6EE2'} />
        </linearGradient>
      </defs>
      <g>
        {WORDMARK_GLYPHS.map((glyph) =>
          glyph.paths.map((p, pIdx) =>
            p.isStar ? (
              <path
                key={`${glyph.key}-${pIdx}`}
                d={p.d}
                fill={useLightPalette ? '#7C3AED' : '#FFFFFF'}
              />
            ) : (
              <path
                key={`${glyph.key}-${pIdx}`}
                d={p.d}
                fill={`url(#${gradId})`}
                fillRule={p.fillRule}
                stroke={useLightPalette ? '#312E81' : '#DCE5FF'}
                strokeWidth="1.15"
                strokeLinejoin="round"
              />
            )
          )
        )}
      </g>
    </svg>
  );
}

export default TechnoritiEmblem;
