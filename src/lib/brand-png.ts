import { markSvg, type Kit } from "./brand-kit.ts";
export async function png(kit: Kit) {
  const src = URL.createObjectURL(
    new Blob([markSvg(kit)], { type: "image/svg+xml" }),
  );
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.drawImage(img, 0, 0, 1024, 1024);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((x) => (x ? resolve(x) : reject(Error())), "image/png"),
    );
    return new File([blob], "logo.png", { type: "image/png" });
  } finally {
    URL.revokeObjectURL(src);
  }
}
