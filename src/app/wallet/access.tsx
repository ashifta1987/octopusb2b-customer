import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";

export async function WalletAccess() {
  const { user, supabase } = await getViewer();
  if (!user) return <SignInState what="your wallet" />;

  const { data: staff, error } = await rpc(supabase, "is_staff");
  if (error || typeof staff !== "boolean") {
    return <p role="alert" className="mt-4">We couldn’t check wallet access. Refresh this page to try again.</p>;
  }
  if (!staff) return <NoCompanyState what="your wallet" />;

  return (
    <section aria-labelledby="wallet-access" className="mt-4 max-w-xl rounded-card border border-line bg-white p-5">
      <h2 id="wallet-access" className="font-semibold text-heading">Sign in with a customer account</h2>
      <p className="mt-2 text-sm text-[#374151]">
        You’re signed in as Octopus staff. This login has no customer wallet.
        Choose Sign out in the account menu, then sign in with a customer account that has wallet access.
      </p>
    </section>
  );
}
