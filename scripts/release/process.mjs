import {spawn} from 'node:child_process';
export function run(executable,args,options={}) {
  const {timeoutMs=180000,collect=false,...spawnOptions}=options;
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,args,{windowsHide:true,shell:false,stdio:collect?['pipe','pipe','pipe']:'inherit',...spawnOptions});
    let output='',error='';
    const timer=setTimeout(()=>{child.kill();reject(new Error('Release operation timed out'))},timeoutMs);
    if(collect){child.stdout.on('data',chunk=>{output+=chunk;if(output.length>1048576)child.kill()});child.stderr.on('data',chunk=>{error+=chunk;if(error.length>1048576)child.kill()});child.stdin.end()}
    child.once('error',reason=>{clearTimeout(timer);reject(reason)});
    child.once('close',code=>{clearTimeout(timer);code===0?resolve(output):reject(new Error('Release operation failed ('+code+'): '+(collect?error.slice(-2000):executable)))});
  });
}
