import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import JSZip from 'jszip';
import { digest, packageName, requireManifestPath, safePath, validateInventory } from './lib.mjs';
import { requireLocalServiceConfirmation } from './local-services.mjs';
import { readProvenance } from './provenance.mjs';

const inventory = JSON.parse(await readFile('marketplace.json'));
const provenance = await readProvenance('dist');
const index = JSON.parse(await readFile('dist/marketplace.json'));
validateInventory(index, { allowLocal: false });

for (const plugin of index.plugins) {
  const filename = basename(new URL(plugin.artifact.url).pathname);
  const bytes = await readFile('dist/' + filename);
  if (digest(bytes) !== plugin.artifact.sha256 || bytes.length !== plugin.artifact.size || bytes.length > 100 * 1024 * 1024) {
    throw Error('Artifact mismatch');
  }

  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.values(zip.files);
  if (entries.length > 5000) throw Error('Entry limit');

  let total = 0;
  const names = new Set();
  for (const file of entries) {
    safePath(file.name);
    if ((file.unixPermissions & 0o170000) === 0o120000) throw Error('Link');
    if (file.dir) continue;
    total += (await file.async('nodebuffer')).length;
    names.add(file.name);
  }
  if (total > 250 * 1024 * 1024) throw Error('Extracted limit');

  const manifest = JSON.parse(await zip.file(requireManifestPath(names, plugin.name)).async('string'));
  if (manifest.id !== plugin.id || manifest.version !== plugin.version || packageName(manifest) !== plugin.name
    || !names.has(plugin.name + '/LICENSE')) {
    throw Error('Manifest/license mismatch');
  }
  let desktop = manifest.schemaVersion === 3 ? manifest : undefined;
  if (manifest.components?.desktop) {
    if (desktop) throw Error('Use views in a v3 plugin manifest');
    const declaration = zip.file(plugin.name + '/' + safePath(manifest.components.desktop));
    if (!declaration) throw Error('Missing desktop declaration');
    desktop = JSON.parse(await declaration.async('string'));
  }
  if (desktop) {
    const spec = inventory.plugins.find(entry => entry.id === plugin.id);
    requireLocalServiceConfirmation(manifest, desktop, spec?.confirmLocalServices);
  }
}

console.log('Verified ' + index.plugins.length + ' archives' + (provenance.preview ? ' (PREVIEW; publication blocked)' : ''));
