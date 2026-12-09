/**
 * Passport storage (BRIEF §3b, §6).
 *  - Private bucket `turnkey-passports`.
 *  - Viewing only through 60-second signed URLs, opened in a new tab —
 *    never an <img> with a long-lived URL.
 *  - Paths are never logged, rendered or put in an error message.
 *
 * PATH — CONFIRMED (BRIEF §3b, 9 Dec): `<project_id>/<trip_id>/<filename>`.
 * The storage policy calls tk_passport_can_upload(foldername[1], foldername[2]),
 * so the first two folders must be the project id then the trip id. Upload is
 * refused unless the trip is requested or confirmed, the project is open and
 * the caller is the project's customer. Reads go through
 * tk_passport_file_visible(name), which matches the stored file_path — so the
 * exact uploaded path is what tk_add_trip_passport registers.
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
