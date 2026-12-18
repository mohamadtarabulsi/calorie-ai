import { describe, expect, it } from 'vitest';

import { addDays, dayKey, dayLabel, dayOfMonth, lastDays, longDate, slotForTime, weekOf } from '../src/core/dates';

describe('dates', () => {
  it('formats local days', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('lists the last n days oldest first', () => {
    expect(lastDays('2026-12-17', 3)).toEqual(['2026-12-15', '2026-12-16', '2026-12-17']);
  });

  it('labels today and yesterday', () => {
    expect(dayLabel('2026-12-17', '2026-12-17')).toBe('Today');
    expect(dayLabel('2026-12-16', '2026-12-17')).toBe('Yesterday');
    expect(dayLabel('2026-12-14', '2026-12-17')).toBe('Mon, Dec 14');
  });

  it('picks a meal slot from the hour', () => {
    expect(slotForTime(new Date(2026, 0, 1, 7))).toBe('breakfast');
    expect(slotForTime(new Date(2026, 0, 1, 12))).toBe('lunch');
    expect(slotForTime(new Date(2026, 0, 1, 19))).toBe('dinner');
    expect(slotForTime(new Date(2026, 0, 1, 23))).toBe('snack');
  });
});

describe('week helpers', () => {
  it('starts the week on Monday', () => {
    expect(weekOf('2026-12-18')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(weekOf('2026-12-20')[0]).toBe('2026-12-14');
    expect(weekOf('2026-12-21')[0]).toBe('2026-12-21');
  });
  it('formats a long date and the day of the month', () => {
    expect(longDate('2026-12-18')).toBe('Friday, Dec 18');
    expect(dayOfMonth('2026-12-05')).toBe('5');
  });
});
