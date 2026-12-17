import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {copyFile, mkdir, mkdtemp, readFile, rename, rm, utimes, writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import '../build.mjs';

const readJSON=async file=>JSON.parse(await readFile(file,'utf8'));
const manifest=await readJSON('manifest.json');
const {id,version,minAppVersion}=manifest;
assert.equal(id,'conf-doc');
assert.match(version,/^\d+\.\d+\.\d+$/);
assert.equal((await readJSON('package.json')).version,version);
assert.equal((await readJSON('package-lock.json')).version,version);
assert.equal((await readJSON('versions.json'))[version],minAppVersion);
assert.deepEqual(await readJSON('dist/'+id+'/manifest.json'),manifest);
const out=resolve('release');
await mkdir(out,{recursive:true});
const staging=await mkdtemp(join(out,'.package-'));
const assets=['manifest.json','main.js','styles.css'];
const zip=id+'-'+version+'.zip';
try{
  const files=[...assets,'LICENSE'];
  await mkdir(join(staging,id));
  for(const file of files){
    const target=join(staging,id,file);
    await copyFile(join('dist',id,file),target);
    await utimes(target,946684800,946684800);
  }
  execFileSync('zip',['-Xq',zip,...files.map(name=>id+'/'+name)],{
    cwd:staging,env:{...process.env,TZ:'UTC'}
  });
  for(const file of files){
    const content=execFileSync('unzip',['-p',zip,id+'/'+file],{cwd:staging});
    assert.ok(content.equals(await readFile(join('dist',id,file))));
  }
  await rename(join(staging,zip),join(out,zip));
  const sums=[];
  for(const file of [...assets,zip]){
    if(file!==zip)await copyFile(join(staging,id,file),join(out,file));
    const hash=createHash('sha256').update(await readFile(join(out,file))).digest('hex');
    sums.push(hash+'  '+file);
  }
  await writeFile(join(out,'SHA256SUMS'),sums.join('\n')+'\n');
  console.log('Packaged ConfDoc',version,'in release/');
}finally{await rm(staging,{recursive:true,force:true});}
