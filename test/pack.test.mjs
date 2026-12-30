import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import JSZip from 'jszip';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pack, validateInventory} from '../scripts/lib.mjs';
async function fixture(fn) { const dir=await mkdtemp(join(tmpdir(),'vykor-test-')); try {await mkdir(join(dir,'.bobannomi-plugin')); await writeFile(join(dir,'.bobannomi-plugin/plugin.json'),JSON.stringify({schemaVersion:1,id:'test.plugin',name:'test',version:'1.0.0',license:'MIT',components:{tools:[{entry:'./main.mjs'}]}})); await writeFile(join(dir,'LICENSE'),'MIT license'); await writeFile(join(dir,'main.mjs'),'export {};'); await fn(dir);} finally {await rm(dir,{recursive:true,force:true});} }
test('identical payload has identical zip and digest',()=>fixture(async dir=>{const a=await pack(dir),b=await pack(dir);assert.deepEqual(a.bytes,b.bytes);assert.equal(a.sha256,b.sha256);}));
for (const [label,file,value] of [['manifest','.bobannomi-plugin/plugin.json',null],['license','LICENSE',null],['entrypoint','main.mjs',null],['version','.bobannomi-plugin/plugin.json','{"schemaVersion":1,"id":"test","name":"test","version":"1.0.0-beta","license":"MIT","components":{}}']]) test(`rejects invalid ${label}`,()=>fixture(async dir=>{if(value===null)await rm(join(dir,file));else await writeFile(join(dir,file),value);await assert.rejects(pack(dir));}));
test('rejects source containing both canonical and legacy manifests',()=>fixture(async dir=>{
  await mkdir(join(dir,'.vykor-plugin'));
  const manifest=await readFile(join(dir,'.bobannomi-plugin/plugin.json'));
  await writeFile(join(dir,'.vykor-plugin/plugin.json'),manifest);
  await assert.rejects(pack(dir),/exactly one.*manifest/i);
}));
test('rejects duplicate plugin IDs',()=>assert.throws(()=>validateInventory({plugins:[{id:'same'},{id:'same'}]}),/duplicate/i));

test('accepts one official plugin root without an external source',()=>{
 assert.doesNotThrow(()=>validateInventory({plugins:[{id:'test.plugin',localPath:'plugins/test-plugin'}]}));
});
for(const spec of [{id:'test.plugin'},{id:'test.plugin',source:null},{id:'test.plugin',localPath:'plugins/test-plugin',source:{repository:'https://github.com/owner/repo',commit:'a'.repeat(40),path:'plugin'}}])test(`rejects ambiguous or missing source declaration ${JSON.stringify(spec)}`,()=>{
 assert.throws(()=>validateInventory({plugins:[spec]}),/exactly one|source|localPath/i);
});
for(const localPath of ['plugins','plugins/../outside','../plugins/test','plugins/test/child','./plugins/test','plugins//test','plugins/test/','plugins\\test','examples/test','/plugins/test','C:/plugins/test','plugins/.','plugins/..'])test(`rejects noncanonical official plugin path ${JSON.stringify(localPath)}`,()=>{
 assert.throws(()=>validateInventory({plugins:[{id:'test.plugin',localPath}]}),/localPath|path/i);
});
test('public indexes cannot use authoring-only localPath',()=>{
 assert.throws(()=>validateInventory({plugins:[{id:'test.plugin',localPath:'plugins/test-plugin'}]},{allowLocal:false}),/localPath|source/i);
});

const inventoryWithSource=source=>({plugins:[{id:'test.plugin',source:{repository:'https://github.com/rzx007/Vykor',commit:'a'.repeat(40),path:'plugin',...source}}]});
for(const repository of ['https://github.com/rzx007/Vykor','https://github.com/rzx007/vykor-plugin-github','https://github.com/another-owner/plugin.repo_1'])test(`accepts fixed source in ${repository}`,()=>{
 assert.doesNotThrow(()=>validateInventory(inventoryWithSource({repository})));
});
for(const repository of [
 'http://github.com/owner/repo','git://github.com/owner/repo','ssh://git@github.com/owner/repo','git@github.com:owner/repo',
 '/tmp/plugin','C:/plugins/repo','--upload-pack=command','https://github.com.evil.example/owner/repo','https://evil.example/github.com/owner/repo',
 'https://user@github.com/owner/repo','https://user:password@github.com/owner/repo','https://github.com:443/owner/repo',
 'https://github.com/owner/repo?ref=main','https://github.com/owner/repo?','https://github.com/owner/repo#main','https://github.com/owner/repo#',
 'https://github.com/owner','https://github.com/owner/repo/','https://github.com/owner/repo.git','https://github.com/owner/repo/tree/main',
 'https://github.com/owner/../repo','https://github.com/owner/.','https://github.com/owner/..','https://github.com/owner/%2e%2e',
 'https://github.com/owner\\repo','https://github.com/owner/repo\n',' https://github.com/owner/repo','https://github.com/-owner/repo',
 'https://github.com/owner-/repo','https://github.com/owner--name/repo','https://github.com/owner/repo;command',
 `https://github.com/${'a'.repeat(40)}/repo`,`https://github.com/owner/${'a'.repeat(101)}`
])test(`rejects unsafe or noncanonical source repository ${JSON.stringify(repository)}`,()=>{
 assert.throws(()=>validateInventory(inventoryWithSource({repository})),/repository/i);
});
for(const commit of ['main','a'.repeat(39),'A'.repeat(40),'a'.repeat(40)+'\n'])test(`rejects unfixed source commit ${JSON.stringify(commit)}`,()=>{
 assert.throws(()=>validateInventory(inventoryWithSource({commit})),/commit/i);
});
for(const path of ['',' ','a'.repeat(1025),'.','./','./plugin','plugin/.','plugin/./nested','plugin//nested','plugin/','../plugin','plugins/../../outside','/tmp/plugin','C:/plugin','plugin:dir','plugins/part:dir','plugins\\plugin'])test(`rejects host-incompatible source path ${JSON.stringify(path)}`,()=>{
 assert.throws(()=>validateInventory(inventoryWithSource({path})),/path/i);
 assert.throws(()=>validateInventory(inventoryWithSource({path}),{allowLocal:false}),/path/i,'public index must enforce the same source reference rule');
});
for(const path of ['plugin','plugins/plugin','examples/plugins/notes-app','.hidden/plugin'])test(`accepts canonical source subdirectory ${path}`,()=>{
 assert.doesNotThrow(()=>validateInventory(inventoryWithSource({path})));
 assert.doesNotThrow(()=>validateInventory(inventoryWithSource({path}),{allowLocal:false}));
});
test('active inventory has only client-compatible source declarations',async()=>{
 validateInventory(JSON.parse(await readFile(new URL('../marketplace.json',import.meta.url))));
});

test('rejects relative icons that the host manifest cannot install',()=>fixture(async dir=>{
  const path=join(dir,'.bobannomi-plugin/plugin.json');
  const manifest=JSON.parse(await readFile(path));manifest.icon='./icon.svg';
  await writeFile(path,JSON.stringify(manifest));
  await writeFile(join(dir,'icon.svg'),'<svg xmlns="http://www.w3.org/2000/svg"/>');
  await assert.rejects(pack(dir),/icon/i);
}));

test('publishes author icons and introductions without rewriting the plugin archive',()=>fixture(async dir=>{
  const path=join(dir,'.bobannomi-plugin/plugin.json');
  const manifest=JSON.parse(await readFile(path));
  Object.assign(manifest,{icon:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',introduction:'## Notes\nKeep drafts.',homepage:'https://example.com/notes',prompts:[{title:'Notes',prompt:'Organize these notes.'}]});
  await writeFile(path,JSON.stringify(manifest));
  const result=await pack(dir);
  assert.deepEqual(result.presentation,{license:'MIT',icon:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',introduction:'## Notes\nKeep drafts.',homepage:'https://example.com/notes',prompts:[{title:'Notes',prompt:'Organize these notes.'}]});
  const archive=await JSZip.loadAsync(result.bytes);
  assert.equal(JSON.parse(await archive.file('test/.bobannomi-plugin/plugin.json').async('string')).icon,manifest.icon);
}));

test('v3 packages keep the ID suffix as archive name and publish manifest name as display name',()=>fixture(async dir=>{
  const path=join(dir,'.bobannomi-plugin/plugin.json');
  const manifest={schemaVersion:3,id:'test.drawing-tool',name:'绘图工具',version:'1.0.0',license:'MIT',
    components:{mcpServers:['./mcp.json']},
    views:{drawing:{slot:'tools.panel',title:'绘图',mcpApp:{server:'board',resourceUri:'ui://board/panel.html'}}}};
  await writeFile(path,JSON.stringify(manifest));
  await writeFile(join(dir,'mcp.json'),JSON.stringify({servers:{board:{command:'node',args:['main.mjs']}}}));
  await writeFile(join(dir,'main.mjs'),'export {};');
  const result=await pack(dir);
  assert.equal(result.name,'drawing-tool');
  assert.equal(result.presentation.displayName,'绘图工具');
  assert.deepEqual(result.componentTypes,['mcp','desktop']);
  const archive=await JSZip.loadAsync(result.bytes);
  assert.ok(archive.file('drawing-tool/.bobannomi-plugin/plugin.json'));
  assert.equal(archive.file('绘图工具/.bobannomi-plugin/plugin.json'),null);
  assert.equal(JSON.parse(await archive.file('drawing-tool/.bobannomi-plugin/plugin.json').async('string')).name,'绘图工具');
  manifest.views.drawing.mcpApp.server='missing';
  await writeFile(path,JSON.stringify(manifest));
  await assert.rejects(pack(dir),/Invalid MCP App binding/);
}));

test('official market keeps six plugins and all active packages use v3 above the online versions',async()=>{
  const inventory=JSON.parse(await readFile(new URL('../marketplace.json',import.meta.url)));
  const deployed=new Map([
    ['dev.vykor.xerj-search','0.2.2'],['dev.vykor.github','1.0.2'],['dev.vykor.excalidraw','1.0.6'],
    ['vykor.knowledge-work','1.1.3'],['vykor.office-work','0.12.5'],['example.session-trajectory','1.0.1'],
  ]);
  assert.deepEqual(inventory.plugins.map(plugin=>plugin.id).sort(),[...deployed.keys()].sort());
  for(const spec of inventory.plugins){
    assert.equal(spec.requires?.host,'>=1.2.54');
    const slug=spec.localPath.slice('plugins/'.length);
    const manifest=JSON.parse(await readFile(new URL(`../${spec.localPath}/.bobannomi-plugin/plugin.json`,import.meta.url)));
    assert.equal(slug,spec.id.split('.').at(-1));
    assert.equal(manifest.id,spec.id);
    assert.equal(manifest.schemaVersion,3);
    assert.ok(compareVersion(manifest.version,deployed.get(spec.id))>0,`${slug} must supersede its deployed version`);
  }
});

test('session trajectory v3 package does not carry its retired desktop declaration',async()=>{
  const root=fileURLToPath(new URL('../plugins/session-trajectory/',import.meta.url));
  const result=await pack(root);
  const archive=await JSZip.loadAsync(result.bytes);
  assert.equal(result.name,'session-trajectory');
  const files=Object.values(archive.files).filter(file=>!file.dir).map(file=>file.name).sort();
  assert.deepEqual(files,[
    'session-trajectory/.bobannomi-plugin/plugin.json','session-trajectory/LICENSE',
    'session-trajectory/README.md','session-trajectory/ui/trajectory.html',
  ]);
  const manifest=JSON.parse(await archive.file(files[0]).async('string'));
  assert.deepEqual(manifest.views.trajectory,{
    slot:'conversation.view',title:'轨迹',entry:'./ui/trajectory.html',
    permissions:['session.readContent','navigation.revealMessage'],
  });
  const html=await archive.file('session-trajectory/ui/trajectory.html').async('string');
  assert.match(html,/nomi\.connect\(/);
  assert.match(html,/--bobannomi-foreground/);
  assert.doesNotMatch(html,/vykor\.desktop|bobannomi\.plugin-view/);
});

function compareVersion(left,right){
  const a=left.split('.').map(Number),b=right.split('.').map(Number);
  for(let index=0;index<3;index++)if(a[index]!==b[index])return a[index]-b[index];
  return 0;
}
test('rejects missing MCP server script',()=>fixture(async dir=>{const m=JSON.parse(await (await import('node:fs/promises')).readFile(join(dir,'.bobannomi-plugin/plugin.json')));m.components={mcpServers:['./mcp.json']};await writeFile(join(dir,'.bobannomi-plugin/plugin.json'),JSON.stringify(m));await writeFile(join(dir,'mcp.json'),JSON.stringify({servers:{demo:{command:'node',args:['missing.mjs']}}}));await assert.rejects(pack(dir),/Missing/);}));

test('packages directory components used by research and office plugins',()=>fixture(async dir=>{
  const path=join(dir,'.bobannomi-plugin/plugin.json');
  const manifest=JSON.parse(await readFile(path));
  manifest.components={agents:['./agents'],skills:['./skills','./vendor/officecli/skills']};
  await writeFile(path,JSON.stringify(manifest));
  for(const [folder,file] of [['agents','writer.md'],['skills/research','SKILL.md'],['vendor/officecli/skills/pptx','SKILL.md']]){
    await mkdir(join(dir,folder),{recursive:true});
    await writeFile(join(dir,folder,file),'---\nname: example\ndescription: Example\n---\nInstructions.');
  }
  const result=await pack(dir);
  assert.deepEqual(result.componentTypes,['agents','skills']);
  const zip=await JSZip.loadAsync(result.bytes);
  assert.ok(zip.file('test/vendor/officecli/skills/pptx/SKILL.md'));
}));

for(const kind of ['agents','skills','tools'])test(`rejects missing or invalid ${kind} directory entry`,()=>fixture(async dir=>{
  const path=join(dir,'.bobannomi-plugin/plugin.json');
  const manifest=JSON.parse(await readFile(path));manifest.components={[kind]:['./empty']};
  await writeFile(path,JSON.stringify(manifest));
  await mkdir(join(dir,'empty'));
  await writeFile(join(dir,'empty','README.txt'),'Not a component.');
  await assert.rejects(pack(dir),/Missing|Invalid/);
}));
