import { sampleSandboxOnly } from "@/lib/sample-mode";

export function SamplePitch({ href, detail = false }: { href: string; detail?: boolean }) {
  return (
    <aside className="cc-sample-pitch" aria-label="Product samples">
      <div>
        <strong>Try before you sell.</strong>
        <p>{detail ? "Check the quality and packaging before listing this product." : "Buy a sample to check the quality and packaging before you list a product in your store."}</p>
        {sampleSandboxOnly && <small>Sample payments are in test mode.</small>}
      </div>
      <a href={href}>Try Now <span aria-hidden>↓</span></a>
    </aside>
  );
}
