"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle, ChevronRight, ExternalLink, Eye, FileText, Loader2, RefreshCw, Scissors, XCircle } from "lucide-react";
import { AddToCalendarButton } from "@/components/admin/AddToCalendarButton";
import { BookingColourLabel, HairColourSymbol } from "@/components/admin/HairColourSymbol";
import { AFTER_HOURS_START_TIME, AFTER_HOURS_SURCHARGE, BOOKING_STATUSES } from "@/lib/constants";
import { formatCurrency, formatDateTime, cn } from "@/lib/utils";
import { studioTime } from "@/lib/studio-time";
import { parseISO } from "date-fns";
import type { BookingStatus } from "@/lib/types/database";
import { adminFetch } from "@/lib/admin-fetch";

interface AdminBooking {
  id: string;
  customer_name: string;
  email: string;
  phone: string;
  start_time: string;
  end_time: string;
  payment_choice: string;
  amount_due: number;
  status: BookingStatus;
  reference: string;
  created_at: string;
  short_hair: boolean;
  super_short_hair: boolean;
  cluster_lashes: boolean;
  own_fibre: boolean;
  buy_own_hair: boolean;
  total_price: number;
  services: { name: string; duration_minutes: number } | null;
  hair_options: { name: string } | null;
  secondary_hair_options: { name: string } | null;
  payment_proofs: { id: string; file_url: string; reference_used: string; verification_status: string; review_note: string | null }[];
}

function isAfterHoursBooking(booking: AdminBooking) {
  return studioTime(parseISO(booking.start_time)) === AFTER_HOURS_START_TIME;
}

const statusFilters = ["all", "REQUESTED", "POP_UPLOADED", "CONFIRMED", "REJECTED", "CANCELLED"];

export default function AdminPage() {
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [selectedBooking, setSelectedBooking] = useState<AdminBooking | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [confirmedNoticeId, setConfirmedNoticeId] = useState<string | null>(null);

  const fetchBookings = async () => {
    setLoading(true);
    setFetchError("");
    try {
      const url = filter === "all" ? "/api/admin/bookings" : `/api/admin/bookings?status=${filter}`;
      const response = await adminFetch(url);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load bookings");
      setBookings(data.bookings || []);
    } catch (error) {
      setFetchError(error instanceof Error ? error.message : "Unable to load bookings");
      setBookings([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchBookings(); }, [filter]);

  const stats = useMemo(() => ({
    total: bookings.length,
    awaiting: bookings.filter((booking) => booking.status === "REQUESTED" || booking.status === "POP_UPLOADED").length,
    confirmed: bookings.filter((booking) => booking.status === "CONFIRMED").length,
    revenue: bookings.filter((booking) => booking.status === "CONFIRMED").reduce((sum, booking) => sum + Number(booking.total_price || booking.amount_due || 0), 0),
  }), [bookings]);

  const handleAction = async (bookingId: string, action: "APPROVE" | "REJECT" | "CANCEL") => {
    setActionLoading(true);
    try {
      const response = await adminFetch("/api/admin/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_id: bookingId, action, note: reviewNote }),
      });
      const data = await response.json();
      if (data.error) throw new Error(data.error);
      const nextStatus: BookingStatus = action === "APPROVE" ? "CONFIRMED" : action === "REJECT" ? "REJECTED" : "CANCELLED";
      setBookings((current) => current.map((booking) => booking.id === bookingId ? { ...booking, status: nextStatus } : booking));
      setConfirmedNoticeId(action === "APPROVE" ? bookingId : null);
      if (data.emailSent === false) {
        window.alert("Booking updated, but the client email was not sent. Check the Resend configuration and contact the client directly.");
      }
      setSelectedBooking(null);
      setReviewNote("");
      await fetchBookings();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Action failed");
    } finally {
      setActionLoading(false);
    }
  };

  const handleResendEmail = async (bookingId: string) => {
    setActionLoading(true);
    try {
      const response = await adminFetch("/api/admin/resend-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ booking_id: bookingId }) });
      const data = await response.json();
      if (!response.ok || data.error) throw new Error(data.error || "Email could not be sent.");
      window.alert("Email sent successfully.");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Email could not be sent.");
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <section>
      <header className="admin-page-header">
        <div>
          <p className="admin-kicker">Studio operations</p>
          <h1 className="admin-page-title">Bookings</h1>
          <p className="admin-page-subtitle">Keep the day moving with a clean view of every request, payment, and confirmed appointment.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/services" className="admin-button admin-button-quiet"><Scissors className="h-4 w-4" /> Manage services & prices</Link>
          <Link href="/admin/calendar" className="admin-button admin-button-quiet"><CalendarDays className="h-4 w-4" /> Open calendar</Link>
          <button onClick={fetchBookings} className="admin-button admin-button-primary"><RefreshCw className="h-4 w-4" /> Refresh</button>
        </div>
      </header>

      <div className="admin-stat-grid">
        <div className="admin-stat-card"><p className="admin-stat-label">Visible bookings</p><p className="admin-stat-value">{stats.total}</p><p className="admin-stat-note">Across every status</p></div>
        <div className="admin-stat-card"><p className="admin-stat-label">Needs attention</p><p className="admin-stat-value">{stats.awaiting}</p><p className="admin-stat-note">Requests and POP uploads</p></div>
        <div className="admin-stat-card"><p className="admin-stat-label">Confirmed</p><p className="admin-stat-value">{stats.confirmed}</p><p className="admin-stat-note">Ready for the calendar</p></div>
        <div className="admin-stat-card"><p className="admin-stat-label">Confirmed value</p><p className="admin-stat-value text-2xl sm:text-3xl">{formatCurrency(stats.revenue)}</p><p className="admin-stat-note">Based on visible bookings</p></div>
      </div>

      <div className="admin-toolbar">
        <div className="admin-filter-row" role="group" aria-label="Filter bookings by status">
          {statusFilters.map((status) => <button key={status} onClick={() => setFilter(status)} className={cn("admin-filter", filter === status && "admin-filter-active")}>{status === "all" ? "All bookings" : BOOKING_STATUSES[status as BookingStatus]?.label || status}</button>)}
        </div>
        <p className="hidden text-xs text-brand-muted sm:block">{bookings.length} result{bookings.length === 1 ? "" : "s"}</p>
      </div>

      <div className="calendar-side-card mb-5 flex items-start gap-4 p-5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-rose/10 text-brand-rose"><CalendarDays className="h-5 w-5" /></div>
        <div><p className="admin-kicker">Appointment focus</p><h2 className="calendar-side-title mt-2">Select an appointment</h2><p className="admin-copy mt-2">Choose Review or Manage on a booking to open its full appointment details.</p></div>
      </div>

      {loading ? (
        <div className="admin-empty"><Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-rose" /><p className="mt-4 text-sm text-brand-muted">Loading bookings</p></div>
      ) : fetchError ? (
        <div className="admin-empty"><p className="text-sm font-semibold text-brand-charcoal">Could not load bookings</p><p className="mt-2 text-sm text-brand-muted">{fetchError}</p><button onClick={fetchBookings} className="admin-button admin-button-quiet mt-5">Try again</button></div>
      ) : bookings.length === 0 ? (
        <div className="admin-empty"><p className="text-sm font-semibold text-brand-charcoal">No bookings in this view</p><p className="mt-2 text-sm text-brand-muted">New requests will appear here as clients book online.</p></div>
      ) : (
        <div className="admin-booking-list">
          {bookings.map((booking) => (
            <article key={booking.id} className="admin-booking-card">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex min-w-0 items-center gap-3">
                    <h2 className="min-w-0 flex-1 truncate font-display text-xl font-semibold tracking-[-0.025em] text-brand-charcoal">{booking.customer_name}</h2>
                    <span className={cn("admin-badge shrink-0 whitespace-nowrap", BOOKING_STATUSES[booking.status]?.color)}>{BOOKING_STATUSES[booking.status]?.label}</span>
                  </div>
                  {confirmedNoticeId === booking.id && <p className="mb-2 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald-700" role="status">Booking confirmed</p>}
                  <div className="admin-booking-meta">
                    <span><strong className="font-medium text-brand-charcoal">{booking.services?.name || "Service not set"}</strong><br /><span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">{booking.hair_options?.name && <BookingColourLabel label="Primary" name={booking.hair_options.name} />}{booking.secondary_hair_options?.name && <BookingColourLabel label="Backup" name={booking.secondary_hair_options.name} />}</span><br /><span className="text-xs">{booking.services?.duration_minutes || 0} min appointment</span></span>
                    <span>{formatDateTime(booking.start_time)}<br /><span className="text-xs">{booking.own_fibre || booking.buy_own_hair ? "No deposit · Pay at studio" : "R175 deposit"}{isAfterHoursBooking(booking) ? ` · After hours +${formatCurrency(AFTER_HOURS_SURCHARGE)}` : ""}{booking.short_hair ? " · Short hair preparation included" : ""}{booking.cluster_lashes ? " · Cluster Lashes +R150" : ""}{booking.own_fibre ? " · Own fibre -R100" : ""}{booking.buy_own_hair ? " · Buy my own hair R550 · Text SHEdidTHAT for brand" : ""}</span></span>
                    <span><strong className="font-medium text-brand-charcoal">{formatCurrency(booking.total_price || booking.amount_due)}</strong><br /><span className="text-xs">Ref {booking.reference}</span></span>
                  </div>
                  <p className="mt-3 truncate text-xs text-brand-muted">{booking.email} · {booking.phone}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                  {booking.payment_proofs?.length > 0 && <a href={booking.payment_proofs[0].file_url} target="_blank" rel="noopener noreferrer" className="admin-button admin-button-quiet admin-button-compact"><FileText className="h-4 w-4" /> View POP <ExternalLink className="h-3 w-3" /></a>}
                  <AddToCalendarButton compact appointment={{ id: booking.id, customer_name: booking.customer_name, email: booking.email, phone: booking.phone, start_time: booking.start_time, end_time: booking.end_time, reference: booking.reference, service_name: booking.services?.name }} />
                  {booking.status !== "CANCELLED" && <button onClick={() => { setSelectedBooking(booking); setReviewNote(""); }} className="admin-button admin-button-primary admin-button-compact"><Eye className="h-4 w-4" /> {booking.status === "CONFIRMED" ? "Manage" : "Review"}</button>}
                  <Link href="/admin/calendar" className="admin-icon-button" aria-label={`View ${booking.customer_name} on calendar`}><ChevronRight className="h-4 w-4" /></Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {selectedBooking && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="review-booking-title">
          <div className="admin-modal">
            <div className="flex items-start justify-between gap-4"><div><p className="admin-kicker">{selectedBooking.status === "CONFIRMED" ? "Appointment management" : "Payment review"}</p><h2 id="review-booking-title" className="mt-2 font-display text-3xl font-semibold tracking-[-0.04em] text-brand-charcoal">{selectedBooking.status === "CONFIRMED" ? "Manage appointment" : "Review booking"}</h2></div><button onClick={() => setSelectedBooking(null)} className="admin-icon-button" aria-label="Close review"><XCircle className="h-5 w-5" /></button></div>
            <div className="mt-7 space-y-4 rounded-2xl bg-[#f5f3f0] p-4 text-sm">
              <div className="flex justify-between gap-4"><span className="text-brand-muted">Customer</span><strong>{selectedBooking.customer_name}</strong></div>
              <div className="flex justify-between gap-4"><span className="text-brand-muted">Service</span><strong>{selectedBooking.services?.name || "Service not set"}</strong></div>
              {selectedBooking.hair_options?.name && <div className="flex justify-between gap-4"><span className="text-brand-muted">Primary colour</span><strong className="inline-flex items-center gap-1.5"><HairColourSymbol name={selectedBooking.hair_options.name} />{selectedBooking.hair_options.name}</strong></div>}
              {selectedBooking.buy_own_hair && <div className="flex justify-between gap-4"><span className="text-brand-muted">Hair option</span><strong>Buy my own hair · R550<br /><span className="font-normal text-brand-muted">Text SHEdidTHAT to get the brand</span></strong></div>}
              {selectedBooking.secondary_hair_options?.name && <div className="flex justify-between gap-4"><span className="text-brand-muted">Backup colour</span><strong className="inline-flex items-center gap-1.5"><HairColourSymbol name={selectedBooking.secondary_hair_options.name} />{selectedBooking.secondary_hair_options.name}</strong></div>}
              <div className="flex justify-between gap-4"><span className="text-brand-muted">Appointment</span><strong className="text-right">{formatDateTime(selectedBooking.start_time)}</strong></div>
              {isAfterHoursBooking(selectedBooking) && <div className="flex justify-between gap-4"><span className="text-brand-muted">After-hours appointment</span><strong>+{formatCurrency(AFTER_HOURS_SURCHARGE)}</strong></div>}
              {selectedBooking.short_hair && <div className="flex justify-between gap-4"><span className="text-brand-muted">Short hair</span><strong>Specialised preparation included</strong></div>}
              {selectedBooking.super_short_hair && <div className="flex justify-between gap-4"><span className="text-brand-muted">Super short hair</span><strong>Needle cornrows</strong></div>}
              <div className="flex justify-between gap-4"><span className="text-brand-muted">Total price</span><strong className="text-brand-rose">{formatCurrency(selectedBooking.total_price || selectedBooking.amount_due)}</strong></div>
              {selectedBooking.own_fibre && <div className="flex justify-between gap-4"><span className="text-brand-muted">Fibre</span><strong>Customer-supplied · -R100</strong></div>}
              <div className="flex justify-between gap-4"><span className="text-brand-muted">{selectedBooking.own_fibre ? "Payment" : "Deposit due"}</span><strong>{selectedBooking.own_fibre ? `Full amount at studio · ${formatCurrency(selectedBooking.total_price)}` : formatCurrency(selectedBooking.amount_due)}</strong></div>
              <div className="flex justify-between gap-4"><span className="text-brand-muted">Reference</span><strong className="font-mono">{selectedBooking.reference}</strong></div>
            </div>
            {selectedBooking.status !== "CONFIRMED" && <div className="mt-6"><label className="admin-label" htmlFor="review-note">Admin note</label><textarea id="review-note" className="admin-input min-h-24 resize-y" placeholder="Add context for the client or your team" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} /></div>}
            <button onClick={() => handleResendEmail(selectedBooking.id)} disabled={actionLoading} className="admin-button mt-4 w-full border border-brand-charcoal/10 bg-white text-brand-charcoal hover:bg-brand-cream">Resend client email</button>
            {selectedBooking.status === "CONFIRMED" ? (
              <button onClick={() => { if (window.confirm("Cancel this appointment and release its time slot?")) handleAction(selectedBooking.id, "CANCEL"); }} disabled={actionLoading} className="admin-button mt-6 w-full border border-red-200 bg-red-50 text-red-700 hover:bg-red-100">{actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><XCircle className="h-4 w-4" /> Cancel appointment</>}</button>
            ) : (
              <div className="mt-6 flex flex-col gap-3 sm:flex-row"><button onClick={() => handleAction(selectedBooking.id, "APPROVE")} disabled={actionLoading} className="admin-button flex-1 bg-emerald-600 text-white hover:bg-emerald-700">{actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><CheckCircle className="h-4 w-4" /> Approve booking</>}</button><button onClick={() => handleAction(selectedBooking.id, "REJECT")} disabled={actionLoading} className="admin-button flex-1 border border-red-200 bg-red-50 text-red-700 hover:bg-red-100">{actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><XCircle className="h-4 w-4" /> Reject</>}</button></div>
            )}
            <div className="mt-3"><AddToCalendarButton appointment={{ id: selectedBooking.id, customer_name: selectedBooking.customer_name, email: selectedBooking.email, phone: selectedBooking.phone, start_time: selectedBooking.start_time, end_time: selectedBooking.end_time, reference: selectedBooking.reference, service_name: selectedBooking.services?.name }} /></div>
          </div>
        </div>
      )}
    </section>
  );
}
