"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { readTripEstimate, readTripRequestId } from "@/lib/untyped";
import type { FormState } from "@/components/forms";

import { problem, type TripInput } from "./rules";
export type EstimateResult =
  | { ok: true; totalCents: number | null; currency: string; days: number | null; lines: { label: string | null; amountCents: number | null }[] }
  | { ok: false; message: string };

function normalise(i: TripInput) {
  return {
    p_start: i.start,
    p_end: i.end,
    p_travellers: i.travellers,
    p_visa_letters: i.visaLetters,
    p_car_days: i.carDays,
    p_airport_pickups: i.airportPickups,
    p_hotel_help: Boolean(i.hotelHelp),
  };
}

/**
 * Live price — tk_trip_estimate (READ). Every figure on the request screen
 * comes from here; nothing is hard-coded (BRIEF §6). The return is Json, read
 * with guessed keys (G5); if no total is found the screen says the trip desk
 * confirms the fee, rather than showing a number.
 */
export async function estimateTrip(input: TripInput): Promise<EstimateResult> {
  const issue = problem(input);
  if (issue) return { ok: false, message: issue };
  const supabase = await createClient();
  const { data, error } = await rpc(supabase, "tk_trip_estimate", normalise(input));
  if (error) {
    console.error("[visit-china] tk_trip_estimate failed:", error.message);
    return { ok: false, message: "The estimate could not be worked out just now." };
  }
  return { ok: true, ...readTripEstimate(data) };
}

/** tk_request_trip — WRITE, wired, not exercised. */
export async function requestTrip(_prev: FormState, form: FormData): Promise<FormState> {
  const project = String(form.get("project") ?? "");
  const input: TripInput = {
    start: String(form.get("start") ?? ""),
    end: String(form.get("end") ?? ""),
    travellers: Number(form.get("travellers") ?? 1),
    visaLetters: Number(form.get("visa_letters") ?? 0),
    carDays: Number(form.get("car_days") ?? 0),
    airportPickups: Number(form.get("airport_pickups") ?? 0),
    hotelHelp: form.get("hotel_help") === "yes",
  };
  const message = String(form.get("message") ?? "").trim();
  if (message.length > 2000) return {ok:false,message:"Keep the message within 2,000 characters."};
  if (!project) return { ok: false, message: "Choose the turnkey project this visit is for." };
  const issue = problem(input);
  if (issue) return { ok: false, message: issue };

  const supabase = await createClient();
  const { data, error } = await rpc(supabase, "tk_request_trip", {
    ...normalise(input),
    p_project: project,
    ...(message ? { p_message: message } : {}),
  });
  if (error) {
    console.error("[visit-china] tk_request_trip failed:", error.message);
    if (error.message.startsWith("TRIP_OPEN")) return {ok:false,message:"This project already has a visit. Open it from Visit China to request changes."};
    return { ok: false, message: "We couldn’t confirm the request. Check your trips before retrying." };
  }
  revalidatePath("/visit-china");
  const id = data && typeof data === "object" && "id" in data && typeof data.id === "string" ? data.id : readTripRequestId(data);
  if (id) redirect(`/visit-china/${id}`);
  redirect("/visit-china");
}
