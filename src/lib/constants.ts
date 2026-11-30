export const BUSINESS_HOURS = {
  start: 7, // 7 AM
  end: 17, // 5 PM, allowing a 150-minute service to start at 14:30
  slotInterval: 30, // 30-minute intervals
  daysOff: [0] as number[], // Sunday = 0
};

export const AFTER_HOURS_START_TIME = "17:00";
export const AFTER_HOURS_SURCHARGE = 150;
const JANUARY_7_START_TIMES: readonly string[] = ["07:00", "09:30", "12:00"];

export function isAppointmentTimeBlocked(dateKey: string, time: string) {
  if (dateKey === "2027-01-07") return !JANUARY_7_START_TIMES.includes(time);
  const weekday = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return time === AFTER_HOURS_START_TIME && (weekday === 5 || weekday === 6);
}
export const APPOINTMENT_START_TIMES = ["07:00", "09:30", "12:00", "14:30", AFTER_HOURS_START_TIME] as const;
export const DEFAULT_BOOKING_DISPLAY_MONTH = "2026-11-01";
export const BOOKING_WINDOW_START = "2026-11-01";
export const BOOKING_WINDOW_END = "2027-01-07";
export const BOOKING_WINDOW_END_LABEL = "7 January 2027";

const ADDITIONAL_BOOKING_DATE_RANGES = [
  ["2026-12-16", "2026-12-19"],
  ["2026-12-21", "2026-12-23"],
  ["2026-12-26", "2026-12-26"],
  ["2027-01-04", "2027-01-07"],
] as const;

export const BOOKING_CLOSED_DATES = [
  ...Array.from({ length: 8 }, (_, index) => `2026-11-${String(index + 1).padStart(2, "0")}`),
  "2026-11-09",
  "2026-11-10",
  "2026-11-11",
  "2026-11-12",
  "2026-11-13",
  "2026-11-14",
  "2026-11-15",
] as const;
export function isDateInBookingWindow(dateKey: string) {
  return dateKey >= BOOKING_WINDOW_START && dateKey <= BOOKING_WINDOW_END;
}

export function isBookingDateClosed(dateKey: string) {
  if (dateKey <= "2026-12-07") {
    return (BOOKING_CLOSED_DATES as readonly string[]).includes(dateKey);
  }
  return !ADDITIONAL_BOOKING_DATE_RANGES.some(([start, end]) => dateKey >= start && dateKey <= end);
}
export const STUDIO_TIME_ZONE = "Africa/Johannesburg";
export const STUDIO_UTC_OFFSET = "+02:00";

// Class timetable dates supplied for October 2026.
export const CLASS_BLOCKED_DATE_RANGES = [
  ["2026-10-06", "2026-10-10"],
  ["2026-10-19", "2026-10-23"],
] as const;
export const CLASS_TIME_BLOCKS = {
  1: [["10:00", "14:00"]], // Monday
  2: [["15:00", "17:00"]], // Tuesday
  3: [["10:00", "12:00"]], // Wednesday
  4: [["10:00", "12:00"]], // Thursday
  5: [["10:00", "12:00"]], // Friday
} as const;

export const STUDIO_ADDRESS = "WorkPods, Cnr. Brand Road & Swart Dr, President Park";

export const BANKING_DETAILS = {
  bankName: "Capitec Bank",
  accountName: "Miss Ol Seema",
  accountNumber: "2103320030",
  branchCode: "470010",
  accountType: "Savings Account",
  phoneNumber: "082 441 8297",
};

export const MAX_POP_SIZE_MB = 10;
export const ACCEPTED_POP_TYPES = ["application/pdf", "image/jpeg", "image/png"];
export const BOOKING_DEPOSIT = 175;
export const BUY_OWN_HAIR_PRICE = 550;
export const SHORT_HAIR_SURCHARGE = 150;
export const SUPER_SHORT_HAIR_SURCHARGE = 200;
export const CLUSTER_LASHES_PRICE = 150;
export const OWN_FIBRE_DISCOUNT = 100;

export const BOOKING_STATUSES = {
  REQUESTED: { label: "Requested", color: "bg-amber-50 text-amber-700" },
  POP_UPLOADED: { label: "POP Uploaded", color: "bg-blue-50 text-blue-700" },
  CONFIRMED: { label: "Confirmed", color: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "Rejected", color: "bg-red-50 text-red-700" },
  CANCELLED: { label: "Cancelled", color: "bg-gray-100 text-gray-500" },
} as const;

// Booking states that reserve appointment time in the public calendar.
export const CALENDAR_BOOKING_STATUSES = ["REQUESTED", "POP_UPLOADED", "CONFIRMED"] as const;
