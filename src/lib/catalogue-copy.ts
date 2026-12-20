// Display names only. Product detail, search, quotes and checkout retain the original title.
const names = new Map<string, string>([
  ['Press type dishwashing Liquid storage box for cross border kitchen cleaning.', 'Dish soap dispenser'],
  ['USB-A to USB-C Braided Charging Cable, 1m, Aluminium Shell', 'Braided USB-A to USB-C cable, 1 m'],
  ['Screenless Health & Fitness Tracker Smart Band with 24/7 Heart Rate, HRV, SpO2 & Sleep Monitoring', 'Screenless fitness tracker with sleep monitoring'],
  ['165W GaN Charging Station, 3C+3A, White or Black, 6 Ports', '165W GaN charging station, 6 ports'],
  ['Smart Projector X7, Android 14, 650-750 ANSI, 1080p, 2GB/16GB, Auto Focus, OEM', 'X7 Full HD smart projector, Android 14'],
  ['Outdoor LED Wall Lantern, Round Pleated Shade on Swan-Neck Arm, 12W Osram LED, 3000K, 7 Housing Colours', 'Outdoor LED wall lantern, 12W, 3000K'],
  ['Low-Profile Smart Aroma Diffuser S10, Digital Display, 1800mAh, Timed Misting, OEM', 'S10 smart aroma diffuser, 1800 mAh'],
]);

export function cardTitle(title: string) {
  return names.get(title.trim()) ?? title;
}

export function minimumOrder(quantity: number, unit?: string | null) {
  const label = !unit || /^(pcs?\.?|pieces?|units?)$/i.test(unit)
    ? (quantity === 1 ? 'unit' : 'units') : unit;
  return 'Minimum order: ' + quantity.toLocaleString('en-US') + ' ' + label;
}
