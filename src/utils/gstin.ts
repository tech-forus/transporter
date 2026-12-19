// GSTIN rules for the signup form (same as the shipper site: state code, PAN shape, check digit). Telangana is 36, Andhra Pradesh 37.
// True while what's typed so far can still become a valid GSTIN (2 digits, 5 letters, 4 digits, letter, 1-9/A-Z, Z, letter/digit).
const GSTIN_SLOTS = [/\d/, /\d/, /[A-Z]/, /[A-Z]/, /[A-Z]/, /[A-Z]/, /[A-Z]/, /\d/, /\d/, /\d/, /\d/, /[A-Z]/, /[1-9A-Z]/, /Z/, /[0-9A-Z]/];
export const isGstinPrefix = (gst: string): boolean => [...gst].every((ch, i) => GSTIN_SLOTS[i]?.test(ch));

export const validateGST = (gst: string): string => {
  if (!gst) return 'GST number is required';
  const gstUpper = gst.toUpperCase().replace(/\s+/g, '');
  if (gstUpper.length !== 15) return 'GST must be exactly 15 characters';
  if (!/^[A-Z0-9]+$/.test(gstUpper)) return 'GST can only contain letters (A-Z) and digits (0-9)';

  const stateCode = gstUpper.substring(0, 2);
  const validStateCodes = new Set([
    '01', '02', '03', '04', '05', '06', '07', '08', '09', '10',
    '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
    '21', '22', '23', '24', '25', '26', '27', '28', '29', '30',
    '31', '32', '33', '34', '35', '36', '37', '38', '97', '99'
  ]);
  if (!validStateCodes.has(stateCode)) {
    return 'Invalid state code in GST (must be between 01 and 38, 97, or 99)';
  }

  const panPart = gstUpper.substring(2, 12);
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panPart)) {
    return 'Invalid PAN format in GST (positions 3–12 must be AAAAA9999A)';
  }

  const entityCode = gstUpper.charAt(12);
  if (!/^[1-9A-Z]$/.test(entityCode)) {
    return 'Entity code (position 13) must be a number (1-9) or letter (A-Z)';
  }

  const defaultChar = gstUpper.charAt(13);
  if (defaultChar !== 'Z') {
    return 'Character at position 14 must be Z';
  }

  const checksumChar = gstUpper.charAt(14);
  if (!/^[0-9A-Z]$/.test(checksumChar)) {
    return 'Invalid checksum digit (must be 0–9 or A–Z)';
  }

  const charset = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const ch = gstUpper.charAt(i);
    const charValue = charset.indexOf(ch);
    if (charValue === -1) return 'GST contains invalid character';
    const weight = (i % 2 === 0) ? 1 : 2;
    const product = charValue * weight;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }

  const checksumValue = (36 - (sum % 36)) % 36;
  const expectedChecksum = charset.charAt(checksumValue);
  if (checksumChar !== expectedChecksum) {
    return `GST checksum digit is invalid (expected ${expectedChecksum}, got ${checksumChar})`;
  }

  return '';
};
