// Shared server guard for the one staging pilot. No preview or production wildcard.
export const zayadOrigin='https://octopusb2b-customer-git-sandbox-zayad-payments-6c-sanford1.vercel.app';
export const zayadPath='/dropship/payment-settings';
export function rehearsalEnabled(env:NodeJS.ProcessEnv,host:string|null){
  return env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='sandbox-zayad-payments-6c'&&
    env.NEXT_PUBLIC_SUPABASE_URL==='https://ydbxqrizjxpduqbgnwxg.supabase.co'&&host===new URL(zayadOrigin).host;
}
