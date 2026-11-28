export const phoneMessage = 'Enter a phone number with 7–15 digits, optionally using +, spaces, hyphens or parentheses.';
export const gstinMessage = 'Enter a 15-character Indian GSTIN, or leave it blank.';
const phoneFormat = /^\+?(?:\d|\(\d+\))(?:[ -]?(?:\d|\(\d+\)))*$/;
const gstinFormat = /^(?!00)\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z0-9]$/;

export function isContactPhone(value: string) {
  const digits = value.replace(/\D/g, '').length;
  return digits >= 7 && digits <= 15 && phoneFormat.test(value);
}

export function isOptionalGstin(value: string) {
  return !value || gstinFormat.test(value);
}
