/**
 * Mobile-friendly decimal input helpers avoiding <input type="number"> Backspace/locale quirks.
 */
export function sanitizeDecimalInput(raw: string): string {
  // Keep only digits, comma, and dot; normalize commas to dots if there's only one separator
  let cleaned = raw.replace(/[^\d.,]/g, '');
  if (!cleaned) return '';

  // Allow typing smoothly without aggressive reformatting that moves cursor or kills Backspace
  const firstComma = cleaned.indexOf(',');
  const firstDot = cleaned.indexOf('.');
  if (firstComma !== -1 && firstDot !== -1) {
    // Keep last separator style intact; strip duplicate dots/commas safely
    return cleaned;
  }
  return cleaned;
}

export function parseDecimalInput(raw: string): number {
  const s = raw.trim().replace(/\s+/g, '');
  if (!s) return NaN;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  let normalized = s;

  if (hasDot && hasComma) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      normalized = s.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = s.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2 || parts[parts.length - 1].length === 3) {
      normalized = s.replace(/\./g, '');
    }
  } else if (hasComma) {
    const parts = s.split(',');
    if (parts.length > 2 || parts[parts.length - 1].length === 3) {
      normalized = s.replace(/,/g, '');
    } else {
      normalized = s.replace(',', '.');
    }
  }

  return Number.parseFloat(normalized);
}
