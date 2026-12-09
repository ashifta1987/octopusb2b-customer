import { Shell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { Card, Intro, PageHead } from "@/components/detail";
import { ActionForm } from "@/components/forms";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { countryName } from "@/lib/countries";
import { saveMarkets } from "./actions";

export const dynamic = "force-dynamic";

/**
 * The countries a merchant sells to — theirs to set.
 *
 * `set_dropship_markets` lets a merchant change their own list unless an
 * account manager has locked it, and `site_settings` publishes the countries
 * Octopus supports. Neither was ever shown, so every merchant was stuck with
 * the one country staff had assigned, and the product page looked as though
 * AE was all Octopus served.
 */

/** Mirrors the backend default, used only if the published list cannot be read. */
const FALLBACK = ["AE", "SA", "GB", "US", "DE", "FR", "NL", "AU", "CA", "SG", "KW", "QA", "BH", "OM"];

export default async function MarketsPage() {
  const { supabase, user, orgIds } = await getViewer();

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <PageHead title="Selling countries" />
        {!user ? <SignInState what="your selling countries" /> : <DropshipNoCompanyState />}
      </Shell>
    );
  }

  const [settings, countries] = await Promise.all([
    // site_settings selects collapse to `never` like every other table here,
    // so the row shape is named explicitly (see src/lib/rpc.ts).
    supabase
      .from("site_settings")
      .select("value")
      .eq("key", "dropship.supported_countries")
      .limit(1)
      .returns<{ value: unknown }[]>(),
    rpc(supabase, "get_dropship_countries"),
  ]);

  if (countries.error) console.error("[markets] get_dropship_countries failed:", countries.error.message);

  const raw = settings.data?.[0]?.value;
  const supported = (Array.isArray(raw) ? raw.filter((c): c is string => typeof c === "string") : FALLBACK)
    .map((c) => c.toUpperCase())
    .sort((a, b) => countryName(a).localeCompare(countryName(b)));

  const mine = countries.data ?? [];
  const chosen = new Set(mine.map((c) => c.country.toUpperCase()));
  const locked = mine.some((c) => c.locked_by_staff);
  const routed = new Set(mine.filter((c) => c.has_active_routes).map((c) => c.country.toUpperCase()));

  return (
    <Shell>
      <PageHead
        title="Selling countries"
        actions={<ButtonLink href="/dropship-catalogue">Dropship catalogue</ButtonLink>}
      />
      <Intro>
        Choose where your buyers are. Every product page then prices freight and landed cost for each of these
        countries, so you can price a market before you list in it.
      </Intro>

      <div className="mt-4 flex max-w-[760px] flex-col gap-4">
        {locked ? (
          <Card title="Locked by your account manager">
            <p className="text-[13px] leading-5 text-[#6B7280]">
              Your selling countries are set by your account manager and cannot be changed here. You sell to{" "}
              {[...chosen].map(countryName).join(", ") || "no country yet"}. Ask them to open another market.
            </p>
            <div className="mt-3">
              <ButtonLink href="/support/new?topic=dropship">Ask your account manager</ButtonLink>
            </div>
          </Card>
        ) : (
          <Card title="Where you sell">
            <ActionForm action={saveMarkets} submit="Save selling countries">
              <fieldset>
                <legend className="sr-only">Countries Octopus ships to</legend>
                <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                  {supported.map((code) => (
                    <label
                      key={code}
                      className="flex items-center gap-2.5 rounded-control px-1.5 py-1.5 text-[13px] hover:bg-[#F8F9FB]"
                    >
                      <input
                        type="checkbox"
                        name="country"
                        value={code}
                        defaultChecked={chosen.has(code)}
                        className="h-4 w-4 accent-[#3F3D8F]"
                      />
                      <span className="grow text-heading">{countryName(code)}</span>
                      {routed.has(code) && <span className="text-[11px] text-[#6B7280]">priced</span>}
                    </label>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          </Card>
        )}

        <Card title="What “priced” means">
          <p className="text-[13px] leading-5 text-[#6B7280]">
            A country marked <em>priced</em> has a carrier rate card loaded, so your product pages show freight and a
            landed cost for it. You can select a country without one — it will appear on your product pages saying no
            rate is loaded yet, which is your cue to ask us for it rather than a reason to guess a price.
          </p>
          <div className="mt-3">
            <ButtonLink href="/support/new?topic=dropship">Ask us to price a country</ButtonLink>
          </div>
        </Card>
      </div>
    </Shell>
  );
}
