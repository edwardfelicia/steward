/* Local-time overnight shift helpers. Days are defined by shift START, not shift END. */
(function () {
  'use strict';
  function parseClock(value) {
    if (typeof value !== 'string' || !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)) return null;
    return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  }
  function dateKey(day) {
    return day.getFullYear() + '-' +
      String(day.getMonth() + 1).padStart(2, '0') + '-' +
      String(day.getDate()).padStart(2, '0');
  }
  function formatTime(value) {
    const minutes = parseClock(value);
    if (minutes === null) return '';
    const hours = Math.floor(minutes / 60);
    return String(hours % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') +
      (hours < 12 ? ' AM' : ' PM');
  }
  function context(options = {}, at = new Date()) {
    const start = parseClock(options.workStart);
    const end = parseClock(options.workEnd);
    const valid = start !== null && end !== null && start !== end;
    const overnight = valid && start > end;
    const days = Array.isArray(options.workDays) ?
      options.workDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6) :
      [1, 2, 3, 4, 5];
    const minute = at.getHours() * 60 + at.getMinutes();
    const day = at.getDay();
    const priorDay = (day + 6) % 7;
    let inShift = false;
    let carriedFromPreviousDay = false;
    if (valid) {
      if (overnight) {
        if (minute >= start && days.includes(day)) {
          inShift = true;
        } else if (minute < end && days.includes(priorDay)) {
          inShift = true;
          carriedFromPreviousDay = true;
        }
      } else {
        inShift = days.includes(day) && minute >= start && minute < end;
      }
    }
    const planDate = new Date(at.getFullYear(), at.getMonth(), at.getDate(), 12);
    if (carriedFromPreviousDay) planDate.setDate(planDate.getDate() - 1);
    return {
      configured: valid,
      overnight,
      inShift,
      protectedNow: inShift && options.workProtection !== false,
      carriedFromPreviousDay,
      planningDay: dateKey(planDate),
      workStartDay: carriedFromPreviousDay ? priorDay : day,
      startsAt: start,
      endsAt: end
    };
  }
  window.StewardShift = Object.freeze({ context, dateKey, formatTime, parseClock });
})();
