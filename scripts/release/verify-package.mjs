import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile} from 'node:fs/promises';
import {getCurrentFuseWire,FuseV1Options} from '@electron/fuses';
import {inventoryTree,sha} from './notices.mjs';
import {run} from './process.mjs';
const require=createRequire(import.meta.url),asar=require('@electron/asar');
export async function verifyPackage(candidate) {
  candidate=path.resolve(candidate);
  const evidence=JSON.parse(await readFile(path.join(candidate,'release-evidence.json'),'utf8'));
  const artifacts=path.join(candidate,'artifacts'),app=path.join(artifacts,'win-unpacked');
  const actual=await inventoryTree(artifacts);assert.deepEqual(actual,evidence.artifacts,'Artifact bytes changed after packaging');
  const manifest=JSON.parse(asar.extractFile(path.join(app,'resources/app.asar'),'native-manifest.json').toString('utf8'));
  assert.deepEqual(await inventoryTree(path.join(app,'resources/native/win32-x64')),manifest,'Signed native bytes and packaged manifest differ');
  const files=asar.listPackage(path.join(app,'resources/app.asar'));
  assert.ok(!files.some(file=>/(?:^|[/\\])(?:\.env[^/\\]*|node_modules|backend)(?:$|[/\\])/.test(file)),'Unexpected private/server dependencies in desktop payload');
  const exe=path.join(app,evidence.mode==='review'?'Synapse Review.exe':'Synapse.exe');
  const wire=await getCurrentFuseWire(exe);
  for(const fuse of [FuseV1Options.RunAsNode,FuseV1Options.EnableNodeOptionsEnvironmentVariable,FuseV1Options.EnableNodeCliInspectArguments])assert.equal(wire[fuse],48);
  for(const fuse of [FuseV1Options.EnableEmbeddedAsarIntegrityValidation,FuseV1Options.OnlyLoadAppFromAsar,FuseV1Options.EnableCookieEncryption])assert.equal(wire[fuse],49);
  if(evidence.mode==='signed') {
    const installers=Object.keys(actual).filter(file=>!file.includes('/')&&file.endsWith('.exe'));
    assert.equal(installers.length,1);
    for(const file of [exe,path.join(artifacts,installers[0])])await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.resolve('scripts/release/sign-file.ps1'),'-FilePath',file,'-VerifyOnly']);
  }
  const checked=await healthCheck(exe);assert.equal(checked.version,evidence.version);
  const verification={schema:1,mode:evidence.mode,version:evidence.version,packagedOfflineCheck:true,
    nativeFiles:Object.keys(manifest).length,fusesVerified:true,artifactManifestSha256:sha(Buffer.from(JSON.stringify(actual))),signed:evidence.mode==='signed'};
  await writeFile(path.join(candidate,'package-verification.json'),JSON.stringify(verification,null,2));
  return {evidence,exe,artifacts,checked};
}
export async function healthCheck(executable) {
  const env={};for(const name of ['SystemRoot','WINDIR','TEMP','TMP','APPDATA','LOCALAPPDATA','USERPROFILE','HOMEDRIVE','HOMEPATH','COMSPEC'])if(process.env[name])env[name]=process.env[name];
  const output=await run(executable,['--verify-installation'],{collect:true,timeoutMs:45000,env});
  const line=output.split(/\r?\n/).find(line=>line.startsWith('LOS_RELEASE_CHECK='));
  assert.ok(line,'Packaged application did not report a completed check');
  const result=JSON.parse(line.slice('LOS_RELEASE_CHECK='.length));assert.equal(result.ok,true);assert.equal(result.offline,true);
  assert.deepEqual(result.status,{local:'ready',web:'ready',cloud:'disabled'});return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!process.argv[2])throw new Error('Provide an explicit candidate directory.');
  console.log(JSON.stringify((await verifyPackage(process.argv[2])).checked));
}
