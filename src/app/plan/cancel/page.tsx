import { Shell } from "@/components/shell/Shell";
import { Breadcrumb, Card, PageHead } from "@/components/detail";
import { ActionForm, Field, area, field } from "@/components/forms";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { requestPlanChange } from "./actions";

export const dynamic = "force-dynamic";

export default async function CancelPlanPage() {
  const { user, orgIds } = await getViewer();
  const crumbs = [{ label: "Plan", href: "/plan" }, { label: "Pause or cancel" }];

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Pause or cancel your plan" />
      {!user ? (
        <SignInState what="your plan" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Plan" />
      ) : (
        <div className="mt-4 max-w-[760px] flex flex-col gap-4">
          <Card title="What each one does">
            <p className="text-[13px] text-[#374151]">
              <strong>Pausing</strong> keeps your stock in the warehouse, your store connection and your settings, and
              stops the monthly charge.
            </p>
            <p className="mt-2 text-[13px] text-[#374151]">
              <strong>Cancelling</strong> closes the service. Stock held for you has to leave the warehouse, so the
              team will agree a date with you before anything changes.
            </p>
            <p className="mt-2 text-[13px] text-[#6B7280]">
              Neither happens the moment you send this. Sourcing, quote requests, group buying, samples, Build your brand and Visit
              China are never on a plan and are not affected either way.
            </p>
          </Card>

          <Card title="Your request">
            <ActionForm
              action={requestPlanChange}
              submit="Send request"
              done={<p className="text-[13px] text-heading">Your request is with the team.</p>}
            >
              <Field label="What would you like to do?">
                <select name="what" className={field} defaultValue="pause">
                  <option value="pause">Pause the plan</option>
                  <option value="cancel">Cancel the plan</option>
                </select>
              </Field>
              <div className="mt-3">
                <Field label="Why?" help="If you are pausing, tell us roughly how long.">
                  <textarea name="reason" rows={4} className={area} required minLength={10} />
                </Field>
              </div>
            </ActionForm>
          </Card>
        </div>
      )}
    </Shell>
  );
}
