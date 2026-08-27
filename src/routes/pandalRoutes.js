const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');
const { getCurrentCrowdLevelsBatch } = require('../services/crowdService');

// GET /api/pandals?zone=North+Kolkata&budgetTier=THEME&search=durga
// Directory listing with filters — this powers the "Puja Committee Finder" screen.
router.get('/', async (req, res) => {
  const { zone, budgetTier, search } = req.query;

  const where = {
    ...(zone && { zone }),
    ...(budgetTier && { budgetTier }),
    ...(search && {
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { theme: { contains: search, mode: 'insensitive' } },
        { artisan: { contains: search, mode: 'insensitive' } },
      ],
    }),
  };

  const pandals = await prisma.pandal.findMany({
    where,
    include: { photos: { take: 1 } },
    orderBy: { name: 'asc' },
  });

  const crowdLevels = await getCurrentCrowdLevelsBatch(pandals.map((p) => p.id));

  res.json(
    pandals.map((p) => ({
      ...p,
      crowd: crowdLevels[p.id],
    }))
  );
});

// GET /api/pandals/:id — full detail view
router.get('/:id', async (req, res) => {
  const pandal = await prisma.pandal.findUnique({
    where: { id: req.params.id },
    include: { photos: true },
  });
  if (!pandal) return res.status(404).json({ error: 'Pandal not found' });

  const [crowd] = Object.values(
    await getCurrentCrowdLevelsBatch([pandal.id])
  );
  res.json({ ...pandal, crowd });
});

// POST /api/pandals/:id/crowd-report  { level: "HIGH" }
// Anonymous crowd reporting — no auth required, low-friction by design.
router.post('/:id/crowd-report', async (req, res) => {
  const { level } = req.body;
  const validLevels = ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'];
  if (!validLevels.includes(level)) {
    return res.status(400).json({ error: 'Invalid crowd level' });
  }

  const report = await prisma.crowdReport.create({
    data: { pandalId: req.params.id, level },
  });
  res.status(201).json(report);
});

// POST /api/pandals — add a single pandal directly via API.
// No auth on this yet since it's a personal/portfolio project; add an
// admin token check before deploying this publicly.
router.post('/', async (req, res) => {
  const { name, area, zone, theme, artisan, budgetTier, latitude, longitude, openTime, closeTime } = req.body;

  if (!name || !area || !zone || latitude == null || longitude == null) {
    return res.status(400).json({ error: 'name, area, zone, latitude, longitude are required' });
  }

  const pandal = await prisma.pandal.create({
    data: {
      name,
      area,
      zone,
      theme: theme || null,
      artisan: artisan || null,
      budgetTier: budgetTier || 'COMMUNITY',
      latitude: parseFloat(latitude),
      longitude: parseFloat(longitude),
      openTime: openTime || '06:00',
      closeTime: closeTime || '22:00',
    },
  });

  res.status(201).json(pandal);
});

module.exports = router;
