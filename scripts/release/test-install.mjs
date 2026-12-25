import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readdir,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {verifyPackage,healthCheck} from './verify-package.mjs';
import {run} from './process.mjs';
const [oldPath,newPath]=process.argv.slice(2);if(!oldPath||!newPath)throw new Error('Provide two explicit unsigned-review candidates for install/upgrade testing.');
const old=await verifyPackage(oldPath),newer=await verifyPackage(newPath);
assert.equal(old.evidence.mode,'review');assert.equal(newer.evidence.mode,'review');assert.notEqual(old.evidence.version,newer.evidence.version,'Upgrade checks need distinct versions.');
const parent=path.resolve('build/installer-checks');await mkdir(parent,{recursive:true});
const temporary=await mkdtemp(path.join(parent,'review-')),install=path.join(temporary,'installed');
// Delete/move operations below are confined to this newly allocated test folder.
assert.equal(path.dirname(temporary),parent);assert.equal(path.dirname(install),temporary);
let uninstaller,canary;
async function installCandidate(candidate) {
  const installers=(await readdir(candidate.artifacts)).filter(file=>file.startsWith('Synapse-UNSIGNED-REVIEW-')&&file.endsWith('.exe'));
  assert.equal(installers.length,1);
  // NSIS requires /D last and unquoted, including when its value contains spaces.
  await run(path.join(candidate.artifacts,installers[0]),['/S','/D='+install],{windowsVerbatimArguments:true,collect:true,timeoutMs:180000});
  const exe=path.join(install,'Synapse Review.exe');
  const result=await healthCheck(exe);assert.equal(result.version,candidate.evidence.version);
  const files=await readdir(install);uninstaller=path.join(install,files.find(file=>/^Uninstall .*\.exe$/.test(file))??'missing');
  return {exe,result};
}
try {
  const first=await installCandidate(old);
  const profile=path.resolve(first.result.profileDirectory);
  assert.equal(path.dirname(profile).toLowerCase(),path.resolve(process.env.APPDATA).toLowerCase());
  assert.ok(['synapse-review','synapse review'].includes(path.basename(profile).toLowerCase()));
  await mkdir(profile,{recursive:true});canary=path.join(profile,'release-check-'+randomUUID()+'.txt');await writeFile(canary,'PRESERVE_REVIEW_PROFILE',{flag:'wx'});
  const second=await installCandidate(newer);assert.equal(await readFile(canary,'utf8'),'PRESERVE_REVIEW_PROFILE');
  const native=path.join(install,'resources/native/win32-x64/obscura/los-reader-host.exe'),original=await readFile(native);
  try{await writeFile(native,Buffer.concat([original,Buffer.from('TAMPER')]));await assert.rejects(healthCheck(second.exe))}finally{await writeFile(native,original)}
  await healthCheck(second.exe);
  await run(uninstaller,['/S'],{collect:true,timeoutMs:120000});
  // NSIS uninstallers can re-exec from TEMP and return before cleanup completes.
  for(let n=0;n<100;n++){try{await stat(second.exe);await new Promise(resolve=>setTimeout(resolve,100))}catch(error){if(error.code==='ENOENT')break;throw error}}
  await assert.rejects(stat(second.exe),{code:'ENOENT'});assert.equal(await readFile(canary,'utf8'),'PRESERVE_REVIEW_PROFILE');
  await writeFile(path.join(path.resolve(newPath),'installer-verification.json'),JSON.stringify({schema:1,oldVersion:old.evidence.version,newVersion:newer.evidence.version,
    installed:true,upgraded:true,offlineNativeChecks:true,tamperRejected:true,uninstalled:true,profilePreserved:true,mode:'unsigned-review'},null,2));
  console.log('PASS: real review install, version upgrade, offline native checks, tamper rejection, uninstall and profile preservation.');
}finally {
  if(uninstaller){try{await run(uninstaller,['/S'],{collect:true,timeoutMs:60000})}catch{}}
  if(canary)await rm(canary,{force:true});
  // Preserve failed installation evidence rather than recursively deleting a live install.
}
