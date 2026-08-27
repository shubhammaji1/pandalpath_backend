const prisma = require('../prismaClient');

const LEVEL_SCORE = { LOW: 1, MODERATE: 2, HIGH: 3, VERY_HIGH: 4 };
const SCORE_LEVEL = ['LOW', 'LOW', 'MODERATE', 'HIGH', 'VERY_HIGH']; // index by rounded score

// Reports older than this don't count at all — Durga Puja crowds change fast,
// a report from 4 hours ago is noise, not signal.
const MAX_AGE_MINUTES = 90;

/**
 * Returns a weighted "current" crowd level for a pandal using recent reports.
 * Weight decays linearly from 1.0 (just reported) to 0.0 (at MAX_AGE_MINUTES).
 * This avoids a single stale outlier report dominating the read.
 */
async function getCurrentCrowdLevel(pandalId) {
  const cutoff = new Date(Date.now() - MAX_AGE_MINUTES * 60 * 1000);

  const reports = await prisma.crowdReport.findMany({
    where: { pandalId, reportedAt: { gte: cutoff } },
    orderBy: { reportedAt: 'desc' },
    take: 25, // cap — no need to pull hundreds even in a hot pandal
  });

  if (reports.length === 0) {
    return { level: null, confidence: 'no_data', sampleSize: 0 };
  }

  const now = Date.now();
  let weightedSum = 0;
  let weightTotal = 0;

  for (const r of reports) {
    const ageMinutes = (now - new Date(r.reportedAt).getTime()) / 60000;
    const weight = Math.max(0, 1 - ageMinutes / MAX_AGE_MINUTES);
    weightedSum += LEVEL_SCORE[r.level] * weight;
    weightTotal += weight;
  }

  const avgScore = weightedSum / weightTotal;
  const level = SCORE_LEVEL[Math.round(avgScore)];

  return {
    level,
    confidence: reports.length >= 3 ? 'high' : 'low',
    sampleSize: reports.length,
  };
}

/**
 * Batch version — used by the directory list view so we don't run
 * N sequential queries for N pandals on screen.
 */
async function getCurrentCrowdLevelsBatch(pandalIds) {
  const cutoff = new Date(Date.now() - MAX_AGE_MINUTES * 60 * 1000);

  const reports = await prisma.crowdReport.findMany({
    where: { pandalId: { in: pandalIds }, reportedAt: { gte: cutoff } },
    orderBy: { reportedAt: 'desc' },
  });

  const byPandal = {};
  for (const r of reports) {
    (byPandal[r.pandalId] ||= []).push(r);
  }

  const now = Date.now();
  const result = {};
  for (const id of pandalIds) {
    const list = byPandal[id] || [];
    if (list.length === 0) {
      result[id] = { level: null, confidence: 'no_data', sampleSize: 0 };
      continue;
    }
    let weightedSum = 0;
    let weightTotal = 0;
    for (const r of list) {
      const ageMinutes = (now - new Date(r.reportedAt).getTime()) / 60000;
      const weight = Math.max(0, 1 - ageMinutes / MAX_AGE_MINUTES);
      weightedSum += LEVEL_SCORE[r.level] * weight;
      weightTotal += weight;
    }
    const avgScore = weightedSum / weightTotal;
    result[id] = {
      level: SCORE_LEVEL[Math.round(avgScore)],
      confidence: list.length >= 3 ? 'high' : 'low',
      sampleSize: list.length,
    };
  }
  return result;
}

module.exports = { getCurrentCrowdLevel, getCurrentCrowdLevelsBatch };
