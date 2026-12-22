export type NumeralMode = 'western' | 'indic';

const EASTERN_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const WESTERN_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function formatNumeral(val: string | number | null | undefined, mode: NumeralMode): string {
  if (val === undefined || val === null || val === '') return '';
  const str = String(val);
  if (mode === 'western') return str;
  return str.replace(/[0-9]/g, (d) => EASTERN_DIGITS[parseInt(d, 10)]);
}

export function getDisplayDigit(digit: string, mode: NumeralMode): string {
  if (mode === 'western') return digit;
  const num = parseInt(digit, 10);
  if (!Number.isNaN(num) && num >= 0 && num <= 9) {
    return EASTERN_DIGITS[num];
  }
  return digit;
}
