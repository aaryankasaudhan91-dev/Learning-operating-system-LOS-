import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {inventoryTree,requireLicenseReview} from './notices.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {backendOrigin,isWithin} from './policy.mjs';
test('release inventory detects byte changes and notices approval must match all findings',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'los-release-test-'));
  try{await writeFile(path.join(directory,'a.dll'),'original');const first=await inventoryTree(directory);await writeFile(path.join(directory,'a.dll'),'modified');assert.notDeepEqual(await inventoryTree(directory),first)}finally{await rm(directory,{recursive:true,force:true})}
  const report={inventorySha256:'a'.repeat(64),inventory:{findings:[{id:'native'}]}};
  assert.throws(()=>requireLicenseReview({status:'pending'},report));
  const approval={status:'reviewed',inventorySha256:report.inventorySha256,reviewer:'Fixture reviewer',reviewedAt:'2026-10-29',resolutions:[{id:'native',evidence:'Fixture evidence for the native redistribution notices.'}]};
  assert.doesNotThrow(()=>requireLicenseReview(approval,report));
  assert.throws(()=>requireLicenseReview({...approval,inventorySha256:'b'.repeat(64)},report));
  assert.throws(()=>requireLicenseReview({...approval,resolutions:[]},report));
});
test('release origin and signer path admission reject development, credential and sibling-path bypasses',()=>{
  for(const origin of ['', 'http://example.com','https://user:secret@example.com','https://example.com/api','https://example.com/?key=secret','https://localhost','https://127.0.0.1','https://example.com:444'])assert.throws(()=>backendOrigin(origin));
  assert.equal(backendOrigin('https://backend.example.test/'),'https://backend.example.test');
  const root=path.resolve('native');assert.ok(isWithin(root,path.join(root,'worker.exe')));
  assert.equal(isWithin(root,path.resolve('native-other/worker.exe')),false);
  assert.equal(isWithin(root,path.join(root,'../outside.exe')),false);assert.equal(isWithin(undefined,'worker.exe'),false);
});
test('Windows signing preflight rejects a missing certificate before any signing operation',{skip:process.platform!=='win32'},()=>{
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('./sign-file.ps1',import.meta.url)),'-FilePath',process.execPath,'-Preflight'],
    {windowsHide:true,encoding:'utf8',timeout:30000,env:{...process.env,LOS_SIGNING_THUMBPRINT:'0'.repeat(40)}});
  assert.notEqual(result.status,0);assert.match(result.stderr,/000000000000/,'The script must reach the missing-certificate check, not fail because it could not execute.');
});
