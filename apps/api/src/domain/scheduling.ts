import {
  type Preferences,
  morningSearchHour as morningHour,
  afternoonSearchHour as afternoonHour,
} from "@outpost/contracts";

export const minuteMs = 60_000;

const toronto = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

export function dueSlot(now: Date, schedule: Preferences["schedule"]) {
  if (schedule === "paused") return;
  const { year, month, day, hour } = Object.fromEntries(
    toronto.formatToParts(now).map((p) => [p.type, p.value]),
  );
  const localDay = new Date(year + "-" + month + "-" + day + "T00:00:00Z");
  const beforeMorning = Number(hour) < morningHour;
  const yesterday = 1;
  if (beforeMorning) localDay.setUTCDate(localDay.getUTCDate() - yesterday);
  const afternoon = schedule === "twice" && (beforeMorning || Number(hour) >= afternoonHour);
  const hourDigits = 2;
  const dueHour = afternoon ? afternoonHour : morningHour;
  return (
    localDay.toISOString().split("T").shift() + "-" + String(dueHour).padStart(hourDigits, "0")
  );
}
