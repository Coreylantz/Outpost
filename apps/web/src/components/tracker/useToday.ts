import { useEffect, useState } from "react";

// Swedish short dates match the date input’s YYYY-MM-DD in local time, including near UTC midnight.
const day = new Intl.DateTimeFormat("sv-SE");

export function useToday() {
  const [today, setToday] = useState(() => day.format());
  useEffect(() => {
    const now = new Date();
    const nextDay = 1;
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + nextDay);
    const timer = setTimeout(() => setToday(day.format()), midnight.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [today]);
  return today;
}
