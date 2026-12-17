/**
 * Downloads the Nutrition5k test split: ground truth for every dish and the overhead photo of
 * each test dish. Usage: npm run eval:download [-- --limit 100]
 */
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { BUCKET, imageUrl, parseDishCsv, type Dish } from './nutrition5k';

const DATA = path.resolve('eval/data');
const IMAGES = path.join(DATA, 'images');

const { values } = parseArgs({ options: { limit: { type: 'string' }, concurrency: { type: 'string', default: '8' } } });

async function text(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res.text();
}

async function main() {
  await mkdir(IMAGES, { recursive: true });

  const [cafe1, cafe2, testIds, trainIds] = await Promise.all([
    text(`${BUCKET}/metadata/dish_metadata_cafe1.csv`),
    text(`${BUCKET}/metadata/dish_metadata_cafe2.csv`),
    text(`${BUCKET}/dish_ids/splits/rgb_test_ids.txt`),
    text(`${BUCKET}/dish_ids/splits/rgb_train_ids.txt`),
  ]);

  const a = parseDishCsv(cafe1);
  const b = parseDishCsv(cafe2);
  const byId = new Map<string, Dish>([...a.dishes, ...b.dishes].map((d) => [d.id, d]));
  console.log(`metadata: ${byId.size} dishes, ${a.skipped + b.skipped} rows skipped`);

  const ids = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const test = ids(testIds).map((id) => byId.get(id)).filter((d): d is Dish => Boolean(d));
  const train = ids(trainIds).map((id) => byId.get(id)).filter((d): d is Dish => Boolean(d));
  console.log(`split: ${test.length} test, ${train.length} train`);

  const limit = values.limit ? Number(values.limit) : test.length;
  const wanted = test.slice(0, limit);

  let done = 0;
  let missing = 0;
  const queue = [...wanted];
  async function worker() {
    for (let d = queue.shift(); d; d = queue.shift()) {
      const file = path.join(IMAGES, `${d.id}.png`);
      if (!existsSync(file)) {
        const res = await fetch(imageUrl(d.id));
        if (!res.ok) {
          missing += 1;
          continue;
        }
        await writeFile(file, Buffer.from(await res.arrayBuffer()));
      }
      done += 1;
      if (done % 50 === 0) console.log(`images: ${done}/${wanted.length}`);
    }
  }
  await Promise.all(Array.from({ length: Number(values.concurrency) }, worker));

  const withImages = wanted.filter((d) => existsSync(path.join(IMAGES, `${d.id}.png`)));
  await writeFile(path.join(DATA, 'test.json'), JSON.stringify(withImages, null, 1));
  await writeFile(path.join(DATA, 'train.json'), JSON.stringify(train));
  console.log(`saved ${withImages.length} test dishes with photos (${missing} photos missing) and ${train.length} train dishes`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
