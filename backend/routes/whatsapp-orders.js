const {Router}=require('express');
const {randomInt,createHash}=require('node:crypto');
const db=require('../db');
const {normalizeItems,quote,phone,fail}=require('../services/commerce-quote');
const {nextNumber,fillOrder}=require('../services/order-lines');
const {getSettings,audit}=require('../services/commerce-settings');
const store=require('../../config/storefront-state.cjs');
const publicRoutes=Router(), adminRoutes=Router();
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const generate=()=> 'MK-'+Array.from({length:8},()=>alphabet[randomInt(alphabet.length)]).join('');
function parse(value){
 const code=String(value||'').trim().toUpperCase().replace(/[\s-]/g,'').replace(/^MK(?=.{8}$)/,'');
 if(code.length!==8||[...code].some(c=>!alphabet.includes(c)))fail('Enter the reference from the WhatsApp message, such as MK-7G4H5J9K.');
 return 'MK-'+code;
}
// A request contains the product selection and quoted unit prices only. It is not a sale.
publicRoutes.post('/whatsapp-requests',require('../middleware/rate-limit')(30,60000),wrap(async(req,res)=>{
 if(store.maintenance||!store.whatsappCheckout)fail('WhatsApp checkout is unavailable.',409);
 const {key,items}=req.body||{};
 if(typeof key!=='string'||!(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)))fail('Invalid request key.');
 if(!Array.isArray(items)||items.some(i=>!i||typeof i!=='object'))fail('Invalid bag.');
 const cart=normalizeItems(items);
 const current=await quote(cart,db);
 const snapshot=current.items.map(({productId,variantId,qty,price})=>({productId,variantId:variantId||null,qty,price}));
 if(snapshot.length!==items.length||snapshot.some(line=>!items.some(i=>i.productId===line.productId&&(i.variantId??null)===line.variantId&&i.qty===line.qty&&Number(i.price)===Number(line.price))))fail('Prices changed. Refresh your bag and try again.',409);
 const {rows}=await db.query(`INSERT INTO whatsapp_requests(reference,request_key,items) VALUES($1,$2,$3)
 ON CONFLICT(request_key) DO UPDATE SET request_key=EXCLUDED.request_key
 WHERE whatsapp_requests.items=EXCLUDED.items RETURNING reference,order_id`,[generate(),key,JSON.stringify(snapshot)]);
 if(!rows.length)fail('Your bag changed. Refresh and try again.',409);
 res.json({reference:rows[0].reference,recorded:!!rows[0].order_id});
}));

// Mounted under the existing authenticated /manage/orders permission.
adminRoutes.get('/orders/whatsapp',wrap(async(req,res)=>{
 const {rows}=await db.query(`SELECT count(*)::int AS requests,count(o.id) FILTER(WHERE o.status NOT IN ('CANCELLED','RETURNED'))::int AS recorded,
 count(o.id) FILTER(WHERE o.status='DELIVERED')::int AS delivered
 FROM whatsapp_requests w LEFT JOIN orders o ON o.id=w.order_id WHERE w.created_at>=NOW()-INTERVAL '30 days'`);
 res.json(rows[0]);
}));
async function find(client,ref,lock=false){
 // Read the joined order in a fresh statement after any competing save commits.
 if(lock)await client.query('SELECT reference FROM whatsapp_requests WHERE reference=$1 FOR UPDATE',[ref]);
 const {rows}=await client.query('SELECT w.reference,w.items,w.created_at,o.order_number,o.status FROM whatsapp_requests w LEFT JOIN orders o ON o.id=w.order_id WHERE w.reference=$1',[ref]);
 if(!rows.length)fail('Reference not found. Check the code in the customer’s message.',404);
 return rows[0];
}
const existing=({order_number,status,reference})=>({reference,order_number,status,already_recorded:true});
function revision(q){
 return createHash('sha256').update(JSON.stringify([q.items.map(i=>[i.productId,i.variantId,i.qty,i.price]),q.delivery_fee,q.tax_amount,q.discounts,q.total])).digest('hex');
}
async function preview(req,res){
 const row=await find(db,parse(req.params.ref));
 if(row.order_number)return res.json(existing(row));
 const contact=req.method==='POST'?phone(req.body.phone):null;
 const q=await quote(row.items,db,contact?req.body.area:'',{customer_key:contact?require('../services/discounts').customerKey(null,contact):null});
 const {areas}=await getSettings('delivery');
 res.json({reference:row.reference,created_at:row.created_at,quote:q,revision:revision(q),
  prices_changed:q.items.some((item,index)=>item.price!==row.items[index].price),
  areas:areas.map(a=>[a.name_en,a.name_ar])});
}
adminRoutes.get('/orders/whatsapp/:ref',wrap(preview));
adminRoutes.post('/orders/whatsapp/:ref/preview',wrap(preview));
adminRoutes.post('/orders/whatsapp/:ref',wrap(async(req,res)=>{
 const reference=parse(req.params.ref), b=req.body||{};
 const client=await db.pool.connect();
 try{
  await client.query('BEGIN');
  const row=await find(client,reference,true);
  if(row.order_number){await client.query('COMMIT');return res.json(existing(row));}
  if(!['CONFIRMED','DELIVERED'].includes(b.status))fail('Choose an order status.');
  if(b.status==='DELIVERED'&&b.handed_over!==true)fail('Confirm that the customer received the order.');
  const name=String(b.name||'').trim(), customerPhone=phone(b.phone);
  if(!name||name.length>150)fail('Enter the customer name.');
  const delivery=await getSettings('delivery',client);
  const area=delivery.areas.find(a=>require('../services/delivery-directory').match(a,b.area));
  if(!area)fail('Select a delivery area.');
  const notes=String(b.address||'').trim();
  if(notes.length>500)fail('Use up to 500 characters for the address.');
  const address={area:area.name_en,governorate:area.governorate||'',notes};
  const customerKey=require('../services/discounts').customerKey(null,customerPhone);
  await client.query('SELECT id FROM products WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE',[row.items.map(i=>i.productId)]);
  const totals=await quote(row.items,client,area.name_en,{lock:true,customer_key:customerKey});
  if(!totals.delivery_available||revision(totals)!==b.revision)fail('The order total changed. Review the reference again before saving.',409);
  const number=await nextNumber(client);
  const order=(await client.query(`INSERT INTO orders(order_number,customer_name,customer_phone,customer_address,total_amount,subtotal,delivery_fee,status,payment_method)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,'WHATSAPP') RETURNING id,order_number,status`,
    [number,name,customerPhone,JSON.stringify(address),totals.total,totals.subtotal,totals.delivery_fee,b.status])).rows[0];
  await fillOrder(client,order,totals,customerKey);
  await client.query('UPDATE whatsapp_requests SET order_id=$1,recorded_at=NOW(),recorded_by=$2 WHERE reference=$3',[order.id,req.admin.id,reference]);
  await client.query('INSERT INTO order_status_history(order_id,new_status,reason,changed_by_admin_id) VALUES($1,$2,$3,$4)',[order.id,order.status,'WhatsApp '+reference,req.admin.id]);
  await audit(req.admin.id,'order.whatsapp',number,{reference,status:b.status},client);
  if(order.status==='CONFIRMED')await require('../services/order-alerts').enqueue(order.id,'RECEIVED',client);
  await client.query('COMMIT');
  res.status(201).json({reference,order_number:number,status:b.status,already_recorded:false});
 }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}));
module.exports={publicRoutes,adminRoutes};
