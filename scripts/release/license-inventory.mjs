import path from 'node:path';
import {generateNotices} from './notices.mjs';
const report=await generateNotices(process.cwd(),path.resolve('build/release-notices'));
console.log(JSON.stringify({inventorySha256:report.inventorySha256,npmComponents:report.inventory.packages.length,unresolved:report.inventory.findings.map(f=>f.id)},null,2));
