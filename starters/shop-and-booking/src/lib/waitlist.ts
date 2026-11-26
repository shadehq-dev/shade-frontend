/*
 * The booking page's waitlist: the times that are full (`GET /slots`'s `full`, each with its day), grouped per day as
 * the free times are, and whether the time chosen is one of them, which makes the form join its waitlist instead of
 * booking it. Browser-safe, no SHADE package needed.
 */

/** A full time as `GET /slots` lists it. */
export interface FullTime {
  id: string
  date: string
  start: string
}

/** The full times per day, in the order given (earliest first), as the page shows them. */
export function fullByDay(full: readonly FullTime[]): { date: string, times: FullTime[] }[] {
  const days: { date: string, times: FullTime[] }[] = []
  for (const time of full) {
    if (days.at(-1)?.date !== time.date) days.push({ date: time.date, times: [] })
    days.at(-1)!.times.push(time)
  }
  return days
}

/** Whether the time chosen is full: then the form puts the visitor in line for it. */
export function isFull(full: readonly FullTime[] | undefined, chosen: string | null): boolean {
  return chosen !== null && (full ?? []).some(time => time.start === chosen)
}
