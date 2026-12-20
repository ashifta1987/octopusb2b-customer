import type { Draft } from './drafts';

// An incoming website brief is a suggestion. It cannot set a file, draft version, account or price tier.
export function websiteBrief(query: Record<string,string|string[]|undefined>): Draft {
  const field = (name:string, limit:number) => {
    const raw = query[name];
    return typeof raw === 'string' ? raw.trim().slice(0, limit) : '';
  };
  const item: Draft = {};
  const title = field('title',160);
  const city = field('city',120);
  const country = field('country',3).toUpperCase();
  const quantity = field('qty',10);
  const target = field('targetUsd',12);
  const term = field('term',4);
  const category = field('category',80).replace(/-/g,' ');
  const details = [category && 'Category: ' + category, field('notes',350), term === 'DAP' && 'Please quote DAP.'].filter(Boolean);
  if (title) item.title = title;
  if (city) item.city = city;
  if (/^[A-Z]{2}$/.test(country)) item.country = country;
  if (/^[1-9]\d{0,8}$/.test(quantity)) item.qty = quantity;
  if (/^\d{1,7}(\.\d{1,2})?$/.test(target) && Number(target)>0) item.target = target;
  if (term === 'DDP') item.incoterm = 'DDP';
  if (details.length) item.spec = details.join('\n');
  return item;
}
