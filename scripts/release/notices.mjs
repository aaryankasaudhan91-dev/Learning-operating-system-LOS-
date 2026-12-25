import path from 'node:path';
import {readFile,readdir,mkdir,writeFile,cp,lstat,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function inventoryTree(root,prefix='') {
  const result={};
  for(const entry of (await readdir(path.join(root,prefix),{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)) {
    const name=prefix?prefix+'/'+entry.name:entry.name;
    if(entry.isSymbolicLink())throw new Error('Release input links are forbidden: '+name);
    if(entry.isDirectory())Object.assign(result,await inventoryTree(root,name));
    else if(entry.isFile())result[name]=sha(await readFile(path.join(root,name)));
  }return result;
}
export async function generateNotices(root,output) {
  root=path.resolve(root);output=path.resolve(output);
  if(output!==path.join(root,'build','release-notices'))throw new Error('Unexpected notice staging directory');
  try{if((await lstat(output)).isSymbolicLink())throw new Error('Notice staging links are forbidden');await rm(output,{recursive:true,force:true})}catch(error){if(error.code!=='ENOENT')throw error}
  await mkdir(output,{recursive:true});
  const lockBytes=await readFile(path.join(root,'package-lock.json')),lock=JSON.parse(lockBytes);
  const packages=[],texts=[],missing=[];
  for(const relative of Object.keys(lock.packages).filter(key=>key.includes('node_modules/')&&!lock.packages[key].link).sort()) {
    const directory=path.join(root,relative);let pkg;
    try{pkg=JSON.parse(await readFile(path.join(directory,'package.json'),'utf8'))}catch{continue} // platform-optional packages can be absent
    if(pkg.version!==lock.packages[relative].version)throw new Error('Installed dependency differs from lock: '+relative);
    const files=(await readdir(directory)).filter(file=>/^(license|licence|copying|notice)([._-]|$)/i.test(file)).sort();
    const notices={};
    for(const file of files) {
      let bytes;try{bytes=await readFile(path.join(directory,file))}catch{continue}
      notices[file]=sha(bytes);texts.push('\n===== '+pkg.name+'@'+pkg.version+' / '+file+' =====\n'+bytes.toString('utf8'));
    }
    packages.push({name:pkg.name,version:pkg.version,license:pkg.license??'UNDECLARED',notices});
    if(!Object.keys(notices).length)missing.push(pkg.name+'@'+pkg.version);
  }
  const native=await inventoryTree(path.join(root,'resources/native/win32-x64'));
  for(const [file]of Object.entries(native).filter(([file])=>file.startsWith('licenses/')))texts.push('\n===== native / '+file+' =====\n'+await readFile(path.join(root,'resources/native/win32-x64',file),'utf8'));
  const electronNotices={};
  for(const file of ['LICENSE','LICENSES.chromium.html']){
    const source=path.join(root,'node_modules/electron/dist',file);electronNotices[file]=sha(await readFile(source));await cp(source,path.join(output,'Electron-'+file));
  }
  // Extra notices supplied by the rights reviewer become part of the digest.
  let additions={};try{additions=await inventoryTree(path.join(root,'desktop/release/legal'));await cp(path.join(root,'desktop/release/legal'),path.join(output,'additional'),{recursive:true})}catch(error){if(error.code!=='ENOENT')throw error}
  const findings=[{id:'native-obscura-transitive',detail:'The upstream ZIP lacks a complete Rust/V8/transitive license bundle.'},
    {id:'native-needle-engine-model',detail:'Verify engine, model weights and linked native dependencies against their pinned upstream distribution.'},
    {id:'native-python-redists',detail:'Verify CPython, OpenSSL, libffi, zstd, Windows CRT and PyInstaller distribution notices/exceptions.'},
    {id:'native-compiler-runtime',detail:'Verify static MinGW/GCC runtime notices and applicable runtime exceptions.'},
    {id:'application-rights',detail:'Project distribution rights and any assets/embedded content require owner review.'},
    ...(missing.length?[{id:'npm-notice-gaps',detail:'Packages without root notice text require review.',packages:missing}]:[])];
  const inventory={schema:1,scope:'Exact staged app/unsigned native files, overinclusive installed npm inventory, and Electron notices. Not a claim of complete upstream native SBOM.',lockSha256:sha(lockBytes),
    electron:JSON.parse(await readFile(path.join(root,'node_modules/electron/package.json'),'utf8')).version,
    electronNotices,application:await inventoryTree(path.join(root,'desktop-app')),packages,native,additionalNotices:additions,findings};
  await writeFile(path.join(output,'THIRD-PARTY-NOTICES.txt'),'Third-party notice collection. Some npm entries are build/server-only. Native transitive gaps require rights review.\n'+texts.join('\n'));
  const bytes=JSON.stringify(inventory,null,2)+'\n';await writeFile(path.join(output,'inventory.json'),bytes);
  return {inventory,inventorySha256:sha(bytes)};
}
export function requireLicenseReview(review,report) {
  if(review?.status!=='reviewed' || review.inventorySha256!==report.inventorySha256 || typeof review.reviewer!=='string' || !review.reviewer.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(review.reviewedAt??''))throw new Error('A completed rights review matching this exact inventory is required. See build/release-notices/inventory.json.');
  for(const finding of report.inventory.findings)if(!review.resolutions?.some(item=>item.id===finding.id && typeof item.evidence==='string' && item.evidence.trim().length>=20))throw new Error('Unresolved license review: '+finding.id);
}
