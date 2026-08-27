/**
 * Given a route's legs (with walking minutes) and a start time, estimates
 * what time the visitor will actually arrive at each stop, and flags
 * stops that will be closed — or closing within 30 min — by then.
 *
 * We assume BROWSE_MINUTES_PER_STOP time spent at each pandal in addition
 * to walking time between them; without this, arrival estimates for later
 * stops would be unrealistically early.
 */
const BROWSE_MINUTES_PER_STOP = 20;
const CLOSING_SOON_WINDOW_MINUTES = 30;

function parseTimeToMinutes(hhmm) {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * @param {Array} orderedPandals - route stops in visiting order, each with openTime/closeTime
 * @param {Array} legs - from routeService.computeLegs, walkingMinutes between consecutive stops
 * @param {Date} startTime - when the visitor begins the route (defaults to now)
 */
function annotateArrivalTimes(orderedPandals, legs, startTime = new Date()) {
  let elapsedMinutes = 0;
  const nowMinutesOfDay = startTime.getHours() * 60 + startTime.getMinutes();

  return orderedPandals.map((pandal, i) => {
    if (i > 0) {
      elapsedMinutes += legs[i - 1].walkingMinutes + BROWSE_MINUTES_PER_STOP;
    }

    const arrivalMinutesOfDay = (nowMinutesOfDay + elapsedMinutes) % 1440;
    const closeMinutes = parseTimeToMinutes(pandal.closeTime);
    const openMinutes = parseTimeToMinutes(pandal.openTime);

    let status = 'ok';
    if (closeMinutes != null) {
      const minutesUntilClose = closeMinutes - arrivalMinutesOfDay;
      if (minutesUntilClose < 0) status = 'closed';
      else if (minutesUntilClose <= CLOSING_SOON_WINDOW_MINUTES) status = 'closing_soon';
    }
    if (openMinutes != null && arrivalMinutesOfDay < openMinutes) status = 'not_open_yet';

    const arrivalHour = Math.floor(arrivalMinutesOfDay / 60);
    const arrivalMin = arrivalMinutesOfDay % 60;
    const estimatedArrival = `${String(arrivalHour).padStart(2, '0')}:${String(arrivalMin).padStart(2, '0')}`;

    return { pandalId: pandal.id, estimatedArrival, status };
  });
}

module.exports = { annotateArrivalTimes, BROWSE_MINUTES_PER_STOP };
