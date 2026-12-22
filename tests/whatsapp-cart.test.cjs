const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),request=require('supertest');
let fixture,app,cart,worker;
const state=require('../config/storefront-state.cjs');
before(async()=>{
 fixture=await require('./isolated-db.cjs').setup();
 Object.assign(state,{maintenance:false,cashOnDelivery:false,whatsappCheckout:true});
 app=require('../backend/app').createApp();cart=await import('../frontend/mikyaj-demo/js/whatsapp-cart.mjs');worker=(await import('../cloudflare/worker.mjs')).default;
});
after(async()=>fixture?.close());
const sample=()=>[{productId:1,slug:'rose-lipstick',name_en:'Rose & Berry + Lipstick',name_ar:'أحمر شفاه',qty:3,price:1.89},{productId:2,slug:'intimate-wash',name_en:'Intimate wash',name_ar:'غسول',variantId:9,variant_name_en:'Chamomile & Lavender',variant_name_ar:'البابونج واللافندر',qty:2,price:0.999}];
test('WhatsApp request preserves every item, option, quantity and canonical link in both languages',()=>{
 for(const lang of ['en','ar']){
  const value=cart.cartWhatsApp(sample(),{whatsapp:'96566232231'},lang),link=new URL(value.href);
  assert.equal(link.origin,'https://wa.me');assert.equal(link.pathname,'/96566232231');assert.equal(link.searchParams.get('text'),value.message);
  for(const expected of ['Rose & Berry + Lipstick','أحمر شفاه','Chamomile & Lavender','البابونج واللافندر','5.670 KWD','1.998 KWD','7.668 KWD',`https://mikyajkw.com/${lang}/products/rose-lipstick`,`https://mikyajkw.com/${lang}/products/intimate-wash`])assert(value.message.includes(expected),expected);
 }
 assert.equal(cart.whatsappNumber({whatsapp:'javascript:alert(1)'}),'96566232231');
 assert.equal(cart.whatsappNumber({whatsapp:'96569999999'}),'96569999999');
});
test('fils arithmetic, repeated product variants and long requests do not lose details',()=>{
 const items=[{...sample()[0],qty:3,price:0.1,variantId:1,variant_name_en:'Rose'},{...sample()[0],qty:1,price:0.2,variantId:2,variant_name_en:'Berry'}];
 const result=cart.cartMessage(items);assert.match(result,/0\.500 KWD/);assert.match(result,/Option: Rose/);assert.match(result,/Option: Berry/);
 const large=cart.cartWhatsApp(Array.from({length:99},(_,i)=>({...sample()[0],productId:i+1,slug:'product-'+i,name_en:'Product '+i})));assert(large.href.length>8000);assert.match(large.message,/Product 98/);
});
test('empty bags, unavailable items and invalid prices or quantities cannot produce an order request',()=>{
 assert.throws(()=>cart.cartMessage([]));
 for(const change of [{unavailable:true},{slug:''},{qty:0},{qty:100},{qty:1.5},{price:null},{price:''},{price:undefined},{price:Infinity},{price:-0.0001},{variantId:8}])assert.throws(()=>cart.cartMessage([{...sample()[0],...change}]));
});
test('request checkout requires neither online payment nor sign-in and creates no website order',async()=>{
 const config=(await request(app).get('/api/store/config')).body;
 assert.equal(config.checkout.channel,'whatsapp');assert.equal(config.payments.cod_enabled,false);assert.equal(config.payments.online_enabled,false);
 const before=(await fixture.db.query('SELECT COUNT(*)::int AS count FROM orders')).rows[0].count;
 const stale=await request(app).post('/api/checkout').send({payment_method:'COD'});assert.equal(stale.status,409);assert.equal(stale.body.code,'WHATSAPP_CHECKOUT');
 assert.equal((await fixture.db.query('SELECT COUNT(*)::int AS count FROM orders')).rows[0].count,before);
 assert.equal((await request(app).get('/api/health')).status,200);assert.equal((await request(app).get('/admin/login.html')).status,200);
 const home=await request(app).get('/en/');assert.equal(home.status,200);assert.doesNotMatch(home.text,/Cash on delivery|الدفع عند الاستلام/i);
});
test('Cloudflare rejects stale website checkouts before reaching the backend',async()=>{
 const r=await worker.fetch(new Request('https://mikyajkw.com/api/checkout/',{method:'POST',body:'{}'}),{});
 assert.equal(r.status,409);assert.equal((await r.json()).code,'WHATSAPP_CHECKOUT');assert.equal(r.headers.get('cache-control'),'no-store');
});
