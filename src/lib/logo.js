/**
 * The FIXify mark: six petals, one for each letter. A petal is as long as its letter's byte value (F 70 … y 121),
 * set from the shortest to the longest. app/icon.svg, favicon.ico and apple-icon.png hold the same shape.
 */
export const LOGO_VIEWBOX = '2.54 10.74 53.18 53.18';
/** Each petal and its shade, 1 the strongest. */
export const LOGO_PETALS = [
  { d: 'M30.05 29.62L26.37 24.23A4.35 4.35 0 1 0 22.45 31.01L28.97 31.50A1.2 1.2 0 0 0 30.05 29.62z', shade: 3 },
  { d: 'M33.08 29.12L36.18 22.65A4.64 4.64 0 1 0 27.82 22.65L30.92 29.12A1.2 1.2 0 0 0 33.08 29.12z', shade: 3 },
  { d: 'M35.05 31.50L45.43 30.61A6.09 6.09 0 1 0 39.92 21.06L33.96 29.61A1.2 1.2 0 0 0 35.05 31.50z', shade: 2 },
  { d: 'M33.96 34.39L41.69 45.39A7.44 7.44 0 1 0 48.44 33.70L35.05 32.50A1.2 1.2 0 0 0 33.96 34.39z', shade: 2 },
  { d: 'M30.91 34.90L24.98 47.68A7.73 7.73 0 1 0 39.02 47.68L33.09 34.90A1.2 1.2 0 0 0 30.91 34.90z', shade: 1 },
  { d: 'M28.95 32.51L11.47 34.12A9.28 9.28 0 1 0 19.90 48.72L30.04 34.39A1.2 1.2 0 0 0 28.95 32.51z', shade: 1 },
];
