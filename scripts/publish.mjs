import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,basename,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {digest} from './lib.mjs';
import {assertPublishable,marketRepositoryName} from './provenance.mjs';

const {commit}=await assertPublishable(resolve('.'));
await import('./verify.mjs');
const index=JSON.parse(await readFile('dist/marketplace.json'));

function gh(args){
 return execFileSync('gh',args,{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim();
}

// Only verified files from the build artifact are uploaded. This script never runs upstream code.
for(const plugin of index.plugins){
 const tag=`${plugin.name}-v${plugin.version}`;
 const asset=basename(new URL(plugin.artifact.url).pathname);
 const releasesApi=`repos/${marketRepositoryName}/releases`;
 let release;
 try{
  release=JSON.parse(gh(['api',`${releasesApi}/tags/${tag}`]));
 }catch{
  release=JSON.parse(gh([
   'api',releasesApi,'-X','POST','-f',`tag_name=${tag}`,
   '-f',`target_commitish=${commit}`,'-f',`name=${tag}`,'-F','draft=true',
  ]));
 }

 const existing=release.assets.find(file=>file.name===asset);
 if(existing){
  const dir=await mkdtemp(join(tmpdir(),'nomi-release-'));
  try{
   gh(['release','download',tag,'--repo',marketRepositoryName,'--pattern',asset,'--dir',dir]);
   if(digest(await readFile(join(dir,asset)))!==plugin.artifact.sha256)
    throw Error(`Refusing different bytes for published version ${tag}`);
  }finally{
   await rm(dir,{recursive:true,force:true});
  }
 }else{
  if(!release.draft)throw Error(`Published release missing asset ${tag}`);
  gh(['release','upload',tag,`dist/${asset}`,'--repo',marketRepositoryName]);
 }

 if(release.draft)gh(['api',`${releasesApi}/${release.id}`,'-X','PATCH','-F','draft=false']);
 console.log(`Published ${tag}`);
}
