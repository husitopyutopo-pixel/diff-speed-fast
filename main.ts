// Driver: reads the cases, answers each one on its own with run(), writes the answers.
// The V8 flag is set before solve.js is loaded, so the solver runs with it in force.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

setFlagsFromString('--no-incremental-marking');

const { run } = await import(new URL('./solve.js', import.meta.url).href);

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const raw = readFileSync(join(inputDir, 'cases.json'), 'utf8');
const cases = JSON.parse(raw);
const answers = [];
for (const entry of cases) {
  answers.push(run(entry.input));
}
writeFileSync(join(outputDir, 'answers.json'), JSON.stringify(answers));
