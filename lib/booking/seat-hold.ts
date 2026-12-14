// Pure and dependency-free so server and client components can both import it.
// expire_booking_holds() only acts on these statuses, so the hold deadline
// means nothing for confirmed, completed, cancelled or unknown statuses.
const holdStatuses: readonly string[] = ["pending", "awaiting_payment"];

export function seatHoldApplies(status: string, holdExpiresAt: string | null | undefined): boolean {
  return holdStatuses.includes(status) && typeof holdExpiresAt === "string" && holdExpiresAt.trim() !== "";
}
