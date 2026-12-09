/**
 * Writes whose PAYLOAD shape is a guess are shipped switched off.
 *
 * These functions take a Json argument with no typed shape (`p_lines`, `p`).
 * Sending the wrong keys could create a half-filled record in production, so
 * the form is built and the call is wired, but the server action refuses
 * until the shape is confirmed against the function source and the flag is
 * set to true. Same approach as the top-up unit, which has since been
 * confirmed. Listed in NIGHT-REPORT.md.
 */
export const GUESSED_PAYLOAD_WRITES = {
  /** wh_create_asn(p_lines Json): guessed [{ item_id, expected_qty, cartons }] */
  wh_create_asn: false,
  /** create_brand_project(p Json): guessed brand_projects column names */
  create_brand_project: false,
} as const;

export const GUARDED_MESSAGE =
  "This form is not switched on yet, so nothing was sent. Tell us through Support and we will set it up with you.";
