import React, { useId } from 'react';
import { useTheme } from '../context/ThemeContext';

export const MONOGRAM_PATHS = [
  'M 278 278 L 685 278 L 561 402 L 561 568 L 515 522 L 515 328 L 543 300 L 535 292 L 496 331 L 353 331 L 342 342 Z',
  'M 415 355 L 496 355 L 496 576 L 516 596 L 516 610 L 485 641 L 454 610 L 454 388 L 382 388 Z',
];

export const SHIROKEKHA_PATHS = {
  full:
    'M 116 772 C 118 764, 125 761, 138 761 L 876 761 C 881 761, 884 757, 886 752 C 888 757, 891 761, 897 761 L 900 761 L 904 770 L 130 770 C 122 770, 118 775, 117 784 C 113 780, 113 776, 116 772 Z',
  title:
    'M 116 772 C 118 764, 125 761, 138 761 L 748 761 L 742 770 L 130 770 C 122 770, 118 775, 117 784 C 113 780, 113 776, 116 772 Z',
  year:
    'M 754 761 L 876 761 C 881 761, 884 757, 886 752 C 888 757, 891 761, 897 761 L 900 761 L 904 770 L 749 770 Z',
};

export const WORDMARK_GLYPHS = [
  {
    key: 'T-start',
    idx: 0,
    paths: [
      {
        d: 'M 131 763 C 134 748, 144 738, 159 733 C 150 744, 150 754, 156 763 L 175 768 L 175 824 C 175 842, 163 859, 144 873 C 154 856, 160 842, 160 824 L 160 768 L 131 768 Z',
      },
    ],
  },
  {
    key: 'E',
    idx: 1,
    paths: [
      {
        d: 'M 188 785 L 222 771 L 243 771 L 238 783 C 231 785, 224 785, 214 786 L 214 800 L 238 800 L 244 794 L 237 812 L 214 812 L 214 824 C 214 829, 217 831, 223 831 L 236 831 C 241 831, 245 828, 249 823 L 242 842 L 217 842 C 204 842, 199 835, 199 823 L 199 787 C 194 787, 191 786, 188 785 Z',
      },
    ],
  },
  {
    key: 'C',
    idx: 2,
    paths: [
      {
        d: 'M 271 774 L 301 774 L 294 792 C 288 793, 283 791, 279 789 L 273 789 C 266 789, 263 796, 263 809 C 263 822, 269 830, 282 830 C 288 830, 294 828, 300 824 L 293 842 C 287 844, 280 845, 273 845 C 254 845, 248 830, 248 809 C 248 789, 255 774, 271 774 Z',
      },
    ],
  },
  {
    key: 'H',
    idx: 3,
    paths: [
      {
        d: 'M 321 763 C 322 748, 331 738, 347 733 C 338 744, 335 754, 337 763 L 337 794 C 345 786, 355 783, 366 783 C 379 783, 386 792, 386 811 L 386 827 C 386 841, 378 852, 362 859 C 367 848, 371 839, 371 828 L 371 812 C 371 800, 365 795, 354 795 C 346 795, 340 799, 337 807 L 337 831 C 337 843, 329 852, 315 857 C 320 847, 321 838, 321 828 L 321 768 Z',
      },
      {
        d: 'M 354 800 Q 355.2 813 367 814.5 Q 355.2 816 354 829 Q 352.8 816 341 814.5 Q 352.8 813 354 800 Z',
        isStar: true,
      },
    ],
  },
  {
    key: 'N',
    idx: 4,
    paths: [
      {
        d: 'M 396 769 L 413 769 L 438 805 L 438 769 L 451 769 L 451 827 C 451 841, 444 851, 430 859 C 435 848, 438 838, 438 826 L 410 788 L 410 827 C 410 835, 412 841, 418 846 C 409 844, 399 844, 391 846 C 395 840, 396 833, 396 825 Z',
      },
    ],
  },
  {
    key: 'O',
    idx: 5,
    paths: [
      {
        d: 'M 491.5 771 L 491.5 783 C 479 785, 471 795, 471 809 C 471 823, 479 833, 491.5 835 L 491.5 846 C 469 845, 456 830, 456 809 C 456 788, 469 772, 491.5 771 Z',
      },
      {
        d: 'M 484.5 777 L 491.5 777 L 491.5 840 L 484.5 840 Z',
      },
      {
        d: 'M 496.5 771 C 519 772, 532 788, 532 809 C 532 830, 519 845, 496.5 846 L 496.5 835 C 509 833, 517 823, 517 809 C 517 795, 509 785, 496.5 783 Z',
      },
      {
        d: 'M 496.5 777 L 503.5 777 L 503.5 840 L 496.5 840 Z',
      },
    ],
  },
  {
    key: 'R',
    idx: 6,
    paths: [
      {
        d: 'M 544 769 L 598 769 C 614 769, 622 778, 622 793 C 622 806, 613 815, 597 817 L 593 817 C 603 835, 616 849, 634 857 C 643 861, 651 862, 659 860 C 647 867, 631 867, 615 860 C 597 851, 583 836, 571 817 L 559 817 L 559 831 C 559 840, 551 848, 535 853 C 541 844, 544 835, 544 825 L 544 788 L 534 783 C 536 777, 539 772, 544 769 Z M 559 783 L 559 804 L 592 804 C 602 804, 607 800, 607 794 C 607 787, 602 783, 592 783 Z',
      },
    ],
  },
  {
    key: 'I-left',
    idx: 7,
    paths: [
      {
        d: 'M 632 763 C 633 748, 641 738, 657 733 C 648 744, 646 754, 647 763 L 647 829 C 647 837, 649 842, 652 846 L 628 854 C 631 847, 632 839, 632 829 Z',
      },
    ],
  },
  {
    key: 'T-mid',
    idx: 8,
    paths: [
      {
        d: 'M 680 768 L 693 768 L 693 778 L 713 778 L 705 796 L 693 796 L 693 829 C 693 838, 695 843, 698 846 L 672 856 C 676 848, 678 840, 678 829 L 678 796 L 660 796 L 664 778 L 680 778 Z',
      },
    ],
  },
  {
    key: 'I-right',
    idx: 9,
    paths: [
      {
        d: 'M 724 763 C 725 748, 733 738, 749 733 C 740 744, 738 754, 739 763 L 739 829 C 739 837, 741 842, 744 846 L 718 858 C 722 849, 724 839, 724 829 Z',
      },
    ],
  },
  {
    key: 'apostrophe',
    idx: 10,
    paths: [
      {
        d: 'M 761 776 L 775 776 C 780 788, 777 803, 760 813 C 766 804, 767 792, 761 776 Z',
      },
    ],
  },
  {
    key: '2',
    idx: 11,
    paths: [
      {
        d: 'M 791 776 L 823 776 C 839 776, 846 787, 846 799 C 846 811, 837 820, 822 829 L 814 832 L 847 832 L 841 845 L 790 845 L 790 833 L 816 815 C 827 807, 831 802, 831 796 C 831 790, 826 787, 818 787 C 807 787, 800 793, 795 803 C 791 794, 790 785, 791 776 Z',
      },
    ],
  },
  {
    key: '7',
    idx: 12,
    paths: [
      {
        d: 'M 853 776 L 899 776 L 891 791 L 866 845 C 860 851, 854 856, 846 860 C 852 848, 858 836, 864 822 L 879 790 L 861 790 L 855 796 Z',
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
    viewBox: '110 730 798 146',
    clipRect: { x: 110, y: 730, width: 798, height: 146 },
    shirorekha: SHIROKEKHA_PATHS.full,
    filter: () => true,
  },
  title: {
    viewBox: '110 730 646 146',
    clipRect: { x: 110, y: 730, width: 646, height: 146 },
    shirorekha: SHIROKEKHA_PATHS.title,
    filter: (glyph) => glyph.idx < 10,
  },
  year: {
    viewBox: '746 730 186 146',
    clipRect: { x: 746, y: 730, width: 186, height: 146 },
    shirorekha: SHIROKEKHA_PATHS.year,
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
        <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1="736" x2="0" y2="868">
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
        <linearGradient id={bevelGradId} gradientUnits="userSpaceOnUse" x1="110" y1="730" x2="908" y2="876">
          <stop
            offset="0%"
            stopColor={useLightPalette ? '#818CF8' : '#FFFFFF'}
            stopOpacity={useLightPalette ? '0.16' : '0.35'}
          />
          <stop
            offset="48%"
            stopColor={useLightPalette ? '#6366F1' : '#E0E7FF'}
            stopOpacity={useLightPalette ? '0.07' : '0.12'}
          />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clipId}>
          <path d={segmentConfig.shirorekha} />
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
        <path d={segmentConfig.shirorekha} fill={`url(#${gradId})`} />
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
        <circle cx="914" cy="836" r="9.5" fill={`url(#${dotGradId})`} />
      )}
    </svg>
  );
}

export default TechnoritiEmblem;