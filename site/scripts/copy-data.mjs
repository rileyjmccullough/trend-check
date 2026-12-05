// Copies the JSON files made by the Python pipeline into the website's
// public/data folder, so the site can load them. Runs before `dev` and `build`.
//   NFL: data/*.json      -> public/data/
//   NBA: data/nba/*.json  -> public/data/nba/
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const data = join(here, "..", "..", "data");
const pub = join(here, "..", "public", "data");

// [source file, destination file]
const files = [
  [join(data, "trend_data.json"), join(pub, "trend_data.json")],
  [join(data, "theories.json"), join(pub, "theories.json")],
  [join(data, "scanner.json"), join(pub, "scanner.json")],
  [join(data, "nba", "nba_trend_data.json"), join(pub, "nba", "trend_data.json")],
  [join(data, "nba", "theories.json"), join(pub, "nba", "theories.json")],
  [join(data, "nba", "scanner.json"), join(pub, "nba", "scanner.json")],
];

let copied = 0;
for (const [src, dst] of files) {
  if (!existsSync(src)) {
    console.error(`Missing ${src}. Run the Python pipeline first (see README).`);
    process.exit(1);
  }
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
  copied++;
}
console.log(`Copied ${copied} data files into public/data`);
