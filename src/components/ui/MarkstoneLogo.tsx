import React from 'react';
import compactBlack from '../../assets/brand/logos/Markstone-compact-black.svg';
import compactColour from '../../assets/brand/logos/Markstone-compact-colour.svg';
import compactReverse from '../../assets/brand/logos/Markstone-compact-reverse.svg';
import compactWhite from '../../assets/brand/logos/Markstone-compact-white.svg';
import primaryBlack from '../../assets/brand/logos/Markstone-primary-black.svg';
import primaryColour from '../../assets/brand/logos/Markstone-primary-colour.svg';
import primaryReverse from '../../assets/brand/logos/Markstone-primary-reverse.svg';
import primaryWhite from '../../assets/brand/logos/Markstone-primary-white.svg';
import stackedBlack from '../../assets/brand/logos/Markstone-stacked-black.svg';
import stackedColour from '../../assets/brand/logos/Markstone-stacked-colour.svg';
import stackedReverse from '../../assets/brand/logos/Markstone-stacked-reverse.svg';
import stackedWhite from '../../assets/brand/logos/Markstone-stacked-white.svg';
import symbolBlack from '../../assets/brand/logos/Markstone-symbol-black.svg';
import symbolColour from '../../assets/brand/logos/Markstone-symbol-colour.svg';
import symbolReverse from '../../assets/brand/logos/Markstone-symbol-reverse.svg';
import symbolWhite from '../../assets/brand/logos/Markstone-symbol-white.svg';
import wordmarkBlack from '../../assets/brand/logos/Markstone-wordmark-black.svg';
import wordmarkColour from '../../assets/brand/logos/Markstone-wordmark-colour.svg';
import wordmarkReverse from '../../assets/brand/logos/Markstone-wordmark-reverse.svg';
import wordmarkWhite from '../../assets/brand/logos/Markstone-wordmark-white.svg';

export type LogoLayout = 'primary' | 'compact' | 'stacked' | 'wordmark' | 'symbol' | 'micro';
export type LogoTreatment = 'colour' | 'reverse' | 'black' | 'white';
export type LogoBackground = 'light' | 'dark' | 'print-light' | 'print-dark';

/** Intrinsic dimensions of supplied SVG masters for aspect-ratio reservation. */
export const LOGO_INTRINSIC: Record<Exclude<LogoLayout, 'micro'>, { width: number; height: number }> = {
  primary: { width: 1422, height: 349 },
  compact: { width: 1291, height: 210 },
  stacked: { width: 1054, height: 678 },
  wordmark: { width: 1028, height: 168 },
  symbol: { width: 362, height: 349 },
};

/** Minimum artwork width in CSS px from Markstone Brand Guidelines Section 5. */
export const LOGO_MIN_WIDTH_PX: Record<LogoLayout, number> = {
  primary: 320,
  stacked: 240,
  compact: 140,
  wordmark: 100,
  symbol: 40,
  micro: 16,
};

const SVG_ASSETS: Record<Exclude<LogoLayout, 'micro'>, Record<LogoTreatment, string>> = {
  primary: {
    colour: primaryColour,
    reverse: primaryReverse,
    black: primaryBlack,
    white: primaryWhite,
  },
  compact: {
    colour: compactColour,
    reverse: compactReverse,
    black: compactBlack,
    white: compactWhite,
  },
  stacked: {
    colour: stackedColour,
    reverse: stackedReverse,
    black: stackedBlack,
    white: stackedWhite,
  },
  wordmark: {
    colour: wordmarkColour,
    reverse: wordmarkReverse,
    black: wordmarkBlack,
    white: wordmarkWhite,
  },
  symbol: {
    colour: symbolColour,
    reverse: symbolReverse,
    black: symbolBlack,
    white: symbolWhite,
  },
};

/**
 * Selects the compliant Markstone logo layout for the available slot dimensions.
 * Never squeezes a layout below its minimum width threshold.
 */
export function resolveLogoLayout(
  requested: LogoLayout,
  availableWidth?: number,
  availableHeight?: number,
): LogoLayout {
  let layout = requested;
  if (typeof availableWidth === 'number') {
    if (layout === 'primary' && availableWidth < LOGO_MIN_WIDTH_PX.primary) {
      layout = 'compact';
    }
    if (layout === 'stacked' && availableWidth < LOGO_MIN_WIDTH_PX.stacked) {
      layout = 'compact';
    }
    if (layout === 'compact' && availableWidth < LOGO_MIN_WIDTH_PX.compact) {
      layout = availableWidth >= LOGO_MIN_WIDTH_PX.symbol ? 'symbol' : 'micro';
    }
    if (layout === 'wordmark' && availableWidth < LOGO_MIN_WIDTH_PX.wordmark) {
      layout = availableWidth >= LOGO_MIN_WIDTH_PX.symbol ? 'symbol' : 'micro';
    }
    if (layout === 'symbol' && availableWidth < LOGO_MIN_WIDTH_PX.symbol) {
      layout = 'micro';
    }
  }
  if (typeof availableHeight === 'number') {
    // A 44px bar or narrow slot cannot fit tall stacked artwork cleanly
    if (layout === 'stacked' && availableHeight < 64) {
      layout = 'compact';
    }
    if (layout === 'symbol' && availableHeight < 36) {
      layout = 'micro';
    }
  }
  return layout;
}

export function resolveLogoTreatment(
  treatment?: LogoTreatment,
  background?: LogoBackground,
  inverted?: boolean,
): LogoTreatment {
  if (treatment) return treatment;
  if (background === 'dark') return 'reverse';
  if (background === 'print-light') return 'black';
  if (background === 'print-dark') return 'white';
  if (inverted) return 'reverse';
  return 'colour';
}

export interface MarkstoneLogoProps {
  layout?: LogoLayout;
  treatment?: LogoTreatment;
  availableWidth?: number;
  availableHeight?: number;
  background?: LogoBackground;
  accessibilityLabel?: string;
  decorative?: boolean;
  /** Backwards-compatible props from legacy shell callers */
  collapsed?: boolean;
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  width?: number;
  height?: number;
  clearSpace?: boolean;
  className?: string;
}

/**
 * Adaptive Markstone brand mark using supplied outlined SVG masters.
 * Enforces minimum width fallbacks, preserves aspect ratio, and never applies CSS tints.
 */
export const MarkstoneLogo: React.FC<MarkstoneLogoProps> = ({
  layout,
  treatment,
  availableWidth,
  availableHeight,
  background,
  accessibilityLabel = 'Markstone',
  decorative = false,
  collapsed = false,
  compact = false,
  size = 'md',
  inverted = false,
  width,
  height,
  clearSpace = false,
  className = '',
}) => {
  const requestedLayout: LogoLayout =
    layout ?? (collapsed || compact ? 'micro' : 'compact');
  const effectiveLayout = resolveLogoLayout(
    requestedLayout,
    availableWidth ?? width,
    availableHeight ?? height,
  );
  const effectiveTreatment = resolveLogoTreatment(treatment, background, inverted);

  if (effectiveLayout === 'micro') {
    const px = width ?? height ?? (size === 'sm' ? 24 : 32);
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
        style={clearSpace ? { padding: Math.max(4, Math.round(px * 0.2)) } : undefined}
      >
        <img
          src="/favicon.svg"
          width={px}
          height={px}
          alt={decorative ? '' : accessibilityLabel}
          aria-hidden={decorative ? true : undefined}
          draggable={false}
          className="block shrink-0 object-contain"
        />
      </span>
    );
  }

  const intrinsic = LOGO_INTRINSIC[effectiveLayout];
  const ratio = intrinsic.width / intrinsic.height;
  const defaultWidth =
    effectiveLayout === 'primary'
      ? 320
      : effectiveLayout === 'compact'
        ? size === 'sm'
          ? 142
          : size === 'lg'
            ? 196
            : 174
        : effectiveLayout === 'stacked'
          ? 240
          : effectiveLayout === 'wordmark'
            ? 112
            : 40;

  const targetW = width ?? (height ? Math.round(height * ratio) : defaultWidth);
  const targetH = height ?? Math.round(targetW / ratio);
  const padPx = clearSpace ? Math.max(4, Math.round(targetH * 0.2)) : 0;

  return (
    <span
      className={`inline-flex items-center shrink-0 select-none ${className}`}
      style={padPx > 0 ? { padding: `${padPx}px` } : undefined}
    >
      <img
        src={SVG_ASSETS[effectiveLayout][effectiveTreatment]}
        width={targetW}
        height={targetH}
        alt={decorative ? '' : accessibilityLabel}
        aria-hidden={decorative ? true : undefined}
        draggable={false}
        style={{ width: `${targetW}px`, height: `${targetH}px` }}
        className="block shrink-0 object-contain"
      />
    </span>
  );
};
