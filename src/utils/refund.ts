type RefundBooking = {
  payment?: { status?: string };
  totalAmount?: number;
  estimatePayment?: { status?: string; totalAmount?: number };
  refundStatus?: string;
  refundAmount?: number;
};

// Mirror the booking limit for an immediate preview. The server checks again
// inside the transaction against the then-current amount.
export function refundBalance(booking?: RefundBooking | null) {
  const base = booking?.payment?.status === "PAID" ? booking.totalAmount ?? 0 : 0;
  const estimate = booking?.estimatePayment?.status === "PAID" ? booking.estimatePayment.totalAmount ?? 0 : 0;
  const paid = Math.round((base + estimate) * 100);
  const recorded = booking?.refundStatus === "PENDING" || booking?.refundStatus === "PROCESSED"
    ? Math.round((booking.refundAmount ?? 0) * 100) : 0;
  return { paid: paid / 100, recorded: recorded / 100, remaining: Math.max(0, paid - recorded) / 100 };
}
