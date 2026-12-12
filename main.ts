// Sundial Labyrinth — make.fun program/v1 hand-in entrypoint (Node 22, standard library only).
// Copies static game/ and screenshots/ into /output (or MAKEFUN_OUTPUT_DIR) and emits the
// canonical dossier.json built by the unchanged vendored makefun-game.ts helper.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const DOSSIER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function packageEntry(): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  cpSync(join(ROOT_DIR, 'game'), join(OUTPUT_DIR, 'game'), { recursive: true });

  const shotsDest = join(OUTPUT_DIR, 'screenshots');
  mkdirSync(shotsDest, { recursive: true });
  const shotsSrc = join(ROOT_DIR, 'screenshots');
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, shotsDest, { recursive: true });
  }

  try {
    const dossierBytes = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
    writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossierBytes);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`Sundial Labyrinth dossier rejected (${err.limit ?? 'rule'}): ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

packageEntry();
