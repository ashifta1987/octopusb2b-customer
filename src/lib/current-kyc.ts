type Company = { kyc_status:string; kyc_valid_until:string|null; archived_at:string|null };
export function currentKyc(company:Company|null|undefined,today=new Date().toISOString().slice(0,10)){
  if(!company || company.archived_at || company.kyc_valid_until === undefined) return "unknown";
  return company.kyc_status==="verified" && company.kyc_valid_until && company.kyc_valid_until<today
    ? "expired" : company.kyc_status;
}
