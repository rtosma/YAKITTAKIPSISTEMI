/**
 * Turkish License Plate Validation Regex & Helper
 * Formats: 34 CTP 82, 34 CTP 820, 06 A 1234, 41 KCL 05, etc.
 */
export const TURKISH_PLATE_REGEX = /^(0[1-9]|[1-7][0-9]|8[0-1])\s?[A-Z]{1,3}\s?[0-9]{2,4}$/i;

// FLEET-1401: plakası OLMAYAN iş makineleri (jeneratör, greyder...) için
// backend'in (vehicleSchema.ts) kabul ettiği AYNI ikinci format — örn.
// "EKS-04". Backend zaten bunu kabul ediyor olsa da bu regex burada da
// EŞLEŞMEZSE form hiç GÖNDERİLMEDEN reddedilirdi (canlı doğrulandı).
export const EQUIPMENT_CODE_REGEX = /^[A-ZÇĞİÖŞÜ]{2,6}-[0-9]{1,4}$/i;

export function isValidPlate(plate: string): boolean {
  if (!plate) return false;
  const trimmed = plate.trim();
  return TURKISH_PLATE_REGEX.test(trimmed) || EQUIPMENT_CODE_REGEX.test(trimmed);
}

/**
 * TCKN (T.C. Kimlik Numarası) — backend/src/compliance/taxIdValidation.ts ile aynı algoritma.
 */
export function isValidTCKN(raw: string): boolean {
  const s = (raw || '').trim();
  if (!/^\d{11}$/.test(s)) return false;
  const d = s.split('').map(Number);
  if (d[0] === 0) return false;
  const oddSum = d[0] + d[2] + d[4] + d[6] + d[8];
  const evenSum = d[1] + d[3] + d[5] + d[7];
  const d10 = ((oddSum * 7) - evenSum) % 10;
  if (((d10 % 10) + 10) % 10 !== d[9]) return false;
  let total = 0;
  for (let i = 0; i < 10; i++) total += d[i];
  return total % 10 === d[10];
}
