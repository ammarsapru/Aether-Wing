// Real airframe numbers for each jet, which drive its flight model (data.js flightModel → battle.js fly).
//   m     combat mass, kg (empty + about half fuel + air-to-air load)
//   S     wing reference area, m²          b   span, m (spread, for swing wings)
//   T     total thrust with afterburner, kN  Td  total dry thrust, kN
//   g     structural G limit               roll  peak roll rate, deg/s
//   cl    usable maximum lift coefficient (LERX, canards and blended bodies lift more; thin straight wings less)
//   aoa   usable angle of attack, deg (where lift stops building or the flight controls stop you)
// Approximate public figures; they are what make an F-104 a fast, wide-turning missile, an F-16 a sharp
// turner that holds its energy, a Mirage bleed speed in a hard turn (low aspect ratio delta) and a MiG-25 a
// straight-line interceptor. Variants without an entry use their parent's.
export const AIRFRAMES = {
  f86:       { m: 6300,  S: 29.1, b: 11.3,  T: 26.3,  Td: 26.3,  g: 7.33, roll: 180, cl: 1.2,  aoa: 18 },
  mig15:     { m: 4900,  S: 20.6, b: 10.08, T: 26.5,  Td: 26.5,  g: 8,    roll: 160, cl: 1.2,  aoa: 18 },
  mig17:     { m: 5300,  S: 22.6, b: 9.6,   T: 33.1,  Td: 26.5,  g: 8,    roll: 170, cl: 1.2,  aoa: 18 },
  meteor:    { m: 7100,  S: 32.5, b: 11.3,  T: 32,    Td: 32,    g: 7,    roll: 100, cl: 1.3,  aoa: 16 },
  me262:     { m: 6400,  S: 21.7, b: 12.6,  T: 17.6,  Td: 17.6,  g: 7,    roll: 90,  cl: 1.3,  aoa: 15 },
  hunter:    { m: 8000,  S: 32.4, b: 10.26, T: 45.1,  Td: 45.1,  g: 7.5,  roll: 180, cl: 1.2,  aoa: 18 },
  mystere:   { m: 8500,  S: 32,   b: 11.1,  T: 34.3,  Td: 34.3,  g: 7,    roll: 160, cl: 1.2,  aoa: 18 },
  f100:      { m: 13000, S: 35.8, b: 11.8,  T: 71.2,  Td: 45,    g: 7.33, roll: 180, cl: 1.1,  aoa: 18 },
  su7:       { m: 12500, S: 34,   b: 9.3,   T: 94,    Td: 66,    g: 7,    roll: 170, cl: 1.0,  aoa: 18 },
  mig21:     { m: 7000,  S: 23,   b: 7.15,  T: 56.4,  Td: 38.3,  g: 7,    roll: 180, cl: 1.1,  aoa: 22 },
  mig21b:    { m: 8000,  S: 23,   b: 7.15,  T: 70,    Td: 40,    g: 8.5,  roll: 200, cl: 1.15, aoa: 24 },
  mf1:       { m: 11500, S: 25,   b: 8.4,   T: 70.2,  Td: 49,    g: 7.5,  roll: 200, cl: 1.3,  aoa: 20 },
  f5e:       { m: 6700,  S: 17.3, b: 8.13,  T: 44.4,  Td: 31,    g: 7.33, roll: 220, cl: 1.4,  aoa: 25 },
  ja37:      { m: 15000, S: 46,   b: 10.6,  T: 125,   Td: 72,    g: 7,    roll: 180, cl: 1.35, aoa: 22 },
  tornado:   { m: 20000, S: 26.6, b: 13.9,  T: 143,   Td: 88,    g: 7.5,  roll: 180, cl: 1.3,  aoa: 20 },
  jaguar:    { m: 11000, S: 24.2, b: 8.7,   T: 65,    Td: 45.6,  g: 8.6,  roll: 160, cl: 1.1,  aoa: 18 },
  j8:        { m: 15000, S: 42.2, b: 9.34,  T: 131.8, Td: 85,    g: 7,    roll: 150, cl: 1.0,  aoa: 20 },
  f104:      { m: 9400,  S: 18.2, b: 6.68,  T: 69.4,  Td: 44.5,  g: 7.33, roll: 220, cl: .9,   aoa: 15 },
  mirage3:   { m: 9000,  S: 34.85, b: 8.22, T: 60.8,  Td: 41.2,  g: 7,    roll: 220, cl: 1.2,  aoa: 25 },
  mirage5:   { m: 9500,  S: 34.85, b: 8.22, T: 60.8,  Td: 41.2,  g: 7,    roll: 210, cl: 1.2,  aoa: 25 },
  f4e:       { m: 18800, S: 49.2, b: 11.7,  T: 159,   Td: 105.6, g: 7.33, roll: 180, cl: 1.2,  aoa: 20 },
  mig23:     { m: 15700, S: 34.2, b: 13.97, T: 127,   Td: 83.8,  g: 8,    roll: 180, cl: 1.2,  aoa: 22 },
  mig25:     { m: 34900, S: 61.4, b: 14,    T: 200,   Td: 147,   g: 4.5,  roll: 90,  cl: .95,  aoa: 15 },
  lightning: { m: 14000, S: 42,   b: 10.6,  T: 145.6, Td: 100,   g: 7,    roll: 200, cl: 1.2,  aoa: 20 },
  draken:    { m: 11000, S: 49.2, b: 9.4,   T: 77,    Td: 54,    g: 7.5,  roll: 200, cl: 1.3,  aoa: 25 },
  a10:       { m: 17000, S: 47,   b: 17.5,  T: 80.6,  Td: 80.6,  g: 7.33, roll: 120, cl: 1.5,  aoa: 18 },
  su25:      { m: 14600, S: 30.1, b: 14.36, T: 88.4,  Td: 88.4,  g: 6.5,  roll: 140, cl: 1.4,  aoa: 18 },
  harrier:   { m: 9000,  S: 18.7, b: 7.7,   T: 95.6,  Td: 95.6,  g: 7.8,  roll: 200, cl: 1.4,  aoa: 20 },
  lance:     { m: 12000, S: 27.87, b: 9.96, T: 129,   Td: 76,    g: 9,    roll: 300, cl: 1.6,  aoa: 25 },
  tejas:     { m: 9800,  S: 38.4, b: 8.2,   T: 89.8,  Td: 53.9,  g: 8,    roll: 250, cl: 1.45, aoa: 24 },
  thunder:   { m: 9100,  S: 24.4, b: 9.45,  T: 84.4,  Td: 49.4,  g: 8.5,  roll: 220, cl: 1.5,  aoa: 26 },
  borei:     { m: 23400, S: 62,   b: 14.7,  T: 245,   Td: 150,   g: 9,    roll: 270, cl: 1.8,  aoa: 30 },
  rafale:    { m: 14000, S: 45.7, b: 10.9,  T: 150,   Td: 100,   g: 9,    roll: 270, cl: 1.7,  aoa: 30 },
  f35:       { m: 22000, S: 42.7, b: 10.7,  T: 191,   Td: 125,   g: 9,    roll: 200, cl: 1.6,  aoa: 35 },
  j35:       { m: 20000, S: 40,   b: 11.5,  T: 186,   Td: 110,   g: 9,    roll: 220, cl: 1.6,  aoa: 30 },
  wraith:    { m: 29000, S: 78,   b: 13.56, T: 312,   Td: 232,   g: 9,    roll: 220, cl: 1.8,  aoa: 40 },
  f15:       { m: 20000, S: 56.5, b: 13.05, T: 211,   Td: 130,   g: 9,    roll: 200, cl: 1.5,  aoa: 30 },
  mig29:     { m: 15000, S: 38,   b: 11.36, T: 163,   Td: 99,    g: 9,    roll: 260, cl: 1.7,  aoa: 28 },
  typhoon:   { m: 15500, S: 51.2, b: 10.95, T: 180,   Td: 120,   g: 9,    roll: 280, cl: 1.6,  aoa: 30 },
  f14:       { m: 25000, S: 52.5, b: 19.55, T: 249,   Td: 150,   g: 6.5,  roll: 160, cl: 1.6,  aoa: 30 },
  j20:       { m: 28000, S: 73,   b: 13,    T: 284,   Td: 178,   g: 9,    roll: 200, cl: 1.7,  aoa: 35 },
  m2k:       { m: 11000, S: 41,   b: 9.13,  T: 95.1,  Td: 64.3,  g: 9,    roll: 300, cl: 1.45, aoa: 29 },
  f18:       { m: 17000, S: 37.16, b: 12.31, T: 158,  Td: 98,    g: 7.5,  roll: 220, cl: 1.75, aoa: 35 },
  gripen:    { m: 9000,  S: 30,   b: 8.4,   T: 80.5,  Td: 54,    g: 9,    roll: 280, cl: 1.6,  aoa: 28 },
  su30:      { m: 26000, S: 62,   b: 14.7,  T: 246,   Td: 150,   g: 9,    roll: 250, cl: 1.85, aoa: 40 },
  j10:       { m: 13000, S: 39,   b: 9.75,  T: 132,   Td: 80,    g: 9,    roll: 270, cl: 1.6,  aoa: 30 },
  su35:      { m: 25300, S: 62,   b: 15.3,  T: 284,   Td: 172,   g: 9,    roll: 270, cl: 1.85, aoa: 40 },
  kaan:      { m: 20000, S: 55,   b: 14,    T: 258,   Td: 152,   g: 9,    roll: 220, cl: 1.6,  aoa: 30 },
  su75:      { m: 15000, S: 42,   b: 11.8,  T: 142,   Td: 88,    g: 8,    roll: 240, cl: 1.6,  aoa: 30 },
  amca:      { m: 18000, S: 55,   b: 11.13, T: 196,   Td: 120,   g: 9,    roll: 230, cl: 1.6,  aoa: 30 },
  pfx:       { m: 18000, S: 52,   b: 12,    T: 196,   Td: 120,   g: 9,    roll: 230, cl: 1.6,  aoa: 30 },
  su57:      { m: 25000, S: 78.8, b: 14.1,  T: 294,   Td: 176,   g: 9,    roll: 270, cl: 1.9,  aoa: 45 },
};

export const airframeOf = ac => AIRFRAMES[ac?.id] ?? AIRFRAMES[ac?.variantOf] ?? null;
