import {issuedStatuses} from "@/lib/statement";
import type { Row } from "@/lib/types";
import type { getViewer } from "@/lib/viewer";
import { collect } from "./metrics";
import { loadWallet } from "@/lib/wallet";

type Client = Awaited<ReturnType<typeof getViewer>>["supabase"];

export async function readAccount(db: Client, org: string, single: boolean) {
  const count = { count: "exact" } as const;
  const [rfqs, quotes, orders, shipments, docs, tickets, wallet] =
    await Promise.all([
      collect((i) =>
        db
          .from("rfqs")
          .select("id,code,title,status,created_at,quantity,unit", count)
          .eq("org_id", org)
          .order("created_at", { ascending: false })
          .order("id")
          .range(i, i + 499)
          .returns<
            Pick<
              Row<"rfqs">,
              | "id"
              | "code"
              | "title"
              | "status"
              | "created_at"
              | "quantity"
              | "unit"
            >[]
          >(),
      ),
      collect((i) =>
        db
          .from("quotes")
          .select(
            "id,code,rfq_id,status,valid_until,created_at,rfqs!inner(org_id)",
            count,
          )
          .eq("rfqs.org_id", org)
          .order("created_at", { ascending: false })
          .order("id")
          .range(i, i + 499)
          .returns<
            Pick<
              Row<"quotes">,
              "id" | "code" | "rfq_id" | "status" | "valid_until" | "created_at"
            >[]
          >(),
      ),
      collect((i) =>
        db
          .from("orders")
          .select(
            "id,code,title,status,total_cents,paid_cents,currency,created_at,balance_due_at",
            count,
          )
          .eq("org_id", org)
          .order("created_at", { ascending: false })
          .order("id")
          .range(i, i + 499)
          .returns<
            Pick<
              Row<"orders">,
              | "id"
              | "code"
              | "title"
              | "status"
              | "total_cents"
              | "paid_cents"
              | "currency"
              | "created_at"
              | "balance_due_at"
            >[]
          >(),
      ),
      collect((i) =>
        db
          .from("shipments")
          .select("id,code,status,created_at,tracking_no,eta", count)
          .eq("org_id", org)
          .order("created_at", { ascending: false })
          .order("id")
          .range(i, i + 499)
          .returns<
            Pick<
              Row<"shipments">,
              "id" | "code" | "status" | "created_at" | "tracking_no" | "eta"
            >[]
          >(),
      ),
      collect((i) =>
        db
          .from("documents")
          .select(
            "id,number,status,doc_type,amount_cents,paid_cents,currency,due_at",
            count,
          )
          .in("status",issuedStatuses)
          .eq("org_id", org)
          .order("id")
          .range(i, i + 499)
          .returns<
            Pick<
              Row<"documents">,
              | "id"
              | "number"
              | "status"
              | "doc_type"
              | "amount_cents"
              | "paid_cents"
              | "currency"
              | "due_at"
            >[]
          >(),
      ),
      db
        .from("tickets")
        .select("id", { ...count, head: true })
        .eq("org_id", org)
        .eq("status", "waiting_customer"),
      // The wallet RPCs have no org argument. Never attribute a shared result to a selected company.
      single ? loadWallet(db) : null,
    ]);
  return {
    rfqs,
    quotes,
    orders,
    shipments,
    docs,
    tickets: tickets.error ? null : tickets.count,
    wallet,
  };
}
