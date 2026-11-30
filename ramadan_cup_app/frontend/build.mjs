import {build} from 'esbuild';
import {writeFileSync,readFileSync,rmSync} from 'node:fs';
await build({
  entryPoints:['source/main.tsx'],
  bundle:true,
  minify:true,
  format:'esm',
  target:['es2020'],
  outfile:'../../public_html/assets/application-v2.0.0.js',
  alias:{'@':'./source'},
  external:['/assets/*'],
  jsx:'automatic',
  legalComments:'eof'
});
const {outputFiles}=await build({entryPoints:['source/lib/seed.ts'],bundle:true,platform:'node',format:'esm',write:false});
const seed=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
writeFileSync('../database/seed.json',JSON.stringify(seed.seedCup));
writeFileSync('../../public_html/assets/application-v2.0.0.css',readFileSync('../../public_html/assets/application-v2.0.0.css','utf8').replaceAll('/assets/','./'));
console.log('Frontend v2.0.0 et données initiales compilés dans public_html/assets et ramadan_cup_app/database.');

for(const file of [
  '../../public_html/assets/application-v1.6.2.js','../../public_html/assets/application-v1.6.2.css',
  '../../public_html/assets/application-v1.6.0.js','../../public_html/assets/application-v1.6.0.css',
  '../../public_html/assets/application.js','../../public_html/assets/application.css',
  '../../public_html/assets/application-v1.2.0.js','../../public_html/assets/application-v1.2.0.css',
  '../../public_html/assets/application-v1.4.0.js','../../public_html/assets/application-v1.4.0.css',
  '../../public_html/assets/application-v1.5.0.js','../../public_html/assets/application-v1.5.0.css'
])rmSync(file,{force:true});
