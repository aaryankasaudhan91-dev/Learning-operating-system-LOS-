import path from 'node:path';
export function backendOrigin(value) {
  if(!value)throw new Error('Set LOS_RELEASE_BACKEND_ORIGIN to the production HTTPS backend origin.');
  const url=new URL(value);
  if(url.protocol!=='https:' || url.username || url.password || url.pathname!=='/' || url.search || url.hash ||
    url.port || url.hostname==='localhost' || url.hostname.endsWith('.localhost') || url.hostname==='[::1]' || /^127\./.test(url.hostname))throw new Error('A production HTTPS origin without credentials/path/query is required.');
  return url.origin;
}
export function isWithin(root,file) {
  if(!root)return false;const relative=path.relative(path.resolve(root),path.resolve(file));
  return !!relative && relative!=='..' && !relative.startsWith('..'+path.sep) && !path.isAbsolute(relative);
}
