import { AFTER_HOURS_SURCHARGE, BUY_OWN_HAIR_PRICE, CLUSTER_LASHES_PRICE, OWN_FIBRE_DISCOUNT, SHORT_HAIR_SURCHARGE, SUPER_SHORT_HAIR_SURCHARGE } from "./constants";

export const PRICE_INCREASE_START = "2026-12-01";
export const PRICE_UPDATE_NOTICE = "Thank you for your continued love and support! Crochet Afros are R700. For other hairstyles, the 10% price increase applies to appointments from 1 December 2026. Your price will update automatically when you choose a date.";

export function isAfroService(serviceName?: string) {
  return /\bafros?\b/i.test(serviceName ?? "");
}

export function hasUpdatedAppointmentPricing(dateKey?: string, serviceName?: string) {
  return Boolean(dateKey && dateKey >= PRICE_INCREASE_START && !isAfroService(serviceName));
}

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function appointmentHairstylePrice(basePrice: number, dateKey?: string, serviceName?: string) {
  return roundMoney(basePrice * (hasUpdatedAppointmentPricing(dateKey, serviceName) ? 1.1 : 1));
}

export type HairPreparation = "none" | "short" | "super-short";

export function appointmentPricing({ dateKey, serviceName, servicePrice, optionPrice = 0, buyOwnHair = false, hairPreparation = "none", clusterLashes = false, ownFibre = false, afterHours = false }: {
  dateKey?: string;
  serviceName?: string;
  servicePrice: number;
  optionPrice?: number;
  buyOwnHair?: boolean;
  hairPreparation?: HairPreparation;
  clusterLashes?: boolean;
  ownFibre?: boolean;
  afterHours?: boolean;
}) {
  const originalHairstylePrice = buyOwnHair ? BUY_OWN_HAIR_PRICE : servicePrice + optionPrice;
  const hairstylePrice = appointmentHairstylePrice(originalHairstylePrice, dateKey, serviceName);
  const increase = roundMoney(hairstylePrice - originalHairstylePrice);
  const preparationPrice = hairPreparation === "super-short" ? SUPER_SHORT_HAIR_SURCHARGE
    : hairPreparation === "short" ? SHORT_HAIR_SURCHARGE : 0;
  const totalPrice = roundMoney(Math.max(0, hairstylePrice
    + preparationPrice
    + (clusterLashes ? CLUSTER_LASHES_PRICE : 0)
    - (ownFibre ? OWN_FIBRE_DISCOUNT : 0)
    + (afterHours ? AFTER_HOURS_SURCHARGE : 0)));
  return { hairstylePrice, increase, totalPrice, preparationPrice };
}
