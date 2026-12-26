import type { CurrencyCode } from '../types/models';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  label: string;
  locale: string;
  decimals: number;
}

export const CURRENCY_OPTIONS: CurrencyConfig[] = [
  { code: 'COP', symbol: '$', label: 'Peso colombiano (COP)', locale: 'es-CO', decimals: 0 },
  { code: 'MXN', symbol: '$', label: 'Peso mexicano (MXN)', locale: 'es-MX', decimals: 0 },
  { code: 'USD', symbol: '$', label: 'Dólar (USD)', locale: 'es-US', decimals: 2 },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)', locale: 'es-ES', decimals: 2 },
  { code: 'PEN', symbol: 'S/', label: 'Sol peruano (PEN)', locale: 'es-PE', decimals: 2 },
];

export function getCurrencyConfig(code: CurrencyCode): CurrencyConfig {
  return CURRENCY_OPTIONS.find((c) => c.code === code) ?? CURRENCY_OPTIONS[0];
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const cfg = getCurrencyConfig(currency);
  const rounded = cfg.decimals === 0 ? Math.round(amount) : amount;
  try {
    return new Intl.NumberFormat(cfg.locale, {
      style: 'currency',
      currency: cfg.code,
      minimumFractionDigits: cfg.decimals,
      maximumFractionDigits: cfg.decimals,
    }).format(rounded);
  } catch {
    return `${cfg.symbol}${rounded.toLocaleString('es')}`;
  }
}

/**
 * Parses money tokens like "45.000", "45,000", "1.250,50", "12.50", "20 mil", "15k".
 */
export function parseMoneyToken(raw: string): number | undefined {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned) return undefined;

  const numOnly = cleaned.replace(/^(cop|usd|mxn|eur|pen|s\/|\$|€)/i, '');
  if (!numOnly) return undefined;

  let multiplier = 1;
  let core = numOnly;
  if (core.endsWith('mil')) {
    multiplier = 1000;
    core = core.slice(0, -3);
  } else if (core.endsWith('k')) {
    multiplier = 1000;
    core = core.slice(0, -1);
  } else if (core.endsWith('m') || core.endsWith('millon') || core.endsWith('millón')) {
    multiplier = 1_000_000;
    core = core.replace(/(mill[oó]n|m)$/, '');
  }

  // Handle thousand vs decimal separators carefully
  const hasDot = core.includes('.');
  const hasComma = core.includes(',');

  let normalized = core;
  if (hasDot && hasComma) {
    // Whichever appears last is the decimal separator
    if (core.lastIndexOf(',') > core.lastIndexOf('.')) {
      normalized = core.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = core.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = core.split('.');
    // e.g. 45.000 or 1.200.000 => thousands separators
    if (parts.length > 2 || parts[parts.length - 1].length === 3) {
      normalized = core.replace(/\./g, '');
    }
  } else if (hasComma) {
    const parts = core.split(',');
    if (parts.length > 2 || parts[parts.length - 1].length === 3) {
      normalized = core.replace(/,/g, '');
    } else {
      normalized = core.replace(',', '.');
    }
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return parsed * multiplier;
}
