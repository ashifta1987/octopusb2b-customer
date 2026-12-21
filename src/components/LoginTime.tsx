"use client";

import { useEffect, useState } from "react";

export function LoginTime({ value }: { value: string }) {
  const [zone, setZone] = useState("UTC");
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"), []);
  const date = new Date(value);
  return <time dateTime={date.toISOString()} suppressHydrationWarning>{date.toLocaleString("en-GB", {
    timeZone: zone, timeZoneName: "short", day: "numeric", month: "short",
    year: "numeric", hour: "2-digit", minute: "2-digit",
  })}</time>;
}

// Both historical and new alerts contain the session start in UTC.
// Parse explicitly so mobile browsers don't have to infer the date format.
export function LoginAlertBody({ body }: { body: string }) {
  const parts = body.match(/^(.+) · (\d{2}) ([A-Za-z]{3}) (\d{4}) (\d{2}):(\d{2}) UTC(.*)$/);
  if (!parts) return body;
  const [, device, day, month, year, hour, minute, rest] = parts;
  const index = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ").indexOf(month);
  if (index < 0) return body;
  const value = new Date(Date.UTC(+year, index, +day, +hour, +minute)).toISOString();
  return <>{device} · <LoginTime value={value}/>{rest}</>;
}
