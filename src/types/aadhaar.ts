export type QrFormat = 'legacy-xml' | 'secure-v1' | 'secure-v2' | 'unknown';

export interface LegacyXmlData {
  format: 'legacy-xml';
  uid?: string;
  name?: string;
  gender?: string;
  dob?: string;
  co?: string;
  house?: string;
  street?: string;
  lm?: string;
  loc?: string;
  vtc?: string;
  po?: string;
  dist?: string;
  subdist?: string;
  state?: string;
  pc?: string;
  attributes: Record<string, string>;
}

export interface SecureQrData {
  format: 'secure-v1' | 'secure-v2';
  version?: string;
  emailMobileIndicator?: string;
  referenceId?: string;
  name?: string;
  dateOfBirth?: string;
  gender?: string;
  careOf?: string;
  district?: string;
  landmark?: string;
  house?: string;
  location?: string;
  pinCode?: string;
  postOffice?: string;
  state?: string;
  street?: string;
  subDistrict?: string;
  vtc?: string;
  mobileLast4?: string;
  hasEmailHash?: boolean;
  hasMobileHash?: boolean;
  photoBytes?: number;
  signatureBytes?: number;
  decompressedHexPreview?: string;
  fields: Record<string, string>;
}

export interface DecodeResult {
  raw: string;
  format: QrFormat;
  legacy?: LegacyXmlData;
  secure?: SecureQrData;
  error?: string;
}

export interface ScanResult {
  text: string;
  bytes?: Uint8Array;
  format: string;
  passesUsed: string;
}
