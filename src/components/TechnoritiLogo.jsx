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
        // Continuous Shirorekha over T + Devanagari curved left hook + sharp bottom tail
        d: 'M 140 755 L 214 755 L 214 767 L 184 767 L 184 824 C 184 841, 173 851, 158 855 C 166 845, 170 835, 170 822 L 170 767 L 154 767 C 146 767, 142 773, 138 781 C 134 771, 135 761, 140 755 Z',
      },
    ],
  },
  {
    key: 'E',
    idx: 1,
    paths: [
      {
        // Connected top bar + calligraphic E stroke
        d: 'M 212 755 L 266 755 L 266 767 L 226 767 L 226 789 L 256 789 L 251 800 L 226 800 L 226 820 L 263 820 L 257 832 L 224 832 C 215 832, 212 826, 212 816 L 212 755 Z',
      },
    ],
  },
  {
    key: 'C',
    idx: 2,
    paths: [
      {
        // Connected top bar + sharp curved C
        d: 'M 264 755 L 320 755 L 320 767 L 296 767 C 286 767, 282 776, 282 795 C 282 814, 286 821, 297 821 C 304 821, 311 819, 318 816 L 314 829 C 306 832, 299 833, 292 833 C 274 833, 268 818, 268 795 C 268 778, 272 769, 279 767 L 264 767 Z',
      },
    ],
  },
  {
    key: 'H',
    idx: 3,
    paths: [
      {
        // Samarkan signature split-arch H with Devanagari bottom curve
        d: 'M 318 755 L 386 755 L 386 767 L 379 767 L 379 823 C 379 839, 370 849, 357 853 C 363 844, 366 835, 366 822 L 366 798 L 357 798 L 357 816 L 347 816 L 347 798 L 339 798 L 339 832 L 326 832 L 326 767 L 318 767 Z M 339 767 L 339 788 L 347 788 L 347 773 L 357 773 L 357 788 L 366 788 L 366 767 Z',
      },
    ],
  },
  {
    key: 'N',
    idx: 4,
    paths: [
      {
        // Connected top bar + sharp N with lower curve
        d: 'M 384 755 L 452 755 L 452 767 L 446 767 L 446 824 C 446 836, 440 844, 430 848 C 433 840, 434 832, 434 822 L 407 784 L 407 832 L 394 832 L 394 767 L 384 767 Z M 407 767 L 434 805 L 434 767 Z',
      },
    ],
  },
  {
    key: 'O',
    idx: 5,
    paths: [
      {
        // Samarkan signature split-circle O (left arc + right arc + center vertical bar)
        d: 'M 450 755 L 534 755 L 534 767 L 502 767 C 519 770, 529 782, 529 799 C 529 818, 514 833, 492 833 C 470 833, 455 818, 455 799 C 455 782, 465 770, 482 767 L 450 767 Z M 488 776 C 476 778, 469 787, 469 799 C 469 811, 476 820, 488 822 Z M 496 776 L 496 822 C 508 820, 515 811, 515 799 C 515 787, 508 778, 496 776 Z',
      },
    ],
  },
  {
    key: 'R',
    idx: 6,
    paths: [
      {
        // Connected top bar + calligraphic R with elongated curved leg
        d: 'M 532 755 L 596 755 L 596 767 L 584 767 C 590 771, 593 778, 593 786 C 593 797, 586 804, 575 806 L 596 835 C 588 835, 581 832, 576 825 L 560 806 L 552 806 L 552 832 L 539 832 L 539 767 L 532 767 Z M 552 767 L 552 795 L 569 795 C 576 795, 580 791, 580 785 C 580 778, 576 767, 569 767 Z',
      },
    ],
  },
  {
    key: 'I-left',
    idx: 7,
    paths: [
      {
        // Connected top bar + curved bottom tail I
        d: 'M 594 755 L 622 755 L 622 767 L 615 767 L 615 824 C 615 838, 607 847, 596 851 C 600 843, 602 835, 602 823 L 602 767 L 594 767 Z',
      },
    ],
  },
  {
    key: 'T-mid',
    idx: 8,
    paths: [
      {
        // Connected top bar + mid T with curved bottom hook
        d: 'M 620 755 L 680 755 L 680 767 L 657 767 L 657 824 C 657 838, 649 847, 638 851 C 642 843, 644 835, 644 823 L 644 767 L 620 767 Z',
      },
    ],
  },
  {
    key: 'I-right',
    idx: 9,
    paths: [
      {
        // Connected top bar + curved bottom tail I
        d: 'M 678 755 L 708 755 L 708 767 L 701 767 L 701 824 C 701 838, 693 847, 682 851 C 686 843, 688 835, 688 823 L 688 767 L 678 767 Z',
      },
    ],
  },
  {
    key: 'apostrophe',
    idx: 10,
    paths: [
      {
        // Devanagari-styled comma/apostrophe matching top bar height
        d: 'M 720 753 C 731 753, 733 761, 730 771 C 728 779, 720 785, 712 787 C 717 780, 719 774, 718 767 C 718 760, 717 755, 720 753 Z',
      },
    ],
  },
  {
    key: '2',
    idx: 11,
    paths: [
      {
        // Bold Samarkan-styled '2' with extended Shirorekha above
        d: 'M 738 755 L 798 755 L 798 767 L 779 767 C 789 770, 795 777, 795 787 C 795 798, 787 805, 773 814 L 761 821 L 796 821 L 791 832 L 742 832 L 742 821 L 766 805 C 776 798, 781 793, 781 787 C 781 780, 776 775, 768 775 C 760 775, 755 779, 752 787 L 741 783 C 744 774, 749 769, 756 767 L 738 767 Z',
      },
    ],
  },
  {
    key: '7',
    idx: 12,
    paths: [
      {
        // Bold Samarkan-styled '7' with extended right Shirorekha tip
        d: 'M 796 755 L 860 755 L 855 767 L 825 832 L 810 832 L 838 767 L 796 767 Z',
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
    viewBox: '132 746 734 114',
    clipRect: { x: 132, y: 746, width: 734, height: 114 },
    filter: () => true,
  },
  title: {
    viewBox: '132 746 580 114',
    clipRect: { x: 132, y: 746, width: 580, height: 114 },
    filter: (glyph) => glyph.idx < 10,
  },
  year: {
    viewBox: '710 746 156 114',
    clipRect: { x: 710, y: 746, width: 156, height: 114 },
    filter: (glyph) => glyph.idx >= 10,
  },
};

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
                fillRule={p.fillRule || 'evenodd'}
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
        <circle cx="852" cy="824" r="8" fill={`url(#${dotGradId})`} />
      )}
    </svg>
  );
}

export default TechnoritiEmblem;