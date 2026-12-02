import type { PublicProduct } from "./types";

export const STATE_LABEL: Record<PublicProduct["state"], string> = {
  available: "זמין",
  pending_payment: "ממתין לאישור תשלום",
  payment_confirmed: "תשלום אושר, ממתין ללקיחה",
  borrowed: "מושאל",
  unavailable: "לא זמין",
};

export const LOAN_LABEL: Record<string, string> = {
  pending_payment: "ממתין לאישור פייבוקס",
  payment_confirmed: "תשלום אושר, ממתין ללקיחה",
  borrowed: "מושאל",
  returned: "הוחזר",
  cancelled: "בוטל",
};

export function formatMoney(value: number) {
  return new Intl.NumberFormat("he-IL", {
    style: "currency",
    currency: "ILS",
    maximumFractionDigits: 0,
  }).format(value);
}

export function kashrutStamp(value?: string) {
  if (value === "בשרי") return "k-meat";
  if (value === "חלבי") return "k-dairy";
  if (value === "פרווה") return "k-pareve";
  return "";
}

export function formatPrice(value: number) {
  if (!value) return "המחיר יעודכן";
  return formatMoney(value);
}

export function formatWhen(iso?: string) {
  if (!iso) return "עדיין לא";
  return new Intl.DateTimeFormat("he-IL", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function normalizePhone(input: string) {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("972")) digits = `0${digits.slice(3)}`;
  if (/^5\d{8}$/.test(digits)) digits = `0${digits}`;
  return digits;
}

export function isValidPhone(input: string) {
  return /^0\d{8,9}$/.test(normalizePhone(input));
}
