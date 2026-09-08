'use client';

import NumberFlow, { NumberFlowGroup, useCanAnimate } from '@number-flow/react';
import type { Value, Format } from '@number-flow/react';

export { NumberFlow, NumberFlowGroup, useCanAnimate };

export type AnimatedNumberProps = {
  value: number;
  format?: 'currency' | 'decimal' | 'compact' | 'percent' | 'integer' | Format;
  prefix?: string;
  suffix?: string;
  className?: string;
  locales?: string;
  trend?: boolean | number;
  animated?: boolean;
};

export function AnimatedNumber({
  value,
  format = 'decimal',
  prefix,
  suffix,
  className,
  locales = 'en-IN',
  trend,
  animated = true
}: AnimatedNumberProps) {
  let formatOptions: Format;

  if (typeof format === 'object') {
    formatOptions = format;
  } else if (format === 'currency') {
    // If currency style is selected, we can use currency INR or prefix '₹'
    formatOptions = {
      style: 'currency',
      currency: 'INR',
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    };
  } else if (format === 'compact') {
    formatOptions = {
      notation: 'compact',
      compactDisplay: 'short',
      maximumFractionDigits: 1
    };
  } else if (format === 'percent') {
    formatOptions = {
      style: 'percent',
      minimumFractionDigits: 0,
      maximumFractionDigits: 1
    };
  } else if (format === 'integer') {
    formatOptions = {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    };
  } else {
    // Standard decimal
    formatOptions = {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    };
  }

  const resolvedTrend =
    trend === true
      ? (oldVal: number, newVal: number) => (newVal > oldVal ? 1 : newVal < oldVal ? -1 : 0)
      : typeof trend === 'number'
      ? trend
      : undefined;

  return (
    <NumberFlow
      value={isNaN(value) || !isFinite(value) ? 0 : value}
      prefix={prefix}
      suffix={suffix}
      locales={locales}
      format={formatOptions}
      trend={resolvedTrend}
      animated={animated}
      className={className}
      transformTiming={{ duration: 450, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }}
      spinTiming={{ duration: 400, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }}
      opacityTiming={{ duration: 250, easing: 'ease-out' }}
    />
  );
}

export default AnimatedNumber;

