import Link from "next/link";
import { LoadFailed } from "@/components/catalogue/parts";
import { Card, formatDate } from "@/components/detail";
import { ActionForm, Field, area } from "@/components/forms";
import type { Database } from "@/lib/database.types";
import { getViewer } from "@/lib/viewer";
import { confirmGoods, reportDefect } from "./inspection-actions";

type Gate = Pick<
  Database["public"]["Tables"]["orders"]["Row"],
  | "inspection_status" | "inspection_window_ends_at" | "inspection_report_doc_id" | "defect_summary"
  | "defect_resolution" | "defect_resolved_at" | "accepted_as_conforming" | "delivered_at"
>;
const COLUMNS =
  "inspection_status, inspection_window_ends_at, inspection_report_doc_id, defect_summary, defect_resolution, defect_resolved_at, accepted_as_conforming, delivered_at";

/** Inspection report, deadline and defects. Accepting the balance for payment belongs to the payment work. */
export async function OrderInspection({ order, code }: { order: string; code: string }) {
  const { supabase } = await getViewer();
  const { data: gate, error } = await supabase.from("orders").select(COLUMNS).eq("id", order).maybeSingle().returns<Gate | null>();
  if (error) {
    console.error("[inspection] query failed:", error.message);
    return <Card title="Inspection"><LoadFailed what="The inspection" /></Card>;
  }
  if (!gate) return null;
  const ends = gate.inspection_window_ends_at;
  const open = gate.inspection_status === "window_open" && !!ends && new Date(ends).getTime() > Date.now();
  return (
    <Card title="Inspection">
      <div className="space-y-3 text-sm">
        {gate.inspection_report_doc_id ? (
          <Link className="font-semibold text-primary underline" href={"/documents/" + gate.inspection_report_doc_id}>Open inspection report</Link>
        ) : (
          <p className="text-slate-600">No inspection report yet. It appears here when we issue it.</p>
        )}
        {gate.inspection_status === "defect_raised" && (
          <p role="status"><strong>You reported a problem.</strong> The balance due date is paused until we resolve it.{gate.defect_summary && <span className="mt-1 block whitespace-pre-wrap break-words">{gate.defect_summary}</span>}</p>
        )}
        {gate.defect_resolved_at && gate.defect_resolution && (
          <p><strong>Resolved {formatDate(gate.defect_resolved_at)}.</strong> <span className="whitespace-pre-wrap break-words">{gate.defect_resolution}</span></p>
        )}
        {open && (
          <>
            <p>Check the report and tell us about any problem by <strong>{new Date(ends).toUTCString()}</strong>. After that, the balance falls due.</p>
            <ActionForm action={reportDefect.bind(null, order)} submit="Report a problem">
              <Field label="What is wrong?" help="Name the item, the quantity affected and what you expected.">
                <textarea name="summary" rows={4} minLength={3} maxLength={2000} required className={area} />
              </Field>
            </ActionForm>
          </>
        )}
        {gate.accepted_as_conforming ? (
          <p>You confirmed that the goods match your order.</p>
        ) : gate.delivered_at && (
          <ActionForm action={confirmGoods.bind(null, order)} submit="Confirm goods">
            <label className="flex items-start gap-2"><input type="checkbox" name="confirm" value="yes" required className="mt-1" /> The goods on {code} match what I ordered. If anything is wrong, contact Support instead.</label>
          </ActionForm>
        )}
      </div>
    </Card>
  );
}
