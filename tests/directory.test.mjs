import test from 'node:test';
import {execFileSync} from 'node:child_process';
test('Static regional directory reflects the search and response catalogues',()=>{
  execFileSync(process.execPath,['scripts/build-directory.mjs','--check'],{cwd:new URL('../',import.meta.url)});
});
