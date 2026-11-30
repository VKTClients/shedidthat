import { NextRequest, NextResponse } from "next/server";
import { addDays, eachDayOfInterval, format, parseISO } from "date-fns";
import { generateTimeSlots } from "@/lib/utils";
import { supabaseAdmin } from "@/lib/supabase/server";
import { BOOKING_WINDOW_END, BOOKING_WINDOW_END_LABEL, BUSINESS_HOURS, isBookingDateClosed, isDateInBookingWindow } from "@/lib/constants";
import { getBookingDisplayMonth } from "@/lib/booking-calendar";
import { studioDateKey, studioDayRange } from "@/lib/studio-time";

const db = supabaseAdmin as any;
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const headers = { "Cache-Control": "private, no-store" };

async function loadCalendarData(rangeStart: string, rangeEnd: string) {
  const [confirmedResult, pendingResult, unavailableResult] = await Promise.all([
    db.from("confirmed_bookings").select("start_time, end_time").lt("start_time", rangeEnd).gt("end_time", rangeStart),
    db.from("booking_requests").select("start_time, end_time").in("status", ["REQUESTED", "POP_UPLOADED"]).lt("start_time", rangeEnd).gt("end_time", rangeStart),
    db.from("availability_blocks").select("start_time, end_time").lt("start_time", rangeEnd).gt("end_time", rangeStart),
  ]);

  const error = confirmedResult.error || pendingResult.error || unavailableResult.error;
  if (error) throw error;
  return {
    confirmed: confirmedResult.data || [],
    pending: pendingResult.data || [],
    unavailable: unavailableResult.data || [],
  };
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const dateStr = searchParams.get("date");
    const duration = Number.parseInt(searchParams.get("duration") || "60", 10);
    if (!Number.isFinite(duration) || duration < 1 || duration > 300) {
      return NextResponse.json({ error: "Choose a valid service duration" }, { status: 400, headers });
    }

    const displayMonth = await getBookingDisplayMonth();

    if (!dateStr) {
      const monthStart = parseISO(displayMonth);
      const monthEnd = parseISO(BOOKING_WINDOW_END);
      const rangeStart = studioDayRange(displayMonth).start.toISOString();
      const rangeEnd = studioDayRange(format(addDays(monthEnd, 1), "yyyy-MM-dd")).start.toISOString();
      const data = await loadCalendarData(rangeStart, rangeEnd);
      const todayKey = studioDateKey(new Date());
      const availability: Record<string, string[]> = {};

      for (const date of eachDayOfInterval({ start: monthStart, end: monthEnd })) {
        const dateKey = format(date, "yyyy-MM-dd");
        const isClosedDay = BUSINESS_HOURS.daysOff.includes(date.getDay());
        availability[dateKey] = isClosedDay || isBookingDateClosed(dateKey) || dateKey < todayKey
          ? []
          : generateTimeSlots(date, duration, data.confirmed, data.pending, data.unavailable).map((slot) => slot.label);
      }

      return NextResponse.json({ displayMonth, availability }, { headers });
    }

    const date = parseISO(dateStr);
    if (Number.isNaN(date.getTime()) || format(date, "yyyy-MM-dd") !== dateStr) {
      return NextResponse.json({ error: "Choose a valid date" }, { status: 400, headers });
    }
    if (!isDateInBookingWindow(dateStr)) {
      return NextResponse.json(
        { error: `Bookings are available on selected dates through ${BOOKING_WINDOW_END_LABEL}.` },
        { status: 400, headers }
      );
    }
    if (BUSINESS_HOURS.daysOff.includes(date.getDay()) || isBookingDateClosed(dateStr)) {
      return NextResponse.json({ fullyBooked: true, slots: [], displayMonth }, { headers });
    }

    const range = studioDayRange(dateStr);
    const data = await loadCalendarData(range.start.toISOString(), range.end.toISOString());
    const slots = generateTimeSlots(date, duration, data.confirmed, data.pending, data.unavailable);

    return NextResponse.json({
      displayMonth,
      fullyBooked: slots.length === 0,
      slots: slots.map((slot) => ({
        start: slot.start.toISOString(),
        end: slot.end.toISOString(),
        label: slot.label,
      })),
    }, { headers });
  } catch (error) {
    console.error("Availability error:", error);
    return NextResponse.json({ error: "Availability is not configured. Please contact the studio." }, { status: 503, headers });
  }
}
