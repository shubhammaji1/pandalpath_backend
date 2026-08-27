const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');
const { getCurrentCrowdLevelsBatch } = require('../services/crowdService');
const { optimizeRoute, estimateTotalDistanceKm, computeLegs } = require('../services/routeService');
const { annotateArrivalTimes } = require('../services/timeAwarenessService');

function buildRouteResponse(route) {
  const orderedPandals = route.stops
    .sort((a, b) => a.order - b.order)
    .map((s) => s.pandal);

  const legs = computeLegs(orderedPandals);
  const distanceKm = estimateTotalDistanceKm(orderedPandals);
  const arrivals = annotateArrivalTimes(orderedPandals, legs, route.createdAt);

  return { ...route, estimatedDistanceKm: distanceKm, legs, arrivals };
}

// POST /api/routes  { sessionId, pandalIds: [...], start?: {latitude, longitude} }
// Creates an optimized route from a user's selected pandals — this is the
// core "Pandal Hopping Route Planner" endpoint.
router.post('/', async (req, res) => {
  const { sessionId, pandalIds, start, name } = req.body;

  if (!sessionId || !Array.isArray(pandalIds) || pandalIds.length === 0) {
    return res.status(400).json({ error: 'sessionId and pandalIds[] are required' });
  }

  const pandals = await prisma.pandal.findMany({
    where: { id: { in: pandalIds } },
  });

  if (pandals.length !== pandalIds.length) {
    return res.status(400).json({ error: 'One or more pandalIds not found' });
  }

  const crowdLevels = await getCurrentCrowdLevelsBatch(pandalIds);
  const ordered = optimizeRoute(pandals, crowdLevels, start || null);

  const route = await prisma.route.create({
    data: {
      sessionId,
      name: name || null,
      stops: {
        create: ordered.map((p, i) => ({ pandalId: p.id, order: i })),
      },
    },
    include: { stops: { include: { pandal: true }, orderBy: { order: 'asc' } } },
  });

  res.status(201).json(buildRouteResponse(route));
});

// GET /api/routes/:id — also used as the shareable-link endpoint;
// deliberately has no sessionId check so anyone with the link can view it.
router.get('/:id', async (req, res) => {
  const route = await prisma.route.findUnique({
    where: { id: req.params.id },
    include: { stops: { include: { pandal: true }, orderBy: { order: 'asc' } } },
  });
  if (!route) return res.status(404).json({ error: 'Route not found' });
  res.json(buildRouteResponse(route));
});

// PUT /api/routes/:id/reorder  { pandalIds: [in new order] }
// Powers drag-to-reorder in the UI — recomputes legs/arrival times to match.
router.put('/:id/reorder', async (req, res) => {
  const { pandalIds } = req.body;
  if (!Array.isArray(pandalIds) || pandalIds.length === 0) {
    return res.status(400).json({ error: 'pandalIds[] is required' });
  }

  const existingStops = await prisma.routeStop.findMany({ where: { routeId: req.params.id } });
  if (existingStops.length !== pandalIds.length) {
    return res.status(400).json({ error: 'pandalIds must match the existing route stops' });
  }

  await Promise.all(
    pandalIds.map((pandalId, i) =>
      prisma.routeStop.updateMany({
        where: { routeId: req.params.id, pandalId },
        data: { order: i },
      })
    )
  );

  const route = await prisma.route.findUnique({
    where: { id: req.params.id },
    include: { stops: { include: { pandal: true }, orderBy: { order: 'asc' } } },
  });

  res.json(buildRouteResponse(route));
});

// GET /api/routes/session/:sessionId — a user's saved routes
router.get('/session/:sessionId', async (req, res) => {
  const routes = await prisma.route.findMany({
    where: { sessionId: req.params.sessionId },
    include: { stops: { include: { pandal: true }, orderBy: { order: 'asc' } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(routes);
});

module.exports = router;
