const {spawn}=require('node:child_process');
const path=require('node:path');
module.exports=async function sign(configuration){
  const {isWithin}=await import('./policy.mjs');
  const isNative=[process.env.LOS_RELEASE_NATIVE_ROOT,process.env.LOS_RELEASE_PACKAGED_NATIVE].some(root=>isWithin(root,configuration.path));
  // Native files were signed BEFORE their manifest was generated. Never re-sign
  // during electron-builder's extraResources copy transformation.
  const args=['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'sign-file.ps1'),'-FilePath',configuration.path,...(isNative?['-VerifyOnly','-Native']:[])];
  await new Promise((resolve,reject)=>{const child=spawn('powershell.exe',args,{windowsHide:true,shell:false,stdio:'inherit'});const timer=setTimeout(()=>{child.kill();reject(new Error('Signing timed out'))},120000);child.once('error',reject);child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(new Error('Signing/verification failed'))})});
};
