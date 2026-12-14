const {test,before,after}=require('node:test');
const assert=require('node:assert/strict'),request=require('supertest'),crypto=require('node:crypto');
let fixture,app,admin;
const oldImage='https://res.cloudinary.com/mikyaj-test/image/upload/original.webp';
const newImage='https://res.cloudinary.com/mikyaj-test/image/upload/replaced.webp';
before(async()=>{
 fixture=await require('./isolated-db.cjs').setup();app=require('../backend/app').createApp();
 admin={Authorization:'Bearer '+(await request(app).post('/api/admin/auth/login').send({email:'admin@example.test',password:'TestPassword123!'})).body.token};
 await fixture.db.query("INSERT INTO product_images(product_id,cloudinary_url,image_order,width,height,source_filename) VALUES(1,$1,1,240,240,'test.webp')",[oldImage]);
});
after(async()=>fixture?.close());
const checkout=items=>({idempotencyKey:crypto.randomUUID(),payment_method:'COD',items,customer:{name:'Receipt <customer>',phone:'66232231',address:{governorate:'Capital',area:'Kuwait City',block:'1',street:'Test',building:'10'}}});
test('order photos are purchase snapshots, shown on private receipts after catalog edits',async()=>{
 const body=checkout([{productId:1,qty:2}]);
 const response=await request(app).post('/api/checkout').send(body);assert.equal(response.status,201,JSON.stringify(response.body));
 const number=response.body.order.order_number,headers={'x-order-token':response.body.tracking_token};
 await fixture.db.query('UPDATE product_images SET cloudinary_url=$1 WHERE product_id=1',[newImage]);
 assert.equal((await request(app).post('/api/checkout').send(body)).status,201);
 const detail=await request(app).get('/api/store/orders/'+number).set(headers);assert.equal(detail.body.items[0].image_url,oldImage);
 assert.equal((await request(app).get('/api/store/orders/'+number+'/document')).status,404);
 assert.equal((await request(app).get('/api/store/orders/'+number+'/document').set('x-order-token','wrong')).status,404);
 for(const lang of ['en','ar']){
  const receipt=await request(app).get('/api/store/orders/'+number+'/document?lang='+lang).set(headers);
  assert.equal(receipt.status,200);assert.match(receipt.headers['cache-control'],/no-store/);
  assert.match(receipt.body.html,/class="receipt-item-image"/);assert.match(receipt.body.html,/original\.webp/);assert.doesNotMatch(receipt.body.html,/replaced\.webp/);
  assert.match(receipt.body.html,/Receipt &lt;customer&gt;/);assert.match(receipt.body.html,/data-print-document/);
 }
 const staff=await request(app).get('/api/admin/orders/'+number).set(admin);assert.equal(staff.body.items[0].image_url,oldImage);
 const list=await request(app).get('/api/admin/orders').set(admin);assert.equal(list.body.orders.find(o=>o.order_number===number).items[0].image_url,oldImage);
 assert.equal((await request(app).get('/api/manage/orders/'+number+'/document').set(admin)).status,200);
});
test('selected variant photo is retained and missing images keep readable receipt rows',async()=>{
 const variant=(await fixture.db.query("INSERT INTO product_variants(product_id,name_en,name_ar,color_hex,status,image_url) VALUES(2,'Pink','وردي','#ffc0cb','ACTIVE',$1) RETURNING id",[oldImage])).rows[0];
 await fixture.db.query('UPDATE products SET variants_enabled=true WHERE id=2');
 const created=await request(app).post('/api/checkout').send(checkout([{productId:2,variantId:Number(variant.id),qty:1},{productId:3,qty:1}]));assert.equal(created.status,201,JSON.stringify(created.body));
 await fixture.db.query('UPDATE product_variants SET image_url=$1 WHERE id=$2',[newImage,variant.id]);
 const receipt=await request(app).get('/api/store/orders/'+created.body.order.order_number+'/document').set('x-order-token',created.body.tracking_token);
 assert.match(receipt.body.html,/original\.webp/);assert.match(receipt.body.html,/Pink/);assert.match(receipt.body.html,/No product image/);assert.match(receipt.body.html,/Face cleanser/);
});
