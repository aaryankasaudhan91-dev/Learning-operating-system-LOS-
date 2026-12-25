import path from 'node:path';
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {run} from './process.mjs';
import {generateNotices,inventoryTree,requireLicenseReview,sha} from './notices.mjs';
import {backendOrigin} from './policy.mjs';
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const options=process.argv.slice(2),review=options.includes('--review'),preflight=options.includes('--preflight');
if(options.some(arg=>!['--review','--preflight'].includes(arg)))throw new Error('Unknown release option');
if(process.platform!=='win32' || process.arch!=='x64')throw new Error('Windows x64 release host required');
const pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
for(const [name,version]of Object.entries({electron:'42.11.18','electron-builder':'26.15.3',esbuild:'0.25.12'}))if(require(name+'/package.json').version!==version)throw new Error('Use the lock-pinned release toolchain: '+name);
const backend=process.env.LOS_RELEASE_BACKEND_ORIGIN?backendOrigin(process.env.LOS_RELEASE_BACKEND_ORIGIN):undefined;
if(!review) {
  backendOrigin(backend);
  if(!/^[A-Fa-f0-9]{40}$/.test(process.env.LOS_SIGNING_THUMBPRINT??''))throw new Error('Set LOS_SIGNING_THUMBPRINT to the approved Windows code-signing certificate.');
  await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(root,'scripts/release/sign-file.ps1'),'-FilePath',process.execPath,'-Preflight']);
}
if(preflight){console.log(review?'Unsigned review preflight passed.':'Signed release configuration preflight passed.');process.exit(0)}
// Build only generated directories; source/native development files stay intact.
const npm=process.env.npm_execpath;
if(!npm || path.basename(npm)!=='npm-cli.js')throw new Error('Run this builder through the documented npm script.');
await run(process.execPath,[npm,'run','build'],{cwd:root,env:{...process.env,...(backend?{VITE_BACKEND_URL:backend}:{})}});
const legalRoot=path.join(root,'build/release-notices'),report=await generateNotices(root,legalRoot);
if(!review) {
  let legal;try{legal=JSON.parse(await readFile(process.env.LOS_LICENSE_REVIEW_FILE||path.join(root,'desktop/release/license-review.json'),'utf8'))}catch{throw new Error('Complete desktop/release/license-review.json or LOS_LICENSE_REVIEW_FILE for the generated inventory before signing.')}
  requireLicenseReview(legal,report);
}
const version=review?(process.env.LOS_REVIEW_VERSION||pkg.version):pkg.version;
if(!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(version))throw new Error('Invalid release version');
const mode=review?'review':'signed',destination=path.join(root,'build/windows-'+mode+'-'+version);
await mkdir(destination); // Never overwrite an earlier candidate/evidence.
const appInput=path.join(destination,'input/app'),nativeInput=path.join(destination,'input/native');
await cp(path.join(root,'desktop-app'),appInput,{recursive:true});await cp(path.join(root,'resources/native/win32-x64'),nativeInput,{recursive:true});
await cp(legalRoot,path.join(destination,'input/legal'),{recursive:true});
const appPkg=JSON.parse(await readFile(path.join(appInput,'package.json'),'utf8'));
appPkg.version=version;appPkg.name=review?'synapse-review':'synapse-desktop';await writeFile(path.join(appInput,'package.json'),JSON.stringify(appPkg));
process.env.LOS_RELEASE_NATIVE_ROOT=nativeInput;
const output=path.join(destination,'artifacts');process.env.LOS_RELEASE_PACKAGED_NATIVE=path.join(output,'win-unpacked/resources/native/win32-x64');
if(!review) {
  for(const file of Object.keys(await inventoryTree(nativeInput)).filter(file=>/\.(exe|dll|pyd)$/i.test(file)))
    await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(root,'scripts/release/sign-file.ps1'),'-FilePath',path.join(nativeInput,file),'-Native']);
}
const manifest=await inventoryTree(nativeInput);await writeFile(path.join(appInput,'native-manifest.json'),JSON.stringify(manifest,null,2));
const product=review?'Synapse Review':'Synapse';
const config={...pkg.build,extends:null,appId:review?'com.synapse.los.review':pkg.build.appId,productName:product,
  directories:{app:appInput,output},publish:null,forceCodeSigning:!review,
  artifactName:review?'Synapse-UNSIGNED-REVIEW-${version}-${arch}.${ext}':'Synapse-${version}-${arch}.${ext}',
  electronVersion:'42.11.18',files:pkg.build.files,
  electronFuses:{runAsNode:false,enableNodeOptionsEnvironmentVariable:false,enableNodeCliInspectArguments:false,enableEmbeddedAsarIntegrityValidation:true,onlyLoadAppFromAsar:true,enableCookieEncryption:true},
  extraResources:[{from:nativeInput,to:'native/win32-x64',filter:['**/*']},{from:path.join(destination,'input/legal'),to:'legal',filter:['**/*']}],
  win:{...pkg.build.win,target:[{target:'nsis',arch:['x64']}],signExecutable:!review,signAndEditExecutable:true,
    ...(!review?{signtoolOptions:{sign:path.join(root,'scripts/release/sign.cjs'),signingHashAlgorithms:['sha256']}}:{})},
  nsis:{oneClick:false,allowToChangeInstallationDirectory:true,perMachine:false,allowElevation:false,runAfterFinish:false,deleteAppDataOnUninstall:false,createDesktopShortcut:false,createStartMenuShortcut:false}};
const {build,Platform,Arch}=require('electron-builder');
// A config OBJECT is deep-merged with package.json and concatenates resource
// arrays. A standalone config FILE avoids duplicate copies and mixed manifests.
const configFile=path.join(destination,'builder-config.json');await writeFile(configFile,JSON.stringify(config,null,2));
await build({projectDir:root,config:configFile,targets:Platform.WINDOWS.createTarget(['nsis'],Arch.x64),publish:'never'});
const artifacts=await inventoryTree(output);
await writeFile(path.join(destination,'release-evidence.json'),JSON.stringify({schema:1,mode,version,productionReady:false,status:review?'unsigned-review-only':'signed-candidate-not-published',
  sourceLockSha256:sha(await readFile(path.join(root,'package-lock.json'))),inventorySha256:report.inventorySha256,
  nativeManifestSha256:sha(Buffer.from(JSON.stringify(manifest,null,2))),artifacts},null,2));
console.log('Candidate and hash evidence: '+destination);
