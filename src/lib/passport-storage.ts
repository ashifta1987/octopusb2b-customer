/**
 * Passport storage (BRIEF §3b, §6).
 *  - Private bucket `turnkey-passports`.
 *  - Viewing only through 60-second signed URLs, opened in a new tab —
 *    never an <img> with a long-lived URL.
 *  - Paths are never logged, rendered or put in an error message.
 *
 * PATH CONVENTION — GUESS: `<project_id>/<trip_id>/<traveller_id>.<ext>`.
 * The brief names the bucket but not the path layout. The storage policy
 * (tk_passport_file_visible) decides; if this layout is wrong the upload is
 * refused and nothing is stored. Listed in NIGHT-REPORT.
 */
export const PASSPORT_BUCKET = "turnkey-passports";
export const PASSPORT_URL_SECONDS = 60;
export const PASSPORT_MAX_BYTES = 10 * 1024 * 1024;
export const PASSPORT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

export function passportPath(projectId: string, tripId: string, travellerId: string, mime: string) {
  return `${projectId}/${tripId}/${travellerId}.${PASSPORT_TYPES[mime] ?? "bin"}`;
}
