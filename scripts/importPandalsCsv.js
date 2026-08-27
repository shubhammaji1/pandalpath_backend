const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const CSV_PATH = path.join(__dirname, '../data/pandals.csv');

// Minimal CSV parser — good enough for our controlled, comma-separated,
// no-embedded-commas dataset. If you start pulling in freeform descriptions
// with commas, swap this for the `csv-parse` npm package instead.
function parseCsv(text) {
  const [headerLine, ...lines] = text.trim().split('\n');
  const headers = headerLine.split(',');

  return lines.map((line) => {
    const values = line.split(',');
    const row = {};
    headers.forEach((h, i) => {
      row[h.trim()] = (values[i] || '').trim();
    });
    return row;
  });
}

async function main() {
  const csvText = fs.readFileSync(CSV_PATH, 'utf-8');
  const rows = parseCsv(csvText);

  console.log(`Importing ${rows.length} pandals from CSV...`);

  let created = 0;
  let updated = 0;

  for (const row of rows) {
    const data = {
      name: row.name,
      area: row.area,
      zone: row.zone,
      theme: row.theme || null,
      artisan: row.artisan || null,
      budgetTier: row.budgetTier || 'COMMUNITY',
      latitude: parseFloat(row.latitude),
      longitude: parseFloat(row.longitude),
      openTime: row.openTime || '06:00',
      closeTime: row.closeTime || '22:00',
    };

    if (Number.isNaN(data.latitude) || Number.isNaN(data.longitude)) {
      console.warn(`Skipping "${row.name}" — invalid coordinates`);
      continue;
    }

    // Upsert on the (name, area) combination since there's no natural
    // unique key for a pandal otherwise — two different areas can have
    // a club with a similar name, but name+area together is unambiguous.
    const existing = await prisma.pandal.findFirst({
      where: { name: data.name, area: data.area },
    });

    if (existing) {
      await prisma.pandal.update({ where: { id: existing.id }, data });
      updated++;
    } else {
      await prisma.pandal.create({ data });
      created++;
    }
  }

  console.log(`Done. Created: ${created}, Updated: ${updated}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
