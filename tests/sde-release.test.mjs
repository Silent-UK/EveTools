import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../lib/catalog.mjs';
import {workbenchItem} from '../lib/fitting-workbench.mjs';
import dogma from '../lib/fitting-dogma.json' with {type:'json'};

test('packaged CCP catalogue matches fitting build and resolves Synchronizer rigs',()=>{
 const cat=catalog();
 try {
  assert.ok(dogma.version.generated.includes(String(cat.release.buildNumber)));
  assert.equal(cat.named('Medium Imperial Navy Synchronizer'),96131);
  assert.equal(workbenchItem(96131,cat).section,'Rigs');
  assert.ok(cat.fittingSearch('Imperial Navy Synchronizer','rigs').some(r=>r.id===96131));
  assert.equal(cat.piRecipes().length,cat.release.counts.schematics);
 } finally {cat.close();}
});
