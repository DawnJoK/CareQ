/**
 * Wait-time estimator.
 *  - ahead: patients queued before this one
 *  - avgMin: doctor's rolling average consultation length (EMA maintained by the stream processor)
 *  - currentElapsedMin: minutes the in-progress consultation has already run (null if nobody inside)
 */
export function estimateWaitMinutes({ ahead, avgMin, currentElapsedMin = null }) {
  const avg = Math.max(1, avgMin);
  const remainingCurrent = currentElapsedMin == null ? 0 : Math.max(1, Math.round(avg - currentElapsedMin));
  // whole minutes: the API schema (Int!) and patient-facing text both expect an integer, and the EMA average is fractional
  return Math.round(remainingCurrent + ahead * avg);
}

/** Tells a patient when to leave home: wait minus travel minus a 5 min buffer. */
export function leaveInMinutes(waitMin, travelMin = 20) {
  return Math.max(0, waitMin - travelMin - 5);
}

/** Exponential moving average so one long consult doesn't wreck the estimate. */
export function nextAverage(prevAvg, observedMin, alpha = 0.3) {
  return Math.round((alpha * observedMin + (1 - alpha) * prevAvg) * 10) / 10;
}

/**
 * Adds the doctor's time away to a wait estimate.
 *  - a break happening now delays everyone by the time left in it
 *  - a break starting later delays only patients whose projected turn falls after it begins
 * blocks: [{ startsAt, endsAt }] (ISO strings or ms). Finished blocks are ignored.
 */
export function adjustForBlocks(baseMinutes, blocks = [], now = Date.now()) {
  const list = blocks
    .map((b) => ({ s: +new Date(b.startsAt), e: +new Date(b.endsAt) }))
    .filter((b) => b.e > now)
    .sort((a, b) => a.s - b.s);
  let eta = baseMinutes;
  for (const b of list) {
    if (b.s <= now) eta += Math.ceil((b.e - now) / 60000);
    else if (now + eta * 60000 >= b.s) eta += Math.ceil((b.e - b.s) / 60000);
  }
  return eta;
}
