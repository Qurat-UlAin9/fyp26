// src/utils/calendar.js
//
// Pure date helpers for the date picker. Dates are 'YYYY-MM-DD' strings in the user's local calendar.

const pad = (n) => String(n).padStart(2, '0');

export const toLocalISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return toLocalISODate(new Date(y, m - 1, d + n));
};