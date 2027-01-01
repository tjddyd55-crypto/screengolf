export const SETTINGS_KEY = "app";

export type QrMode = "LEGACY" | "REALTIME";

export type AppSettings = {
  storeId: string;
  storeName: string;
  logoText: string;
  benefitCopy: string;
  benefitEnabled: boolean;
  dailyBenefitLimit: number;
  minClubMembers: number;
  operatingMode: "staging" | "live";
  signupsEnabled: boolean;
  pass10Price: number;
  nightFlatPrice: number;
  nightFlatHours: string;
  termsVersion: string;
  privacyVersion: string;
  adminBootstrapCompleted: boolean;
  qrMode: QrMode;
  qrTtlSeconds: number;
  qrGeneration: number;
  storeNetworkCheckEnabled: boolean;
  displayAdminUrl: string;
};

export const defaultSettings: AppSettings = {
  storeId: "ilsan-gaja24",
  storeName: "일산 가자 24시 스크린 골프",
  logoText: "일산 가자 24시",
  benefitCopy: "일산 가자 24시 스크린 골프 동호회 회원은 방문 시 음료 또는 과자 1개 무료",
  benefitEnabled: false,
  dailyBenefitLimit: 1,
  minClubMembers: 5,
  operatingMode: "staging",
  signupsEnabled: true,
  pass10Price: 120000,
  nightFlatPrice: 120000,
  nightFlatHours: "23:00~06:00",
  termsVersion: "2026-10-26",
  privacyVersion: "2026-10-26",
  adminBootstrapCompleted: false,
  qrMode: "LEGACY",
  qrTtlSeconds: 60,
  qrGeneration: 1,
  storeNetworkCheckEnabled: false,
  displayAdminUrl: "",
};

export const QR_TTL_MIN_SECONDS = 30;
export const QR_TTL_MAX_SECONDS = 300;
export const DEFAULT_QR_TTL_SECONDS = 60;
