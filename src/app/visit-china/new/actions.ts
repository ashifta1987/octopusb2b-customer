"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { readTripEstimate, readTripRequestId } from "@/lib/untyped";
import type { FormState } from "@/components/forms";

export type TripInput = {
  start: string;
  end: string;
  travellers: number;
  visaLetters: number;
  carDays: number;
  airportPickups: number;
  hotelHelp: boolean;
};

export type EstimateResult =
  | { ok: true; totalCents: number | null; currency: string; days: number | null; lines: { label: string | null; amountCents: number | null }[] }
  | { ok: false; message: string };

function clampInt(n: unknown, min: number, max: number) {
  const v = Math.trunc(Number(n));
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function normalise(i: TripInput) {
  return {
    p_start: i.start,
    p_end: i.end,
    p_travellers: clampInt(i.travellers, 1, 50),
    p_visa_letters: clampInt(i.visaLetters, 0, 50),
    p_car_days: clampInt(i.carDays, 0, 60),
    p_airport_pickups: clampInt(i.airportPickups, 0, 50),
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
  if (!input.start || !input.end || input.end < input.start) return { ok: false, message: "Choose your arrival and departure dates." };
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
  const message = String(form.get("message") ?? "").trim().slice(0, 2000);
  if (!project) return { ok: false, message: "Choose the turnkey project this visit is for." };
  if (!input.start || !input.end || input.end < input.start) return { ok: false, message: "Choose your arrival and departure dates." };

  const supabase = await createClient();
  const { data, error } = await rpc(supabase, "tk_request_trip", {
    ...normalise(input),
    p_project: project,
    ...(message ? { p_message: message } : {}),
  });
  if (error) {
    console.error("[visit-china] tk_request_trip failed:", error.message);
    return { ok: false, message: "We could not send the request. Nothing was charged — try again." };
  }
  revalidatePath("/visit-china");
  const id = readTripRequestId(data);
  if (id) redirect(`/visit-china/${id}`);
  return { ok: true, message: "Request sent. We confirm dates and the fee in writing, usually within 2 working days." };
}
