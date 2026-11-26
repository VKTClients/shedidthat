"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { addMonths, eachDayOfInterval, endOfMonth, format, parseISO } from "date-fns";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Clock3, Loader2, MapPin, RefreshCw, UserRound, X } from "lucide-react";
import { AddToCalendarButton } from "@/components/admin/AddToCalendarButton";
import { AFTER_HOURS_START_TIME, AFTER_HOURS_SURCHARGE, BOOKING_STATUSES } from "@/lib/constants";
import { formatCurrency, cn } from "@/lib/utils";
import type { BookingStatus } from "@/lib/types/database";
import { adminFetch } from "@/lib/admin-fetch";
import { studioDateKey, studioDateLabel, studioDateTime, studioDateTimeLabel, studioTime } from "@/lib/studio-time";

interface CalendarBooking {
  id: string;
  customer_name: string;
  email: string;
  phone: string;
  start_time: string;
  end_time: string;
  created_at: string;
  amount_due: number;
  total_price: number;
  own_fibre: boolean;
  buy_own_hair: boolean;
  short_hair: boolean;
  super_short_hair: boolean;
  cluster_lashes: boolean;
  status: BookingStatus;
  reference: string;
  services: { name: string; duration_minutes: number } | null;
  hair_options: { name: string } | null;
  secondary_hair_options: { name: string } | null;
}

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CALENDAR_REFRESH_INTERVAL_MS = 10_000;
const CALENDAR_REQUEST_TIMEOUT_MS = 15_000;

function eventTone(status: BookingStatus) {
  if (status === "CONFIRMED") return "calendar-event-confirmed";
  if (status === "REQUESTED" || status === "POP_UPLOADED") return "calendar-event-pending";
  return "calendar-event-other";
}

function bookingCardTone(status: BookingStatus) {
  if (status === "CONFIRMED") return "border-emerald-200 bg-emerald-50/80";
  if (status === "REQUESTED" || status === "POP_UPLOADED") return "border-amber-200 bg-amber-50/70";
  return "";
}

function bookingSelection(booking: CalendarBooking) {
  if (booking.buy_own_hair) return "Hair: Buy my own hair · R550 · Text SHEdidTHAT for brand";
  if (!booking.hair_options?.name) return null;
  const label = booking.services?.name === "Ocean Curls" ? "Colour" : "Selection";
  return `${label}: ${booking.hair_options.name}${booking.secondary_hair_options?.name ? ` · Backup: ${booking.secondary_hair_options.name}` : ""}`;
}

function bookingAddOns(booking: CalendarBooking) {
  return [
    studioTime(parseISO(booking.start_time)) === AFTER_HOURS_START_TIME ? `After hours · +${formatCurrency(AFTER_HOURS_SURCHARGE)}` : null,
    booking.cluster_lashes ? "Cluster lashes · +R150" : null,
    booking.short_hair ? "Short hair preparation included" : null,
    booking.super_short_hair ? "Super short hair · Needle cornrows" : null,
  ].filter(Boolean) as string[];
}

export default function AdminCalendarPage() {
  const [month, setMonth] = useState(() => `${studioDateKey(new Date()).slice(0, 7)}-01`);
  const pendingFetch = useRef<AbortController | null>(null);
  const [bookings, setBookings] = useState<CalendarBooking[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState("");

  const fetchBookings = useCallback(async (silent = false) => {
    pendingFetch.current?.abort();
    const controller = new AbortController();
    pendingFetch.current = controller;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CALENDAR_REQUEST_TIMEOUT_MS);
    if (!silent) setLoading(true);
    try {
      const response = await adminFetch(`/api/admin/bookings?view=calendar&month=${month}&includeCancelled=1`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load calendar");
      if (controller.signal.aborted) return;
      setBookings(data.bookings || []);
      setError("");
      setRefreshError("");
      setLastSynced(new Date());
    } catch (fetchError) {
      if (!controller.signal.aborted || (timedOut && pendingFetch.current === controller)) {
        const message = timedOut ? "The request timed out. Please try again." : fetchError instanceof Error ? fetchError.message : "Unable to load calendar";
        if (silent) setRefreshError(message);
        else setError(message);
      }
    } finally {
      window.clearTimeout(timeout);
      if (pendingFetch.current === controller) {
        pendingFetch.current = null;
        if (!controller.signal.aborted || timedOut) setLoading(false);
      }
    }
  }, [month]);

  const changeMonth = (direction: number) => {
    pendingFetch.current?.abort();
    setBookings([]);
    setSelectedId(null);
    setSelectedDayKey(null);
    setError("");
    setRefreshError("");
    setLastSynced(null);
    setLoading(true);
    setMonth(format(addMonths(parseISO(month), direction), "yyyy-MM-dd"));
  };

  const handleCalendarAction = async (bookingId: string, action: "APPROVE" | "REJECT" | "CANCEL") => {
    setActionLoading(true);
    setActionError("");
    try {
      const response = await adminFetch("/api/admin/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_id: bookingId, action }),
      });
      const data = await response.json();
      if (!response.ok || data.error) throw new Error(data.error || "Booking action failed");
      if (data.status) {
        setBookings((current) => current.map((booking) =>
          booking.id === bookingId ? { ...booking, status: data.status as BookingStatus } : booking
        ));
      }
      await fetchBookings(true);
    } catch (actionFailure) {
      setActionError(actionFailure instanceof Error ? actionFailure.message : "Booking action failed");
    } finally {
      setActionLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings();

    const refreshWhenActive = () => {
      if (document.visibilityState === "visible" && !pendingFetch.current) fetchBookings(true);
    };
    const refreshTimer = window.setInterval(refreshWhenActive, CALENDAR_REFRESH_INTERVAL_MS);
    window.addEventListener("focus", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);
    return () => {
      window.clearInterval(refreshTimer);
      pendingFetch.current?.abort();
      window.removeEventListener("focus", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
    };
  }, [fetchBookings]);

  const days = useMemo(() => {
    const start = parseISO(month);
    return eachDayOfInterval({ start, end: endOfMonth(start) });
  }, [month]);
  const selectedBooking = bookings.find((booking) => booking.id === selectedId) || null;
  const scheduledBookings = useMemo(() => bookings.filter((booking) => booking.status !== "CANCELLED"), [bookings]);
  const selectedDayBookings = useMemo(() => selectedDayKey
    ? bookings
      .filter((booking) => studioDateKey(parseISO(booking.start_time)) === selectedDayKey)
      .sort((a, b) => parseISO(a.start_time).getTime() - parseISO(b.start_time).getTime())
    : [], [bookings, selectedDayKey]);
  const upcoming = useMemo(() => {
    const now = lastSynced?.getTime() ?? Date.now();
    return scheduledBookings.filter((booking) => Date.parse(booking.end_time) >= now).sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time)).slice(0, 5);
  }, [scheduledBookings, lastSynced]);
  const recentBookings = useMemo(() => [...scheduledBookings].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 10), [scheduledBookings]);
  const todayKey = studioDateKey(new Date());

  return (
    <section>
      <header className="admin-page-header">
        <div>
          <p className="admin-kicker">Studio operations</p>
          <h1 className="admin-page-title">Calendar</h1>
          <p className="admin-page-subtitle">A calm, month-at-a-glance view for planning your chair, your time, and your next client.</p>
        </div>
        <div className="flex flex-wrap gap-2"><Link href="/admin" className="admin-button admin-button-quiet"><ArrowLeft className="h-4 w-4" /> Bookings</Link><button onClick={() => fetchBookings()} className="admin-button admin-button-primary"><RefreshCw className="h-4 w-4" /> Refresh</button></div>
      </header>
      {refreshError ? <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="alert">Calendar could not refresh: {refreshError} {lastSynced && `Showing bookings from the last sync at ${studioTime(lastSynced)}.`}</p> : lastSynced && <p className="mb-4 text-xs text-brand-muted">Last synced at {studioTime(lastSynced)} (studio time)</p>}

      <div className="calendar-layout">
        <div className="calendar-card">
          <div className="calendar-toolbar">
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Previous month" disabled={actionLoading} onClick={() => changeMonth(-1)} className="admin-button admin-button-quiet px-2"><ChevronLeft className="h-4 w-4" /></button>
              <h2 className="calendar-month-title">{format(parseISO(month), "MMMM yyyy")}</h2>
              <button type="button" aria-label="Next month" disabled={actionLoading} onClick={() => changeMonth(1)} className="admin-button admin-button-quiet px-2"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <span className="hidden items-center gap-2 text-xs text-brand-muted sm:flex"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Confirmed <span className="ml-2 h-2 w-2 rounded-full bg-amber-500" /> Awaiting review</span>
          </div>
          {loading ? <div className="admin-empty m-5"><Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-rose" /><p className="mt-4 text-sm text-brand-muted">Loading calendar</p></div> : error ? <div className="admin-empty m-5"><p className="text-sm font-semibold">Could not load calendar</p><p className="mt-2 text-sm text-brand-muted">{error}</p><button onClick={() => fetchBookings()} className="admin-button admin-button-quiet mt-5">Try again</button></div> : <>
            <div className="calendar-grid">{weekdays.map((day) => <div key={day} className="calendar-weekday">{day}</div>)}</div>
            <div className="calendar-grid">
              {Array.from({ length: (parseISO(month).getDay() + 6) % 7 }, (_, index) => <div key={`empty-${index}`} className="calendar-day" aria-hidden="true" />)}
              {days.map((day) => {
                const dayKey = format(day, "yyyy-MM-dd");
                const dayBookings = bookings.filter((booking) => studioDateKey(parseISO(booking.start_time)) === dayKey).sort((a, b) => parseISO(a.start_time).getTime() - parseISO(b.start_time).getTime());
                return <div key={day.toISOString()} className={cn("calendar-day", dayKey === todayKey && "calendar-day-today", selectedDayKey === dayKey && "calendar-day-selected")} role="button" tabIndex={0} onClick={() => setSelectedDayKey(dayKey)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setSelectedDayKey(dayKey); } }} aria-label={`View all bookings for ${format(day, "d MMMM yyyy")}`}>
                  <div className="flex items-center justify-between gap-1"><div className={cn("calendar-day-number", dayKey === todayKey && "calendar-day-number-today")}>{format(day, "d")}</div>{dayBookings.length > 0 && <span className="calendar-day-count">{dayBookings.length}</span>}</div>
                  {dayBookings.map((booking) => {
                    const time = studioTime(parseISO(booking.start_time));
                    const cancelled = booking.status === "CANCELLED";
                    const label = `${cancelled ? "Cancelled booking" : "Booking"} for ${booking.customer_name} at ${time}`;
                    return <button key={booking.id} type="button" onClick={(event) => { event.stopPropagation(); setSelectedId(booking.id); }} title={label} aria-label={`View ${label}`} className={cn("calendar-event", eventTone(booking.status), cancelled && "flex-col items-start gap-0", selectedId === booking.id && "ring-2 ring-brand-rose/40")}>
                      <span className="flex min-w-0 max-w-full items-center gap-1"><span className="font-semibold">{time}</span><span className="calendar-event-client">{booking.customer_name}</span></span>
                      {cancelled && <span className="text-[9px] leading-3">Cancelled</span>}
                    </button>;
                  })}
                </div>;
              })}
            </div>
          </>}
        </div>

        <aside className="space-y-5">
          <div className="calendar-side-card">
            <p className="admin-kicker">New activity</p>
            <h2 className="calendar-side-title mt-2">Recently booked</h2>
            <p className="admin-copy mt-2">Latest requests for the displayed month, including those awaiting review.</p>
            {!loading && !error && recentBookings.length === 0 && <p className="admin-copy mt-4">No booking activity this month.</p>}
            {recentBookings.map((booking) => (
              <button key={booking.id} type="button" onClick={() => setSelectedId(booking.id)} className="calendar-upcoming-item block w-full text-left">
                <span className="flex items-start justify-between gap-2">
                  <span>
                    <span className="block text-sm font-semibold text-brand-charcoal">{booking.customer_name}</span>
                    <span className="block text-xs text-brand-muted">{studioDateTimeLabel(parseISO(booking.start_time))}</span>
                  </span>
                  <span className={cn("admin-badge", BOOKING_STATUSES[booking.status]?.color)}>{BOOKING_STATUSES[booking.status]?.label}</span>
                </span>
              </button>
            ))}
          </div>
          {selectedBooking ? <div className={cn("calendar-side-card", bookingCardTone(selectedBooking.status))}><div className="flex items-start justify-between gap-4"><div><p className="admin-kicker">Selected appointment</p><h2 className="calendar-side-title mt-2">{selectedBooking.customer_name}</h2></div><span className={cn("admin-badge", BOOKING_STATUSES[selectedBooking.status]?.color)}>{BOOKING_STATUSES[selectedBooking.status]?.label}</span></div><div className="mt-5 space-y-3 text-sm"><div className="flex gap-3"><Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-brand-rose" /><div><p className="font-medium text-brand-charcoal">{studioDateTimeLabel(parseISO(selectedBooking.start_time))}</p><p className="text-brand-muted">{studioTime(parseISO(selectedBooking.start_time))} to {studioTime(parseISO(selectedBooking.end_time))}</p></div></div><div className="flex gap-3"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-brand-rose" /><div><p className="font-medium text-brand-charcoal">{selectedBooking.services?.name || "Service not set"}</p><p className="text-brand-muted">{selectedBooking.services?.duration_minutes || 0} minute appointment</p>{bookingSelection(selectedBooking) && <p className="mt-1 font-medium text-brand-rose">{bookingSelection(selectedBooking)}</p>}{bookingAddOns(selectedBooking).map((addOn) => <p key={addOn} className="mt-1 font-medium text-brand-charcoal">{addOn}</p>)}</div></div><div className="flex gap-3"><UserRound className="mt-0.5 h-4 w-4 shrink-0 text-brand-rose" /><div><p className="font-medium text-brand-charcoal">{selectedBooking.email}</p><p className="text-brand-muted">{selectedBooking.phone}</p></div></div><div className="flex gap-3"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-rose" /><p className="font-medium text-brand-charcoal">SheDidThat Hair Studio</p></div></div><p className="mt-5 border-t border-[#eeeae5] pt-4 text-sm text-brand-muted">Booking value <strong className="float-right text-brand-charcoal">{formatCurrency(selectedBooking.total_price || selectedBooking.amount_due)}</strong></p>{actionError && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">{actionError}</p>}{(selectedBooking.status === "REQUESTED" || selectedBooking.status === "POP_UPLOADED") && <button onClick={() => handleCalendarAction(selectedBooking.id, "APPROVE")} disabled={actionLoading} className="admin-button mt-5 w-full bg-emerald-600 text-white hover:bg-emerald-700">{actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Approve booking"}</button>}{selectedBooking.status === "CONFIRMED" && <button onClick={() => { if (window.confirm("Cancel this appointment and release its time slot?")) handleCalendarAction(selectedBooking.id, "CANCEL"); }} disabled={actionLoading} className="admin-button mt-3 w-full border border-red-200 bg-red-50 text-red-700 hover:bg-red-100">Cancel appointment</button>}{selectedBooking.status !== "CANCELLED" && <div className="mt-3"><AddToCalendarButton appointment={{ id: selectedBooking.id, customer_name: selectedBooking.customer_name, email: selectedBooking.email, phone: selectedBooking.phone, start_time: selectedBooking.start_time, end_time: selectedBooking.end_time, reference: selectedBooking.reference, service_name: selectedBooking.services?.name }} /></div>}</div> : <div className="calendar-side-card"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-rose/10 text-brand-rose"><CalendarDays className="h-5 w-5" /></div><h2 className="calendar-side-title mt-5">Select an appointment</h2><p className="admin-copy mt-2">Choose a booking to view the client’s contact details.</p></div>}
          <div className="calendar-side-card"><div className="flex items-center justify-between"><div><p className="admin-kicker">Coming up</p><h2 className="calendar-side-title mt-2">Next appointments</h2></div><span className="text-xs text-brand-muted">{scheduledBookings.length} this month</span></div>{upcoming.length === 0 ? <p className="admin-copy mt-5">Your upcoming appointments will appear here.</p> : <div className="mt-2">{upcoming.map((booking) => <button key={booking.id} onClick={() => setSelectedId(booking.id)} className="calendar-upcoming-item block w-full text-left"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-semibold text-brand-charcoal">{booking.customer_name}</p><p className="mt-1 text-xs text-brand-muted">{studioDateTimeLabel(parseISO(booking.start_time))}, {studioTime(parseISO(booking.start_time))}</p>{bookingSelection(booking) && <p className="mt-1 text-xs font-medium text-brand-rose">{bookingSelection(booking)}</p>}</div><ChevronRight className="h-4 w-4 shrink-0 text-brand-muted" /></div></button>)}</div>}</div>
        </aside>
      </div>

      {selectedBooking && <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="calendar-booking-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null); }}>
        <div className="admin-modal">
          <div className="flex items-start justify-between gap-4">
            <div><p className="admin-kicker">Full booking</p><h2 id="calendar-booking-title" className="mt-2 font-display text-3xl font-semibold tracking-[-0.04em] text-brand-charcoal">{selectedBooking.customer_name}</h2></div>
            <button onClick={() => setSelectedId(null)} className="admin-icon-button" aria-label="Close booking details"><X className="h-5 w-5" /></button>
          </div>
          <div className="mt-6 space-y-4 text-sm">
            <div className="flex items-start justify-between gap-4 border-b border-[#eeeae5] pb-4"><span className="text-brand-muted">Status</span><span className={cn("admin-badge", BOOKING_STATUSES[selectedBooking.status]?.color)}>{BOOKING_STATUSES[selectedBooking.status]?.label}</span></div>
            <div className="flex items-start justify-between gap-4"><span className="text-brand-muted">Date and time</span><strong className="text-right text-brand-charcoal">{studioDateLabel(parseISO(selectedBooking.start_time), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}<br />{studioTime(parseISO(selectedBooking.start_time))} – {studioTime(parseISO(selectedBooking.end_time))}</strong></div>
            <div className="flex items-start justify-between gap-4"><span className="text-brand-muted">Service</span><strong className="text-right text-brand-charcoal">{selectedBooking.services?.name || "Service not set"}<br /><span className="font-normal text-brand-muted">{selectedBooking.services?.duration_minutes || 0} minute appointment</span></strong></div>
            {bookingSelection(selectedBooking) && <div className="flex items-start justify-between gap-4"><span className="text-brand-muted">{selectedBooking.buy_own_hair ? "Hair option" : selectedBooking.services?.name === "Ocean Curls" ? "Colour" : "Selection"}</span><strong className="text-right text-brand-charcoal">{selectedBooking.buy_own_hair ? "Buy my own hair · R550" : selectedBooking.hair_options?.name}{selectedBooking.buy_own_hair ? <><br /><span className="font-normal text-brand-muted">No deposit · Text SHEdidTHAT for brand</span></> : selectedBooking.secondary_hair_options?.name && <><br /><span className="font-normal text-brand-muted">Backup: {selectedBooking.secondary_hair_options.name}</span></>}</strong></div>}
            {bookingAddOns(selectedBooking).map((addOn) => <div key={addOn} className="flex items-start justify-between gap-4"><span className="text-brand-muted">Add-on</span><strong className="text-right text-brand-charcoal">{addOn}</strong></div>)}
            {selectedBooking.own_fibre && <div className="flex items-start justify-between gap-4"><span className="text-brand-muted">Fibre</span><strong className="text-right text-brand-charcoal">Customer-supplied<br /><span className="font-normal text-brand-muted">R100 discount · confirm specifics</span></strong></div>}
            <div className="flex items-start justify-between gap-4"><span className="text-brand-muted">Contact</span><strong className="text-right text-brand-charcoal">{selectedBooking.email}<br />{selectedBooking.phone}</strong></div>
            <div className="flex items-start justify-between gap-4"><span className="text-brand-muted">Booking reference</span><strong className="font-mono text-brand-charcoal">{selectedBooking.reference}</strong></div>
            <div className="flex items-start justify-between gap-4 border-t border-[#eeeae5] pt-4"><span className="text-brand-muted">Booking value</span><strong className="text-brand-rose">{formatCurrency(selectedBooking.total_price || selectedBooking.amount_due)}</strong></div>
          </div>
          {actionError && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">{actionError}</p>}
          {(selectedBooking.status === "REQUESTED" || selectedBooking.status === "POP_UPLOADED") && <button onClick={() => handleCalendarAction(selectedBooking.id, "APPROVE")} disabled={actionLoading} className="admin-button mt-6 w-full bg-emerald-600 text-white hover:bg-emerald-700">{actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Approve booking"}</button>}
          {selectedBooking.status !== "CANCELLED" && <div className="mt-3"><AddToCalendarButton appointment={{ id: selectedBooking.id, customer_name: selectedBooking.customer_name, email: selectedBooking.email, phone: selectedBooking.phone, start_time: selectedBooking.start_time, end_time: selectedBooking.end_time, reference: selectedBooking.reference, service_name: selectedBooking.services?.name }} /></div>}
        </div>
      </div>}

      {selectedDayKey && <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="calendar-day-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedDayKey(null); }}>
        <div className="admin-modal max-w-2xl">
          <div className="flex items-start justify-between gap-4">
            <div><p className="admin-kicker">Full day</p><h2 id="calendar-day-title" className="mt-2 font-display text-3xl font-semibold tracking-[-0.04em] text-brand-charcoal">{studioDateLabel(studioDateTime(selectedDayKey, "12:00"), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2><p className="admin-copy mt-2">{selectedDayBookings.length} booking{selectedDayBookings.length === 1 ? "" : "s"}</p></div>
            <button onClick={() => setSelectedDayKey(null)} className="admin-icon-button" aria-label="Close full day"><X className="h-5 w-5" /></button>
          </div>
          {selectedDayBookings.length === 0 ? <div className="admin-empty mt-6 px-5 py-12"><CalendarDays className="mx-auto h-6 w-6 text-brand-muted" /><p className="mt-4 text-sm text-brand-muted">No bookings on this day.</p></div> : <div className="mt-6 space-y-3">{selectedDayBookings.map((booking) => <button key={booking.id} onClick={() => { setSelectedDayKey(null); setSelectedId(booking.id); }} className={cn("admin-booking-card block w-full text-left", bookingCardTone(booking.status))}><div className="flex items-start justify-between gap-4"><div><p className="text-sm font-semibold text-brand-charcoal">{studioTime(parseISO(booking.start_time))} – {studioTime(parseISO(booking.end_time))}</p><p className="mt-1 text-sm text-brand-muted">{booking.customer_name} · {booking.services?.name || "Service not set"}</p>{bookingSelection(booking) && <p className="mt-1 text-xs font-medium text-brand-rose">{bookingSelection(booking)}</p>}{bookingAddOns(booking).map((addOn) => <p key={addOn} className="mt-1 text-xs font-medium text-brand-charcoal">{addOn}</p>)}<p className="mt-2 text-xs text-brand-muted">{booking.reference}</p></div><span className={cn("admin-badge", BOOKING_STATUSES[booking.status]?.color)}>{BOOKING_STATUSES[booking.status]?.label}</span></div></button>)}</div>}
        </div>
      </div>}
    </section>
  );
}
