// Dates for ตู้คิดถึง: the date printed under the photos, export file stamps, and the season that
// decides which frame pack is shown first. Pure and DOM-free. Uses the phone's local time.

export const THAI_MONTHS_SHORT = Object.freeze([
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
]);

const pad2 = (n) => String(n).padStart(2, '0');

function assertDate(date, fn) {
  if (Object.prototype.toString.call(date) !== '[object Date]' || Number.isNaN(date.getTime())) {
    throw new TypeError(`${fn} needs a valid Date`);
  }
}

/** Buddhist-era year (พ.ศ.) of a Gregorian year. */
export function toBuddhistYear(year) {
  return year + 543;
}

/**
 * The date printed on the sheet.
 * CE: '24.12.2026' (day.month.year, zero-padded). BE: '24 ธ.ค. 2569' (Thai short month, พ.ศ.).
 * @param {Date} date
 * @param {'CE'|'BE'} [era='CE']
 */
export function formatSheetDate(date, era = 'CE') {
  assertDate(date, 'formatSheetDate');
  const day = date.getDate();
  const month = date.getMonth();
  const year = date.getFullYear();
  if (era === 'BE') return `${day} ${THAI_MONTHS_SHORT[month]} ${toBuddhistYear(year)}`;
  return `${pad2(day)}.${pad2(month + 1)}.${year}`;
}

/** 'yyyymmdd-hhmm' for export file names, e.g. kidthueng-20261224-0905.png */
export function fileStamp(date = new Date()) {
  assertDate(date, 'fileStamp');
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

/**
 * Season for ordering frame packs:
 * 'christmas' from 15 Nov to 25 Dec, 'newyear' from 26 Dec to 15 Jan, otherwise 'everyday'.
 * (The plan fixes the end dates; 15 Nov as the start of the Christmas season is the team's choice,
 * the time Thai malls put up their Christmas decorations.)
 */
export function seasonOf(date = new Date()) {
  assertDate(date, 'seasonOf');
  const month = date.getMonth();
  const day = date.getDate();
  if ((month === 11 && day >= 26) || (month === 0 && day <= 15)) return 'newyear';
  if ((month === 10 && day >= 15) || (month === 11 && day <= 25)) return 'christmas';
  return 'everyday';
}
