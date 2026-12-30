import {readFile,readdir,lstat} from 'node:fs/promises';
import {join,posix} from 'node:path';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import {warnLocalServices} from './local-services.mjs';
export const digest=b=>createHash('sha256').update(b).digest('hex');
export const version=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export function safePath(p){if(typeof p!=='string'||!p||p.includes('\\')||p.startsWith('/')||/^[a-z]:/i.test(p)||p.split('/').includes('..'))throw Error(`Unsafe path: ${p}`);return p.replace(/^\.\//,'');}
// Published clients parse source references before checking requires.host. Keep
// source paths stricter than component entrypoints, which may start with ./.
export function validateSourcePath(path){
 if(typeof path!=='string'||!path.trim()||path.length>1024||path.startsWith('/')||path.includes('\\')||path.split('/').some(part=>!part||part==='.'||part==='..'||part.includes(':')))throw Error(`Invalid source path: ${path}; use a real canonical subdirectory`);
 return path;
}
export function validateLocalPath(path){
 if(typeof path!=='string'||!/^plugins\/[a-z0-9][a-z0-9-]*$/.test(path))throw Error('Invalid localPath: use plugins/<name>');
 return path;
}
export function validateInventory(inventory,{allowLocal=true}={}){
 const ids=new Set();
 for(const p of inventory.plugins){
  if(ids.has(p.id))throw Error(`Duplicate ID ${p.id}`);ids.add(p.id);
 }
 for(const p of inventory.plugins){
  const host=p.requires?.host;
  if(host!==undefined&&(typeof host!=='string'||host.trim()!==host||!host.startsWith('>=')||!version.test(host.slice(2))))throw Error('Invalid requires.host: use >=x.y.z');
  const local=Object.hasOwn(p,'localPath'),external=Object.hasOwn(p,'source');
  if(local===external)throw Error('Declare exactly one of localPath or source');
  if(local){
   if(!allowLocal)throw Error('Public source must not contain localPath');
   validateLocalPath(p.localPath);
  }else{
   if(!p.source||typeof p.source!=='object')throw Error('Invalid source');
   if(!/^[a-f0-9]{40}$/.test(p.source.commit))throw Error('Fixed commit required');
   validateSourcePath(p.source.path);
   const repository=p.source.repository;
   // Match the original string so URL normalization cannot hide ports, traversal or credentials.
   const match=typeof repository==='string'&&/^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/.exec(repository);
   if(!match||match[0]!==repository||!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(match[1])||['.','..'].includes(match[2])||/\.git$/i.test(match[2]))throw Error('Unsupported repository: use https://github.com/OWNER/REPO');
  }
 }
}

function catalogPresentation(manifest) {
  const result = {};
  for (const key of ['displayName','description','introduction','prompts','author','license','keywords','homepage'])
    if (manifest[key] !== undefined) result[key] = manifest[key];
  if (!manifest.icon) return result;
  const icon = manifest.icon;
  if (icon.startsWith('data:')) {
    if (icon.length > 1_048_576 || !/^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(icon)
      || !icon.slice(icon.indexOf(',') + 1)) throw Error('Invalid catalog icon');
    result.icon = icon;
  } else if (icon.startsWith('https:')) {
    const url = new URL(icon);
    if (url.username || url.password || url.hash || url.port && url.port !== '443') throw Error('Invalid icon URL');
    result.icon = url.href;
  } else throw Error('Invalid catalog icon: use a base64 image data URI or HTTPS URL supported by the host');
  return result;
}
const manifestPath = '.bobannomi-plugin/plugin.json';
const legacyManifestPath = '.vykor-plugin/plugin.json';

export function requireManifestPath(files, wrapper) {
  const expected = wrapper ? wrapper + '/' + manifestPath : manifestPath;
  const maxDepth = wrapper ? 3 : 2;
  // The host finds manifests at the root or inside a single wrapper.
  const candidates = [...files].filter(file => {
    const segments = file.split('/');
    const path = segments.slice(-2).join('/');
    return segments.length <= maxDepth && (path === manifestPath || path === legacyManifestPath);
  });
  if (candidates.length !== 1 || candidates[0] !== expected) {
    throw Error('Expected exactly one manifest at ' + expected);
  }
  return expected;
}

// V3 manifest.name is user-facing, while archive paths and market URLs stay stable.
export function packageName(manifest) {
  const name = manifest.schemaVersion === 3 ? manifest.id.split('.').at(-1) : manifest.name;
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(name)) {
    throw Error('Invalid plugin package name');
  }
  return name;
}

export async function pack(root) {
  const files = new Map();
  let total = 0;

  async function walk(rel = '') {
    for (const name of (await readdir(join(root, rel))).sort()) {
      if (['node_modules', '.git', '.plugin-data', 'plugin-data', '.runtime', 'data'].includes(name)) continue;
      const path = posix.join(rel, name);
      safePath(path);
      const stat = await lstat(join(root, path));
      if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory())) throw Error(`Unsupported link/file ${path}`);
      if (stat.isDirectory()) {
        await walk(path);
      } else {
        const bytes = await readFile(join(root, path));
        total += bytes.length;
        if (total > 250 * 1024 * 1024 || files.size >= 5000) throw Error('Payload limit exceeded');
        files.set(path, bytes);
      }
    }
  }
  await walk();

  const manifest = JSON.parse(files.get(requireManifestPath(files.keys())));
  const validId = typeof manifest.id === 'string'
    && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(manifest.id);
  if (![1, 3].includes(manifest.schemaVersion) || !validId
    || typeof manifest.name !== 'string' || !manifest.name.trim() || !version.test(manifest.version)) {
    throw Error('Invalid manifest/version');
  }
  const name = packageName(manifest);
  const v3 = manifest.schemaVersion === 3;
  if (v3 && (manifest.displayName !== undefined || manifest.components?.desktop !== undefined)) {
    throw Error('Use name and views in a v3 plugin manifest');
  }
  manifest.license ??= files.has('package.json') ? JSON.parse(files.get('package.json')).license : undefined;
  if (!manifest.license || !files.get('LICENSE')?.length) throw Error('Missing license');

  function check(path) {
    path = safePath(path);
    if (!files.has(path)) throw Error(`Missing entrypoint/asset ${path}`);
  }

  function checkComponent(path, kind) {
    path = safePath(path);
    if (files.has(path)) return;
    // The host recursively loads Markdown agents and SKILL.md directories.
    // Executable/configuration components must still be actual files.
    if (['agents', 'skills'].includes(kind)) {
      const prefix = path.endsWith('/') ? path : `${path}/`;
      const entries = [...files.keys()].filter(file => file.startsWith(prefix));
      if (entries.some(file => kind === 'agents' ? /\.md$/i.test(file) : /(?:^|\/)SKILL\.md$/.test(file))) return;
    }
    throw Error(`Missing or invalid ${kind} entrypoint ${path}`);
  }

  const components = manifest.components ?? {};
  if (!components || typeof components !== 'object' || Array.isArray(components)) throw Error('Invalid components');
  for (const [kind, entries] of Object.entries(components)) {
    if (kind === 'desktop') {
      check(entries);
      const declaration = JSON.parse(files.get(safePath(entries)));
      if (declaration.schemaVersion !== 1 || !declaration.slots || Array.isArray(declaration.slots)
        || typeof declaration.slots !== 'object') throw Error('Invalid desktop slots');
      warnLocalServices(declaration, manifest.id);
      for (const slots of Object.values(declaration.slots)) {
        if (!Array.isArray(slots)) throw Error('Invalid desktop slot');
        for (const slot of slots) for (const field of ['html', 'image', 'cover']) {
          if (slot[field] !== undefined) check(slot[field]);
        }
      }
      continue;
    }
    if (!['skills', 'agents', 'tools', 'mcpServers', 'apps', 'workflows'].includes(kind) || !Array.isArray(entries)) {
      throw Error('Invalid components');
    }
    for (const entry of entries) {
      const path = typeof entry === 'string' ? entry : entry.entry;
      checkComponent(path, kind);
      if (!['apps', 'mcpServers'].includes(kind)) continue;
      const config = JSON.parse(files.get(safePath(path)));
      if (kind === 'mcpServers') {
        for (const server of Object.values(config.servers ?? {})) {
          if (server.command === 'node' && server.args?.[0] && !server.args[0].startsWith('-')) check(server.args[0]);
        }
      }
      function visit(value, key = '') {
        if (typeof value === 'string' && ['entry', 'entryPoint', 'html', 'script', 'path'].includes(key) && value.startsWith('./')) {
          const local = posix.join(posix.dirname(safePath(path)), value);
          if (!files.has(local)) check(value);
        } else if (Array.isArray(value)) {
          value.forEach(item => visit(item, key));
        } else if (value && typeof value === 'object') {
          for (const [childKey, child] of Object.entries(value)) visit(child, childKey);
        }
      }
      visit(config);
    }
  }

  if (manifest.service?.entry !== undefined) check(manifest.service.entry);
  if (manifest.icon && !manifest.icon.startsWith('data:') && !manifest.icon.startsWith('https:')) check(manifest.icon);
  if (v3 && manifest.views !== undefined) {
    const views = manifest.views;
    if (!views || typeof views !== 'object' || Array.isArray(views) || !Object.keys(views).length) throw Error('Invalid plugin views');
    for (const [id, view] of Object.entries(views)) {
      if (!view || typeof view !== 'object' || !view.slot || view.html !== undefined || view.capabilities !== undefined) {
        throw Error(`Invalid v3 view: ${id}`);
      }
      if (view.entry !== undefined) {
        if (/^https?:\/\//i.test(view.entry)) {
          const url = URL.parse(view.entry);
          if (!url || url.username || url.password || url.hostname.includes('*') ||
              /[\s\\]/.test(view.entry) || view.entry.length > 2048 ||
              (url.protocol === 'http:' && !['localhost','127.0.0.1','[::1]'].includes(url.hostname))) {
            throw Error(`Invalid v3 page URL: ${id}`);
          }
        } else check(view.entry);
      }
      for (const field of ['image', 'cover', 'component']) if (view[field] !== undefined) check(view[field]);
      if (view.mcpApp?.server) {
        const declared = (components.mcpServers ?? []).some(file => {
          const config = JSON.parse(files.get(safePath(file)));
          return Object.hasOwn(config.servers ?? {}, view.mcpApp.server);
        });
        if (!declared || !view.mcpApp.resourceUri?.startsWith('ui://')) throw Error(`Invalid MCP App binding: ${id}`);
      }
    }
    warnLocalServices(manifest, manifest.id);
  }

  const presentation = catalogPresentation(manifest);
  if (v3) presentation.displayName = manifest.name;
  const componentTypes = Object.entries(components)
    .filter(([, entries]) => Array.isArray(entries) ? entries.length : Boolean(entries))
    .map(([kind]) => kind === 'mcpServers' ? 'mcp' : kind);
  if (v3 && manifest.views && !componentTypes.includes('desktop')) componentTypes.push('desktop');

  const zip = new JSZip();
  for (const [path, bytes] of files) {
    zip.file(`${name}/${path}`, bytes, { date: new Date('2000-01-01T00:00:00Z'), unixPermissions: 0o100644, createFolders: false });
  }
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 }, platform: 'UNIX' });
  if (bytes.length > 100 * 1024 * 1024) throw Error('Archive limit exceeded');
  return { manifest, name, presentation, bytes, sha256: digest(bytes), size: bytes.length, componentTypes };
}


