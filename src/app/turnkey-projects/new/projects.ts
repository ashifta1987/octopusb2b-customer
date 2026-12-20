const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function filterProjects<T extends {title:string; category:string}>(projects:T[], category:string, query:string) {
  const words = fold(query).split(/\s+/);
  return projects.filter(p => {
    if (category && p.category !== category) return false;
    const text = fold(p.title + " " + p.category);
    return words.every(word => text.includes(word));
  });
}

export function nextName(name:string, previous:string, next:string) {
  return !name.trim() || name === previous ? next : name;
}
