import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyEnvironment} from '../src/config/environment.js';
test('V5 QA host is DEV for direct Luna links and UTM links',()=>{
 const x=classifyEnvironment('wspv5qa3a5e8018.z29.web.core.windows.net','#/saksh','?utm_source=chatgpt.com');
 assert.equal(x.label,'QA / DEV · NOT PROD');assert.equal(x.production,false);assert.equal(x.qa,true);assert.equal(x.demoEntry,false);
});
test('demo is a login mode and retains deployment identity',()=>{
 const x=classifyEnvironment('wspv5qa3a5e8018.z29.web.core.windows.net','#/login?mode=demo');
 assert.equal(x.qa,true);assert.equal(x.demoEntry,true);
});
test('production host wins even when the badge is configured DEV',()=>{
 const x=classifyEnvironment('wineshoppos.z29.web.core.windows.net','#/login?mode=demo','','QA / DEV');
 assert.equal(x.production,true);assert.equal(x.qa,false);assert.equal(x.label,'PRODUCTION');assert.equal(x.demoEntry,true);
});
test('unrecognized host is never mislabeled production or DEV',()=>assert.equal(classifyEnvironment('example.invalid').label,'UNKNOWN ENVIRONMENT'));
