const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function options(env){let result;vm.runInNewContext(fs.readFileSync('backend/db.js','utf8'),{process:{env},URL,console,module:{exports:{}},require:name=>{assert.equal(name,'pg');return {Pool:class {constructor(value){result=value}on(){}query(){} }}}});return result;}
test('Aiven connections validate the provider CA and reserve connections below the free tier limit',()=>{
 const c=options({DATABASE_URL:'postgres://test:example@database.example:1234/defaultdb?sslmode=require',DATABASE_SSL_CA:'test-ca\\nsecond-line'});
 assert.equal(c.max,5);assert.equal(c.connectionTimeoutMillis,10000);assert.equal(c.ssl.rejectUnauthorized,true);assert.equal(c.ssl.ca,'test-ca\nsecond-line');assert.equal(new URL(c.connectionString).searchParams.has('sslmode'),false);
});
test('existing connections and pooled URL precedence remain supported without a custom CA',()=>{
 const pooled='postgres://test:example@pool.example/defaultdb?sslmode=verify-full',c=options({DATABASE_URL:'postgres://test:example@direct.example/defaultdb',DATABASE_URL_POOLED:pooled});
 assert.equal(c.connectionString,pooled);assert.equal(c.ssl,undefined);
});
