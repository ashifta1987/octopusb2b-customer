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
  seed?: number,
): Promise<Result<T>> {
  const start = (Math.min(page, Math.floor(2147483647 / PRODUCT_PAGE)) - 1) * PRODUCT_PAGE;
  const first = Math.floor(start / HQ_BATCH) + 1;
  const offset = start % HQ_BATCH;
  const head = await read(seed ? 1 : first);
  if (head.error || !head.data) return head;
  const { total } = head.data;
  if (seed) {
    const picks = sourcingWindow(total,start,PRODUCT_PAGE,seed,HQ_BATCH);
    const parts = await Promise.all(picks.map(p=>p.offset===0 ? head : read(p.offset/HQ_BATCH+1)));
    const rows:T[] = [];
    for (const [i,part] of parts.entries()) {
      if (part.error || !part.data) return {data:null,error:part.error ?? {message:"Missing catalogue batch"}};
      rows.push(...part.data.rows.slice(picks[i].skip,picks[i].end));
    }
    const unique = Array.from(new Map(rows.map(row=>[key(row),row])).values());
    return { data:{...head.data,page,rows:mixed(unique,seed+page)},error:null };
  }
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
// A fresh visit gets a new order. Page links carry the same seed.
export function sourcingSeed(value?: string) {
  return value && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : 1 + Math.floor(Math.random()*999999999);
}

export function mixed<T>(items: T[], seed: number) {
  const result = items.slice();
  let state = seed;
  for (let i = result.length-1; i>0; i--) {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    const j = Math.floor(state / 4294967296 * (i+1));
    [result[i],result[j]] = [result[j],result[i]];
  }
  return result;
}

// Shuffle HQ batches, then mix their rows. The final partial batch can
// occur anywhere. Compute its real length before selecting page ranges.
export function sourcingWindow(total:number, start:number, count:number, seed:number, batchSize=24) {
  const batches = mixed(Array.from({length:Math.ceil(total/batchSize)},(_,i)=>i),seed);
  const picks: {offset:number; skip:number; end:number}[] = [];
  let pos = 0;
  for (const batch of batches) {
    const offset = batch * batchSize;
    const length = Math.min(batchSize,total-offset);
    if (pos >= start+count) break;
    if (pos+length > start) {
      picks.push({offset,skip:Math.max(0,start-pos),end:Math.min(length,start+count-pos)});
    }
    pos += length;
  }
  return picks;
}
