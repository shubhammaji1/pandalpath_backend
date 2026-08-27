const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// This script only seeds sample crowd reports for demo purposes.
// Pandal data itself comes from `npm run import:csv` (data/pandals.csv) —
// run that first, or this will have nothing to attach reports to.
async function main() {
  const pandals = await prisma.pandal.findMany();

  if (pandals.length === 0) {
    console.log('No pandals found. Run `npm run import:csv` first.');
    return;
  }

  const levels = ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'];
  let count = 0;

  for (const pandal of pandals) {
    // 1-3 reports per pandal at varying "ages" so the crowd badges
    // look realistic (mix of confidence levels) in a fresh demo
    const numReports = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < numReports; i++) {
      const minutesAgo = Math.floor(Math.random() * 80); // within decay window
      await prisma.crowdReport.create({
        data: {
          pandalId: pandal.id,
          level: levels[Math.floor(Math.random() * levels.length)],
          reportedAt: new Date(Date.now() - minutesAgo * 60 * 1000),
        },
      });
      count++;
    }
  }

  console.log(`Seeded ${count} sample crowd reports across ${pandals.length} pandals.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
