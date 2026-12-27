import { StoreTraffic } from "@/components/store-builder/StoreTraffic";
import { notFound } from "next/navigation";
import { StoreCanvas } from "@/components/store-builder/StoreCanvas";
import { readPublicStore, storefrontMeta } from "@/lib/hosted-store-server";
import { isSlug } from "@/lib/store-pages";
type Props = { params: Promise<{ handle: string; slug: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Props) {
  const { handle, slug } = await params;
  return storefrontMeta(handle, undefined, slug);
}
export default async function StoreInformation({ params }: Props) {
  const { handle, slug } = await params;
  if (!isSlug(slug)) notFound();
  const store = await readPublicStore(handle);
  if (
    !store?.design ||
    !store.studio?.pages?.some((p) => p.enabled && p.slug === slug)
  )
    notFound();
  return (
    <main><StoreTraffic handle={handle} page={slug} />
      <StoreCanvas
        store={{ ...store, design: store.design }}
        handle={handle}
        page={slug}
      />
    </main>
  );
}
