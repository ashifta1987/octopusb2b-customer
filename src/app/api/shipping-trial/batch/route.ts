import { quoteBatch } from "@/lib/quote-batch";

export async function POST(request: Request) {
  return quoteBatch(await request.text());
}
