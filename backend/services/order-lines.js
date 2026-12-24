const {getSettings}=require('./commerce-settings');
async function nextNumber(client){
 let number;do{number=String((await client.query('UPDATE order_reference_counter SET value=value+1 WHERE id=1 RETURNING value')).rows[0].value).padStart(4,'0')}while((await client.query('SELECT id FROM orders WHERE order_number=$1',[number])).rows.length);
 return number;
}
async function fillOrder(client,order,totals,customerKey){
 await client.query('UPDATE orders SET inventory_reserved=true,discount_amount=$2,discount_details=$3,tax_amount=$4,tax_details=$5 WHERE id=$1',[order.id,totals.discount_amount,JSON.stringify(totals.discounts),totals.tax_amount,JSON.stringify(totals.tax_details)]);
 for(const discount of totals.discounts)await client.query('INSERT INTO discount_redemptions(discount_id,order_id,customer_key,amount) VALUES($1,$2,$3,$4)',[discount.id,order.id,customerKey,discount.amount]);
 if(order.status!=='DELIVERED'){
 const delivery=await getSettings('delivery',client);await client.query("UPDATE orders SET delivery_estimated_from=NOW()+($2*INTERVAL '1 day'),delivery_estimated_to=NOW()+($3*INTERVAL '1 day') WHERE id=$1",[order.id,delivery.estimate_min_days,delivery.estimate_max_days]);
 }
 for(const item of totals.items){const table=item.variantId?'product_variants':'products';const reservation=await client.query(`UPDATE ${table} SET inventory_quantity=inventory_quantity-$1,stock_status=CASE WHEN inventory_quantity-$1=0 THEN 'OUT_OF_STOCK' ELSE stock_status END WHERE id=$2 AND inventory_quantity IS NOT NULL RETURNING id`,[item.qty,item.variantId||item.productId]);await client.query('INSERT INTO order_items(order_id,product_id,quantity,price_at_purchase,product_name_ar,product_name_en,inventory_reserved_quantity,variant_id,variant_name_en,variant_name_ar,product_image_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[order.id,item.productId,item.qty,item.price,item.name_ar,item.name_en,reservation.rows.length?item.qty:0,item.variantId||null,item.variant_name_en||null,item.variant_name_ar||null,item.image||null]);}
}
module.exports={nextNumber,fillOrder};
