export const PRODUCT_PAGE = 60;
export const PROJECT_PAGE = 30;
export const HQ_BATCH = 24;

type Batch<T> = { rows: T[]; total: number; categories?: string[]; page?: number };
type Result<T> = {data: Batch<T> | null; error: { message: string } | null};

// HQ returns 24 items per request. Website-sized pages overlap one HQ batch.
// Read only within this signed-in request and keep every filter on each call.
export async function productPage<T>(
  page: number,
  read: (batch: number) => PromiseLike<Result<T>>,
  key: (row: T) => string,
): Promise<Result<T>> {
  const start = (Math.min(page, Math.floor(2147483647 / PRODUCT_PAGE)) - 1) * PRODUCT_PAGE;
  const first = Math.floor(start / HQ_BATCH) + 1;
  const offset = start % HQ_BATCH;
  const head = await read(first);
  if (head.error || !head.data) return head;
  const { total } = head.data;
  const last = Math.ceil(Math.min(total, start + PRODUCT_PAGE) / HQ_BATCH);
  const tail = await Promise.all(Array.from({ length: Math.max(0, last-first) }, (_, i) => read(first+i+1)));
  const rows = [...head.data.rows];
  for (const part of tail) {
    if (part.error || !part.data) return {data:null,error:part.error ?? {message:"Missing catalogue batch"}};
    rows.push(...part.data.rows);
  }
  const visible = start >= total ? [] : rows.slice(offset, offset+PRODUCT_PAGE);
  return { data: { ...head.data, page, rows: Array.from(new Map(visible.map(r=>[key(r),r])).values()) }, error:null };
}
