const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),request=require('supertest'),fs=require('node:fs');
const state=require('../config/storefront-state.cjs');
let fixture,app,worker;
before(async()=>{fixture=await require('./isolated-db.cjs').setup();Object.assign(state,{maintenance:true,cashOnDelivery:false});app=require('../backend/app').createApp();worker=(await import('../cloudflare/worker.mjs')).default;});
after(async()=>fixture?.close());
test('maintenance replaces all storefront entry points but leaves admin and existing order APIs available',async()=>{
 for(const route of ['/','/en/','/ar/','/shop.html','/en/products/rose-lipstick','/checkout.html','/cart.html','/home-en.html','/maintenance.html']){
  const r=await request(app).get(route);assert.equal(r.status,503,route);assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.headers['retry-after'],'86400');assert.match(r.text,/2–3 working days/);assert.match(r.text,/يومين إلى ثلاثة أيام عمل/);assert.doesNotMatch(r.text,/Cash on delivery|الدفع عند الاستلام/i);
 }
 assert.equal((await request(app).get('/en/?lang=ar')).headers['content-language'],'ar');
 assert.equal((await request(app).get('/ar/?lang=en')).headers['content-language'],'en');
 assert.equal((await request(app).get('/admin/login.html')).status,200);
 assert.equal((await request(app).get('/api/health')).status,200);
 assert.equal((await request(app).get('/api/manage/session')).status,401);
 assert.equal((await request(app).get('/api/store/orders/missing')).status,404);
 assert.equal((await request(app).get('/assets/images/maintenance-workers.svg')).status,200);
 const head=await request(app).head('/en/');assert.equal(head.status,503);assert.equal(head.text,undefined);
});
test('checkout rejects new orders during maintenance, and COD stays disabled after reopening',async()=>{
 const before=(await fixture.db.query('SELECT COUNT(*)::int total FROM orders')).rows[0].total;
 const r=await request(app).post('/api/checkout').send({payment_method:'COD'});assert.equal(r.status,503);assert.equal(r.body.code,'STORE_MAINTENANCE');
 assert.equal((await fixture.db.query('SELECT COUNT(*)::int total FROM orders')).rows[0].total,before);
 const config=(await request(app).get('/api/store/config')).body;assert.equal(config.payments.cod_enabled,false);
 state.maintenance=false;
 assert.equal((await request(app).get('/api/store/config')).body.payments.cod_enabled,false);
 const body={idempotencyKey:require('crypto').randomUUID(),payment_method:'COD',items:[{productId:1,qty:1}],customer:{name:'Test',phone:'66232231',address:{governorate:'Capital',area:'Kuwait City',block:'1',street:'Test',building:'10'}}};
 assert.equal((await request(app).post('/api/checkout').send(body)).status,409);
 const home=await request(app).get('/en/');assert.doesNotMatch(home.text,/Cash on delivery|الدفع عند الاستلام/i);state.maintenance=true;
});
test('saved hero banner descriptions cannot reintroduce COD promotions',async()=>{
 const published={placement:'hero',priority:0,seo_description_en:'Shop at Mikyaj. Cash on delivery. Free Kuwait delivery on orders of 10 KWD or more.',seo_description_ar:'تسوقي من مكياج الكويت. الدفع عند الاستلام وتوصيل مجاني للطلبات بقيمة 10 د.ك أو أكثر.'};
 await require('../backend/services/commerce-settings').setSettings('banners',{revision:1,items:[{id:'maintenance-test',published}]});
 const [banner]=await require('../backend/services/storefront-banners').publicBanners();
 assert.equal(banner.seo_description_en,'Shop at Mikyaj. Free Kuwait delivery on orders of 10 KWD or more.');
 assert.equal(banner.seo_description_ar,'تسوقي من مكياج الكويت. توصيل مجاني للطلبات بقيمة 10 د.ك أو أكثر.');
 const saved=await require('../backend/services/storefront-banners').state();assert.deepEqual(saved.items[0].published,published);
});
test('Cloudflare also blocks stale checkout pages and raw HTML without forwarding to the origin',async()=>{
 const template=fs.readFileSync('frontend/mikyaj-demo/maintenance.html','utf8');
 const env={ASSETS:{fetch:async input=>new Response(new URL(input.url||input).pathname==='/maintenance.html'?template:'asset')}};
 for(const path of ['/','/en/','/account.html','/checkout-result.html','/home-en.html','/en/products/example']){
  const r=await worker.fetch(new Request('https://mikyajkw.com'+path),env);assert.equal(r.status,503,path);assert.match(await r.text(),/maintenance-workers.mp4/);
 }
 const en=await worker.fetch(new Request('https://mikyajkw.com/en/'),env);assert.equal(en.headers.get('Content-Language'),'en');assert.match(await en.text(),/<html lang="en"/);
 const ar=await worker.fetch(new Request('https://mikyajkw.com/?lang=ar'),env);assert.equal(ar.headers.get('Content-Language'),'ar');
 const switched=await worker.fetch(new Request('https://mikyajkw.com/en/?lang=ar'),env);assert.equal(switched.headers.get('Content-Language'),'ar');
 const checkout=await worker.fetch(new Request('https://mikyajkw.com/api/checkout/',{method:'POST',body:'{}'}),env);assert.equal(checkout.status,503);
 assert.equal((await worker.fetch(new Request('https://mikyajkw.com/admin/login.html'),env)).status,200);
 assert.equal((await worker.fetch(new Request('https://mikyajkw.com/assets/images/maintenance-workers.mp4'),env)).status,200);
 assert.equal(JSON.parse(fs.readFileSync('wrangler.jsonc','utf8')).assets.run_worker_first,true);
});
