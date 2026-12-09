import { Shell } from "@/components/shell/Shell";
import { Card, Intro, PageHead } from "@/components/detail";
import { ButtonLink } from "@/components/catalogue/parts";
import { ActionForm, Field, area, field } from "@/components/forms";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { requestRefund } from "./actions";

export const dynamic = "force-dynamic";

export default async function RefundPage() {
  const { user, orgIds } = await getViewer();

  return (
    <Shell>
      <PageHead title="Request a refund" actions={<ButtonLink href="/wallet">Wallet</ButtonLink>} />
      <Intro>
        Money comes back to your Octopus wallet, against the invoice it was paid on, and a credit note is issued for
        it. From the wallet you can spend it on the next order or withdraw it to the account it came from.
      </Intro>
      {!user ? (
        <SignInState what="a refund" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Refunds" />
      ) : (
        <div className="mt-4 max-w-[760px] flex flex-col gap-4">
          <Card title="What to tell us">
            <p className="text-[13px] text-[#6B7280]">
              A refund is reviewed by the Octopus finance team before anything moves — it is not issued from this
              page. Give the invoice or order it relates to and what went wrong, and you will get a reference and a
              reply in Support.
            </p>
          </Card>

          <Card title="Your request">
            <ActionForm
              action={requestRefund}
              submit="Send refund request"
              done={<p className="text-[13px] text-heading">Your request is with the finance team.</p>}
            >
              <Field label="Invoice or order" help="The number it was paid against, if you have it.">
                <input name="reference" className={field} placeholder="INV-… or ORD-…" />
              </Field>
              <div className="mt-3">
                <Field label="What happened, and how much" help="Include the amount you are asking for.">
                  <textarea name="reason" rows={5} className={area} required minLength={10} />
                </Field>
              </div>
            </ActionForm>
          </Card>
        </div>
      )}
    </Shell>
  );
}
