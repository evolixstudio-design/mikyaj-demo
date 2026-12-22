const router=require('express').Router();
const crypto=require('node:crypto');
const db=require('../db');
const {getSettings}=require('../services/commerce-settings');
const {quote,normalizeItems,phone,address,fail}=require('../services/commerce-quote');
const gateway=require('../services/myfatoorah');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
function trackingToken(order,key){const secret=process.env.ORDER_TRACKING_SECRET||process.env.ADMIN_JWT_SECRET;if(!secret)throw new Error('Order tracking is not configured');return crypto.createHmac('sha256',secret).update(order+':'+key).digest('hex');}
router.post('/',require('../middleware/rate-limit')(15,60000),async(req,res,next)=>{
 let client;let order,paymentId,token;
 try{
 res.set('Cache-Control','no-store');if(require('../../config/storefront-state.cjs').maintenance)return res.status(503).set('Retry-After','86400').json({error:'The store is under maintenance. Please check back after 2–3 working days.',code:'STORE_MAINTENANCE'});if(require('../../config/storefront-state.cjs').whatsappCheckout)return res.status(409).json({error:'Continue from your cart on WhatsApp to confirm your order.',code:'WHATSAPP_CHECKOUT'});const b=req.body;
 if(typeof b.idempotencyKey!=='string'||!/^[a-zA-Z0-9-]{20,100}$/.test(b.idempotencyKey))fail('Invalid checkout key.');
 const checkoutSettings=await getSettings('checkout');
 if(checkoutSettings.guest_enabled===false&&!req.customer)fail('Please sign in before checkout.',401);
 const customer=b.customer||{},name=String(customer.name||'').trim().slice(0,150);if(!name)fail('Your name is required.');
 const customerPhone=phone(customer.phone),deliveryAddress=address(customer.address);
 if(checkoutSettings.order_note_enabled===false)deliveryAddress.notes='';
 const email=String(customer.email||'').trim().toLowerCase();if(email&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))fail('Invalid email.');
 const items=normalizeItems(b.items),method=b.payment_method;
 const payments=await getSettings('payments');
 if(method==='COD'){if(!payments.cod_enabled)fail('Cash on delivery is unavailable.',409);}
 else if(method!=='MYFATOORAH'||!payments.enabled||payments.provider!=='myfatoorah')fail('This payment method is not connected.',409);
 const fingerprint=sha(JSON.stringify({items,name,phone:customerPhone,address:deliveryAddress,email,method,code:String(b.discount_code||'').trim().toUpperCase(),customer_id:req.customer?.id||null}));
 client=await db.pool.connect();await client.query('BEGIN');
 await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[b.idempotencyKey]);
 order=(await client.query('SELECT * FROM orders WHERE idempotency_key=$1 FOR UPDATE',[b.idempotencyKey])).rows[0];
 if(order&&order.checkout_fingerprint!==fingerprint)fail('Your bag or details changed. Refresh checkout and try again.',409);
 if(!order){
 await client.query('SELECT id FROM products WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE',[items.map(i=>i.productId)]);
 const totals=await quote(items,client,deliveryAddress.area,{code:b.discount_code,customer_key:require('../services/discounts').customerKey(req.customer?.id,customerPhone),lock:true});if(!totals.delivery_available)fail('Delivery to this area needs confirmation. Please contact the store or choose a configured area.',409);
 let number;do{number=String((await client.query('UPDATE order_reference_counter SET value=value+1 WHERE id=1 RETURNING value')).rows[0].value).padStart(4,'0')}while((await client.query('SELECT id FROM orders WHERE order_number=$1',[number])).rows.length);token=trackingToken(number,b.idempotencyKey);
 order=(await client.query('INSERT INTO orders(order_number,customer_name,customer_phone,customer_address,customer_email,total_amount,subtotal,delivery_fee,status,payment_method,idempotency_key,customer_id,tracking_token_hash,checkout_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *',[number,name,customerPhone,JSON.stringify(deliveryAddress),email||null,totals.total,totals.subtotal,totals.delivery_fee,method==='COD'?'CONFIRMED':'PENDING_PAYMENT',method,b.idempotencyKey,req.customer?.id||null,sha(token),fingerprint])).rows[0];
 await client.query('UPDATE orders SET inventory_reserved=true,discount_amount=$2,discount_details=$3,tax_amount=$4,tax_details=$5 WHERE id=$1',[order.id,totals.discount_amount,JSON.stringify(totals.discounts),totals.tax_amount,JSON.stringify(totals.tax_details)]);
 for(const discount of totals.discounts)await client.query('INSERT INTO discount_redemptions(discount_id,order_id,customer_key,amount) VALUES($1,$2,$3,$4)',[discount.id,order.id,require('../services/discounts').customerKey(req.customer?.id,customerPhone),discount.amount]);
 const delivery=await getSettings('delivery',client);await client.query("UPDATE orders SET delivery_estimated_from=NOW()+($2*INTERVAL '1 day'),delivery_estimated_to=NOW()+($3*INTERVAL '1 day') WHERE id=$1",[order.id,delivery.estimate_min_days,delivery.estimate_max_days]);
 if(req.customer&&b.save_address===true){const exists=await client.query('SELECT id FROM customer_addresses WHERE customer_id=$1 AND area=$2 AND block=$3 AND street=$4 AND building=$5 AND apartment=$6',[req.customer.id,deliveryAddress.area,deliveryAddress.block,deliveryAddress.street,deliveryAddress.building,deliveryAddress.apartment]);if(!exists.rows.length)await client.query('INSERT INTO customer_addresses(customer_id,label,governorate,area,block,street,building,floor,apartment,notes,postal_code) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[req.customer.id,'Checkout',...['governorate','area','block','street','building','floor','apartment','notes','postal_code'].map(k=>deliveryAddress[k])]);}
 for(const item of totals.items){const table=item.variantId?'product_variants':'products';const reservation=await client.query(`UPDATE ${table} SET inventory_quantity=inventory_quantity-$1,stock_status=CASE WHEN inventory_quantity-$1=0 THEN 'OUT_OF_STOCK' ELSE stock_status END WHERE id=$2 AND inventory_quantity IS NOT NULL RETURNING id`,[item.qty,item.variantId||item.productId]);await client.query('INSERT INTO order_items(order_id,product_id,quantity,price_at_purchase,product_name_ar,product_name_en,inventory_reserved_quantity,variant_id,variant_name_en,variant_name_ar,product_image_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[order.id,item.productId,item.qty,item.price,item.name_ar,item.name_en,reservation.rows.length?item.qty:0,item.variantId||null,item.variant_name_en||null,item.variant_name_ar||null,item.image||null]);}
 await client.query('INSERT INTO order_status_history(order_id,new_status,reason) VALUES($1,$2,$3)',[order.id,order.status,method==='COD'?'Cash on delivery order received':'Awaiting verified payment']);
 await require('../services/order-alerts').enqueue(order.id,'RECEIVED',client);
 // Attribution is optional: an analytics failure must never reject a valid order.
 await client.query('SAVEPOINT analytics_order');try{if(b.analytics_excluded!==true)await require('../services/traffic-tracking').recordOrder(req,order,client);await client.query('RELEASE SAVEPOINT analytics_order')}catch(error){await client.query('ROLLBACK TO SAVEPOINT analytics_order');await client.query('RELEASE SAVEPOINT analytics_order');console.error('Order analytics unavailable:',error.code||error.name)}
 }
 token=token||trackingToken(order.order_number,b.idempotencyKey);
 const response={success:true,order:{order_number:order.order_number,status:order.status,total_amount:order.total_amount},tracking_token:token};
 if(method==='COD'){await client.query('COMMIT');return res.status(201).json({...response,payment:{status:'UNPAID',method:'COD'}});}
 if(order.status!=='PENDING_PAYMENT'){await client.query('COMMIT');return res.json({...response,payment:{status:order.status==='CANCELLED'?'CANCELLED':'SUCCESS'}});}
 const pending=(await client.query("SELECT * FROM payments WHERE order_id=$1 AND status='PENDING' ORDER BY id DESC LIMIT 1",[order.id])).rows[0];
 if(pending){if(pending.raw_reference){await client.query('COMMIT');return res.json({...response,payment:{status:'PENDING',redirect_url:pending.raw_reference}});}fail('A payment attempt is still being checked. Please wait before trying again.',409);}
 paymentId=(await client.query("INSERT INTO payments(order_id,provider,status,amount,currency) VALUES($1,'MYFATOORAH','PENDING',$2,'KWD') RETURNING id",[order.id,order.total_amount])).rows[0].id;
 await client.query('COMMIT');client.release();client=null;
 try{
 const data=await gateway.initiatePayment({invoiceAmount:order.total_amount,orderId:order.order_number,customerName:name,customerPhone,customerEmail:email});
 const redirect=new URL(data.InvoiceURL);if(redirect.protocol!=='https:')throw new Error('Invalid payment URL');
 await db.query('UPDATE payments SET provider_invoice_id=$1,raw_reference=$2 WHERE id=$3',[String(data.InvoiceId),redirect.href,paymentId]);
 res.status(201).json({...response,payment:{status:'PENDING',redirect_url:redirect.href}});
 }catch(e){
 // Unknown network outcomes remain pending to prevent duplicate remote invoices.
 if(e.definitive)await db.query("UPDATE payments SET status='FAILED',updated_at=NOW() WHERE id=$1",[paymentId]);
 res.status(502).json({error:'Your order is saved. Payment could not be confirmed; check the order before retrying.',order:response.order,tracking_token:token});
 }
 }catch(e){if(client)await client.query('ROLLBACK');next(e)}finally{if(client)client.release()}
});
module.exports=router;
