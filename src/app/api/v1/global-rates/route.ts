import { appUrl } from "@/lib/hosts";
export async function GET() {
  try {
    const response = await fetch(appUrl("hq", "/api/v1/global-rates"), {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      return Response.json({}, { status: response.status === 429 ? 429 : 503 });
    const { source, week, rows } = await response.json();
    if (
      !["weekly", "cards"].includes(source) ||
      !Array.isArray(rows) ||
      rows.length > 3100 ||
      (source === "weekly" &&
        (typeof week !== "string" || !/^\d{4}-\d\d-\d\d$/.test(week)))
    )
      throw Error();
    const clean = rows.map(({ iso, grams, battery, zoned, minor, days }) => {
      if (
        typeof iso !== "string" ||
        !/^[A-Z]{2}$/.test(iso) ||
        ![100, 250, 500, 1000, 2000, 5000].includes(grams) ||
        typeof zoned !== "boolean" ||
        typeof battery !== "boolean" ||
        !Number.isSafeInteger(minor) ||
        minor < 1 ||
        typeof days !== "string" ||
        !/^([0-9]{1,3}([-~–][0-9]{1,3})?)?$/.test(days)
      )
        throw Error();
      return { iso, grams, battery, zoned, minor, days };
    });
    return Response.json(
      { source, week: source === "weekly" ? week : null, rows: clean },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json({}, { status: 503 });
  }
}
