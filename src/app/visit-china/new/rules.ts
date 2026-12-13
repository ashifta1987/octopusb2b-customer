export type TripInput = {
  start: string;
  end: string;
  travellers: number;
  visaLetters: number;
  carDays: number;
  airportPickups: number;
  hotelHelp: boolean;
};

export function dayAfter(date: string, days: number) {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0,10);
}

export function problem(i: TripInput, today = new Date().toISOString().slice(0,10)) {
  for (const d of [i.start, i.end]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(d)) || dayAfter(d,0) !== d)
      return "Choose valid arrival and departure dates.";
  }
  if (i.start <= today || i.start > dayAfter(today,730)) return "Arrive between tomorrow and 730 days from today.";
  const days = (Date.parse(i.end) - Date.parse(i.start))/86400000 + 1;
  if (days < 1 || days > 30) return "Choose 1 to 30 days, including arrival and departure.";
  const within = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (!within(i.travellers,1,20)) return "Choose 1 to 20 travellers.";
  if (!within(i.visaLetters,0,i.travellers)) return "Choose at most one visa letter per traveller.";
  if (!within(i.carDays,0,days)) return "Car days cannot exceed the length of your stay.";
  if (!within(i.airportPickups,0,10)) return "Choose up to 10 airport pickups.";
  return null;
}
