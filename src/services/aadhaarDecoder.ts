import { XMLParser } from 'fast-xml-parser';
import { ungzip } from 'pako';
import type { DecodeResult, LegacyXmlData, QrFormat, SecureQrData } from '../types/aadhaar.ts';
import { base10ToBytes, bytesToHex, bytesToIso88591 } from '../utils/byteUtils.ts';

const DELIMITER = 255;
const SIGNATURE_SIZE = 256;
const HASH_SIZE = 32;

const V1_TEXT_FIELDS = [
  'emailMobileIndicator',
  'referenceId',
  'name',
  'dateOfBirth',
  'gender',
  'careOf',
  'district',
  'landmark',
  'house',
  'location',
  'pinCode',
  'postOffice',
  'state',
  'street',
  'subDistrict',
  'vtc',
] as const;

const V2_TEXT_FIELDS = [...V1_TEXT_FIELDS, 'mobileLast4'] as const;

function detectFormat(raw: string): QrFormat {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<') || trimmed.includes('PrintLetterBarcodeData')) {
    return 'legacy-xml';
  }
  if (/^\d+$/.test(trimmed) && trimmed.length > 100) {
    return 'secure-v1';
  }
  return 'unknown';
}

function parseLegacyXml(raw: string): LegacyXmlData {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
  });

  const parsed = parser.parse(raw);
  const node =
    parsed?.PrintLetterBarcodeData ??
    parsed?.['?xml']?.PrintLetterBarcodeData ??
    Object.values(parsed ?? {}).find(
      (v) => typeof v === 'object' && v !== null && 'uid' in (v as object),
    );

  const attributes: Record<string, string> = {};
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (typeof value === 'string' || typeof value === 'number') {
        attributes[key] = String(value);
      }
    }
  }

  return {
    format: 'legacy-xml',
    uid: attributes.uid,
    name: attributes.name,
    gender: attributes.gender,
    dob: attributes.dob,
    co: attributes.co,
    house: attributes.house,
    street: attributes.street,
    lm: attributes.lm,
    loc: attributes.loc,
    vtc: attributes.vtc,
    po: attributes.po,
    dist: attributes.dist,
    subdist: attributes.subdist,
    state: attributes.state,
    pc: attributes.pc,
    attributes,
  };
}

function decompressSecureBytes(compressed: Uint8Array): Uint8Array {
  try {
    return ungzip(compressed);
  } catch {
    return compressed;
  }
}

function parseSecureQr(raw: string): SecureQrData {
  const compressed = base10ToBytes(raw);
  const bytes = decompressSecureBytes(compressed);

  const isV2 = bytes.length >= 2 && bytes[0] === 86 && bytes[1] === 50;
  const format: 'secure-v1' | 'secure-v2' = isV2 ? 'secure-v2' : 'secure-v1';

  const textSegments: string[] = [];
  let segmentStart = isV2 ? 2 : 0;

  for (let i = segmentStart; i < bytes.length; i++) {
    if (bytes[i] === DELIMITER) {
      if (i > segmentStart) {
        textSegments.push(bytesToIso88591(bytes.subarray(segmentStart, i)));
      }
      segmentStart = i + 1;
    }
  }

  const indicator = Number(textSegments[0] ?? '0');
  const hasEmailHash = format === 'secure-v1' && (indicator === 1 || indicator === 3);
  const hasMobileHash = format === 'secure-v1' && (indicator === 2 || indicator === 3);

  const fieldNames = format === 'secure-v2' ? V2_TEXT_FIELDS : V1_TEXT_FIELDS;
  const fields: Record<string, string> = {};

  fieldNames.forEach((name, index) => {
    const value = textSegments[index];
    if (value !== undefined) fields[name] = value;
  });

  let tailOffset = bytes.length - SIGNATURE_SIZE;
  if (format === 'secure-v1') {
    if (hasEmailHash) tailOffset -= HASH_SIZE;
    if (hasMobileHash) tailOffset -= HASH_SIZE;
  }

  const photoStart = segmentStart < tailOffset ? segmentStart : tailOffset;
  const photoBytes = Math.max(0, tailOffset - photoStart);

  return {
    format,
    version: isV2 ? 'V2' : 'V1',
    emailMobileIndicator: fields.emailMobileIndicator,
    referenceId: fields.referenceId,
    name: fields.name,
    dateOfBirth: fields.dateOfBirth,
    gender: fields.gender,
    careOf: fields.careOf,
    district: fields.district,
    landmark: fields.landmark,
    house: fields.house,
    location: fields.location,
    pinCode: fields.pinCode,
    postOffice: fields.postOffice,
    state: fields.state,
    street: fields.street,
    subDistrict: fields.subDistrict,
    vtc: fields.vtc,
    mobileLast4: fields.mobileLast4,
    hasEmailHash,
    hasMobileHash,
    photoBytes,
    signatureBytes: SIGNATURE_SIZE,
    decompressedHexPreview: bytesToHex(bytes, 256),
    fields,
  };
}

export function decodeAadhaarQr(raw: string): DecodeResult {
  const format = detectFormat(raw);

  try {
    if (format === 'legacy-xml') {
      return { raw, format, legacy: parseLegacyXml(raw) };
    }

    if (format === 'secure-v1' || /^\d+$/.test(raw.trim())) {
      const secure = parseSecureQr(raw);
      return {
        raw,
        format: secure.format,
        secure,
      };
    }

    return { raw, format: 'unknown', error: 'Unrecognized Aadhaar QR format' };
  } catch (error) {
    return {
      raw,
      format,
      error: error instanceof Error ? error.message : 'Failed to decode QR payload',
    };
  }
}

export function formatIndicatorLabel(value?: string): string {
  switch (value) {
    case '0':
      return 'None';
    case '1':
      return 'Email only';
    case '2':
      return 'Mobile only';
    case '3':
      return 'Email and mobile';
    default:
      return value ?? '—';
  }
}
