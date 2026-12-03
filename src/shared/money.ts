/** Profitum's fee for holding a service deposit. Platform revenue, not refundable. */
export function depositFeeMdl(amount: number, percent = 5): number {
  if (!Number.isInteger(amount) || amount <= 0) return 0;
  if (percent <= 0) return 0;
  return Math.max(1, Math.round((amount * percent) / 100));
}
