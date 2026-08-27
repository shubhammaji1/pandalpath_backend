/**
 * Nearest-neighbor route optimizer.
 *
 * Why not real TSP? For 5-15 pandals (the realistic range for one evening
 * of hopping), nearest-neighbor gets within ~10-15% of optimal and runs
 * instantly. True TSP solving is overkill for this problem size and adds
 * complexity nobody will notice the benefit of.
 *
 * Crowd-awareness: when two candidate next-stops are roughly equidistant
 * (within EQUIDISTANT_THRESHOLD_KM), we prefer the less crowded one. This
 * is a small tiebreaker, not a full crowd-weighted routing algorithm —
 * that's a good v2 improvement once you have real usage data.
 */

const EQUIDISTANT_THRESHOLD_KM = 0.5;
const CROWD_PENALTY = { LOW: 0, MODERATE: 0.3, HIGH: 0.8, VERY_HIGH: 1.5 };

function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * @param {Array} pandals - [{ id, latitude, longitude }]
 * @param {Object} crowdLevels - { [pandalId]: { level } } from crowdService
 * @param {Object} start - { latitude, longitude } starting point (e.g. user's location)
 * @returns {Array} pandals reordered into an optimized visiting sequence
 */
function optimizeRoute(pandals, crowdLevels = {}, start = null) {
  if (pandals.length <= 1) return pandals;

  const remaining = [...pandals];
  const ordered = [];

  let current = start || remaining[0];
  if (!start) {
    ordered.push(remaining.shift());
    current = ordered[0];
  }

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const dist = haversineKm(current, remaining[i]);
      const crowdLevel = crowdLevels[remaining[i].id]?.level;
      const penalty = CROWD_PENALTY[crowdLevel] || 0;
      // Only let crowd penalty matter when candidates are genuinely close together —
      // we never route someone 3km out of their way just to dodge a busy pandal.
      const score = dist + (dist < EQUIDISTANT_THRESHOLD_KM * 3 ? penalty : 0);

      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    const next = remaining.splice(bestIdx, 1)[0];
    ordered.push(next);
    current = next;
  }

  return ordered;
}

function estimateTotalDistanceKm(orderedPandals) {
  let total = 0;
  for (let i = 0; i < orderedPandals.length - 1; i++) {
    total += haversineKm(orderedPandals[i], orderedPandals[i + 1]);
  }
  return Math.round(total * 10) / 10;
}

// Average walking speed for casual pandal-hopping through crowds — slower
// than open-road walking (5 km/h) because dense Puja crowds slow everyone down.
const WALKING_SPEED_KMH = 3.5;

/**
 * Returns per-leg distance + walking time between consecutive stops.
 * Used to show "Bagbazar -> Ahiritola: 1.1 km, ~19 min" in the UI.
 */
function computeLegs(orderedPandals) {
  const legs = [];
  for (let i = 0; i < orderedPandals.length - 1; i++) {
    const distKm = haversineKm(orderedPandals[i], orderedPandals[i + 1]);
    const minutes = Math.round((distKm / WALKING_SPEED_KMH) * 60);
    legs.push({
      fromId: orderedPandals[i].id,
      toId: orderedPandals[i + 1].id,
      distanceKm: Math.round(distKm * 10) / 10,
      walkingMinutes: minutes,
    });
  }
  return legs;
}

module.exports = { optimizeRoute, estimateTotalDistanceKm, computeLegs, haversineKm };
