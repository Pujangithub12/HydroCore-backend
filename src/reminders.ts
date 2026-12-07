export type Reminder = "EXPIRED" | "1_WEEK" | "1_MONTH" | "6_MONTHS" | null;

// daysLeft = whole days from today until the expiry date
// reminder = the stage the license is currently in
export function getReminder(expiryDate: Date | null): {
  daysLeft: number | null;
  reminder: Reminder;
} {
  if (!expiryDate) return { daysLeft: null, reminder: null };

  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysLeft = Math.round((expiryDate.getTime() - today) / 86_400_000);

  let reminder: Reminder = null;
  if (daysLeft < 0) reminder = "EXPIRED";
  else if (daysLeft <= 7) reminder = "1_WEEK";
  else if (daysLeft <= 30) reminder = "1_MONTH";
  else if (daysLeft <= 183) reminder = "6_MONTHS";

  return { daysLeft, reminder };
}