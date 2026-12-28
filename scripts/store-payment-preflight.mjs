// Offline only. Input is a JSON array of {key, target, gitBranch} descriptors, never values.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const required = [
  "AW_PARTNER_SANDBOX_CLIENT_ID", "AW_PARTNER_SANDBOX_CLIENT_SECRET",
  "AW_PARTNER_SANDBOX_KEY", "AW_PARTNER_SANDBOX_ORIGIN", "AW_ZAYAD_TEST_ORG",
];
const flag = "MERCHANT_PAYMENT_SANDBOX";
const keys = [...required,flag];

export function preflight(rows,branch) {
  if (!Array.isArray(rows) || !branch || typeof branch !== "string" ||
      !branch.trim() || ["main","master"].includes(branch) || rows.some(row=>
      !row || typeof row.key !== "string" || !Array.isArray(row.target) ||
      !row.target.every(t=>typeof t === "string") ||
      (row.gitBranch != null && typeof row.gitBranch !== "string") ||
      Object.keys(row).some(k=>!["key","target","gitBranch"].includes(k))))
    throw Error("Expected branch-specific metadata only. Omit all values.");
  const matches = key=>rows.filter(row=>row.key===key && row.target.length===1 &&
    row.target[0]==="preview" && row.gitBranch===branch);
  const misplaced = keys.filter(key=>rows.some(row=>row.key===key &&
    (row.target.length!==1 || row.target[0]!=="preview" || !row.gitBranch)));
  return {
    missing:required.filter(k=>matches(k).length===0),
    duplicates:keys.filter(k=>matches(k).length>1),
    misplaced,
    pilotFlag:matches(flag).length ? "present, value unverified" : "absent",
    providerAccess:"unverified",
    checkout:"off",
    decision:"hold",
  };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const report=preflight(JSON.parse(readFileSync(0,"utf8")),process.argv[2]);
    console.log(JSON.stringify(report,null,2));
    if (report.missing.length || report.duplicates.length || report.misplaced.length) process.exitCode=1;
  } catch {
    console.error("Invalid metadata. Supply a preview branch and descriptors with no values.");
    process.exitCode=2;
  }
}
