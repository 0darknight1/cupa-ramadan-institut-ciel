import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
await build({entryPoints:['tests/client-security.test.ts','tests/events.test.tsx','tests/account-navigation.test.tsx','tests/push-controls.test.tsx','tests/design.test.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',outExtension:{'.js':'.mjs'},outdir:'.test-output',jsx:'automatic'});
const r=spawnSync(process.execPath,['--test','.test-output/client-security.test.mjs','.test-output/events.test.mjs','.test-output/account-navigation.test.mjs','.test-output/push-controls.test.mjs','.test-output/design.test.mjs','tests/push-service-worker.mjs'],{stdio:'inherit'});process.exit(r.status??1);
