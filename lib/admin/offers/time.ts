export function cairoLocalToIso(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw { code: "invalid_request" };
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (month < 1 || month > 12 || day < 1 || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw { code: "invalid_request" };
  }
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let epoch = desired;
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(epoch));
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const represented = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
    const difference = desired - represented;
    if (!difference) break;
    epoch += difference;
  }
  const check = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(epoch));
  const get = (type: string) => Number(check.find((part) => part.type === type)?.value);
  if (Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute")) !== desired) throw { code: "invalid_request" };
  return new Date(epoch).toISOString();
}
