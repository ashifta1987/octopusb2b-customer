export const destinations = "AW AF AO AI AX AL AD AE AR AM AS AQ TF AG AU AT AZ BI BE BJ BQ BF BD BG BH BS BA BL BY BZ BM BO BR BB BN BT BV BW CF CA CC CH CL CN CI CM CD CG CK CO KM CV CR CU CW CX KY CY CZ DE DJ DM DK DO DZ EC EG ER EH ES EE ET FI FJ FK FR FO FM GA GB GE GG GH GI GN GP GM GW GQ GR GD GL GT GF GU GY HK HM HN HR HT HU ID IM IN IO IE IR IQ IS IL IT JM JE JO JP KZ KE KG KH KI KN KR KW LA LB LR LY LC LI LK LS LT LU LV MO MF MA MC MD MG MV MX MH MK ML MT MM ME MN MP MZ MR MS MQ MU MW MY YT NA NC NE NF NG NI NU NL NO NP NR NZ OM PK PA PN PE PH PW PG PL PR KP PT PY PS PF QA RE RO RU RW SA SD SN SG GS SH SJ SB SL SV SM SO PM RS SS ST SR SK SI SE SZ SX SC SY TC TD TG TH TJ TK TM TL TO TT TN TR TV TW TZ UG UA UM UY US UZ VA VC VE VG VI VN VU WF WS YE ZA ZM ZW".split(" ");
/** Reference weight from the HQ item master. Individual services set their own rounding and divisor. */
export function referenceWeight(grams: number, cm: number[]) {
  if (!Number.isSafeInteger(grams) || grams < 1 || grams > 30000 || cm.length !== 3 ||
      !cm.every(n => Number.isFinite(n) && n > 0 && n <= 300)) return null;
  const mm = cm.map(n => Math.ceil(n * 10 - 1e-8));
  const volumeG = Math.ceil(mm.reduce((a, b) => a * b, 1) / 5000);
  return { volumeG, referenceG: Math.ceil(Math.max(grams, volumeG) / 100) * 100 };
}

export const needsPostcode = (country: string) => ["AU", "AR", "MY", "PH"].includes(country);
export const validPostcode = (country: string, postcode: string) =>
  postcode.trim() === "" ? !needsPostcode(country) :
    postcode.trim().length <= 20 && /^[\p{L}\p{N} -]+$/u.test(postcode.trim()) && /[\p{L}\p{N}]/u.test(postcode);

type Product = {
  weightG: number | null;
  billedWeightG: number | null;
  hasBattery: boolean | null;
  hasLiquid: boolean | null;
  hasMagnet: boolean | null;
  hasPowder: boolean | null;
};

function boxFields(value: unknown) {
  if (!value || typeof value !== "object") return [];
  const row = value as Record<string,unknown>;
  return ["l", "w", "h"].map(k => typeof row[k] === "number" || typeof row[k] === "string" ? Number(row[k]) : NaN);
}

export function productParcel(product: Product, box: unknown, country: string) {
  const cm = boxFields(box);
  const grams = product.weightG ?? 0;
  const weight = referenceWeight(grams, cm);
  if (!weight) return null;
  const restricted = product.hasMagnet || product.hasPowder || (product.hasBattery && product.hasLiquid);
  const [lengthCm, widthCm, heightCm] = cm.map(Math.ceil);
  return {
    cm,
    volumeG: weight.volumeG,
    referenceG: product.billedWeightG && product.billedWeightG >= grams ? product.billedWeightG : weight.referenceG,
    // The carrier applies its own volumetric rule. Never send our rounded reference as the actual weight.
    trial: restricted ? null : { country, weightG: grams, lengthCm, widthCm, heightCm,
      battery: !!product.hasBattery, liquid: !!product.hasLiquid },
  };
}

export type TrialParcel = NonNullable<NonNullable<ReturnType<typeof productParcel>>["trial"]>;

export const isDutyPaid = (incoterm: string | null) => incoterm?.trim().toUpperCase() === "DDP";

const fields = new Set(["mode","country","weightG","lengthCm","widthCm","heightCm","postcode","battery","liquid"]);
export function parseTrial(raw: string): (TrialParcel & { postcode?: string }) | null {
  let parcel;
  try { parcel = JSON.parse(raw); } catch { return null; }
  if (!parcel || typeof parcel !== "object" || Array.isArray(parcel) ||
      (parcel.mode !== undefined && parcel.mode !== "air") ||
      Object.keys(parcel).some(k => !fields.has(k))) return null;
  const { country, weightG, lengthCm, widthCm, heightCm, postcode = "", battery, liquid } = parcel;
  const box = [lengthCm, widthCm, heightCm];
  if (!destinations.includes(country) || !box.every(Number.isInteger) || !referenceWeight(weightG, box) ||
      typeof postcode !== "string" || !validPostcode(country, postcode) ||
      typeof battery !== "boolean" || typeof liquid !== "boolean" || (battery && liquid)) return null;
  return { country, weightG, lengthCm, widthCm, heightCm, postcode: postcode.trim(), battery, liquid };
}
