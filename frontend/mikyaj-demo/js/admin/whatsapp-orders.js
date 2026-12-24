import {$,esc,field,link,manage,money,select,textarea} from './core.js';
import {orderProducts} from './order-products.js';
const route='/orders/whatsapp';
export const whatsappPanel=`<section class="panel wa-panel">
 <h2>WhatsApp orders</h2>
 <p data-wa-counts></p>
 <form id="wa-find" class="button-row">
  ${field('Reference from the customer’s message','reference','','text','placeholder="MK-7G4H5J9K" required autocomplete="off" maxlength="40"')}
  <button class="button" type="submit">Review request</button>
 </form>
 <div role="alert" id="wa-error"></div><div id="wa-details"></div>
</section>`;

function products(q){
 return orderProducts(q.items.map(i=>({...i,product_id:i.productId,quantity:i.qty,product_name_en:i.name_en,
  product_name_ar:i.name_ar,product_slug:i.slug,product_live:true,image_url:i.image,price_at_purchase:i.price})),'both');
}
export async function bindWhatsAppOrders(){
 const find=$('#wa-find'),details=$('#wa-details'),message=$('#wa-error'),counts=$('[data-wa-counts]');
 const input=find.elements.reference;
 const already=d=>{
  if(!d.order_number)return false;
  details.innerHTML=`<p>${d.already_recorded?'Already recorded':'Saved'} · <a href="${link('orders',{order:d.order_number})}">Order #${esc(d.order_number)}</a> · ${esc(d.status.replaceAll('_',' '))}</p>`;
  return true;
 };
 let version=0;
 input.oninput=()=>{version++;details.replaceChildren();message.textContent=''};
 find.onsubmit=async event=>{
  event.preventDefault();
  const ticket=++version;
  const code=input.value.trim().toUpperCase().replace(/[\s-]/g,'');
  if(!/^(MK)?[2-9A-HJ-NP-Z]{8}$/.test(code)){
   message.textContent='Enter the reference from the WhatsApp message, such as MK-7G4H5J9K.';
   details.replaceChildren();return;
  }
  details.textContent='Looking up the request…';message.textContent='';
  try{
   const data=await manage(route+'/'+encodeURIComponent(code));
   if(ticket!==version||already(data))return;
   const path=route+'/'+data.reference;
   details.innerHTML=`<h3>${esc(data.reference)} · ${money(data.quote.subtotal)}</h3>
    <div data-wa-items>${products(data.quote)}</div>
    <p>Check quantities and options against the message. Payment is handled separately by the shop.</p>
    <form id="wa-customer" class="stack">
     <div class="field-row">${field('Customer name','name','','text','required maxlength="150" autocomplete="off"')}${field('Kuwait phone','phone','','tel','required autocomplete="off"')}</div>
     ${select('Delivery area','area',[['','Choose an area'],...data.areas.map(([en,ar])=>[en,en+' · '+ar])])}
     ${textarea('Delivery address or notes (optional)','address','','maxlength="500" rows="2"')}
     <button class="button secondary" type="submit">Check total</button>
    </form><div id="wa-total"></div><p role="alert" data-wa-error></p>`;
   const form=$('#wa-customer'),total=$('#wa-total'),warning=$('[data-wa-error]');
   form.elements.area.required=true;
   let review=0;
   form.oninput=()=>{review++;total.replaceChildren();warning.textContent=''};
   form.onsubmit=async e=>{
    e.preventDefault();
    const attempt=++review;
    const customer=Object.fromEntries(new FormData(form));
    warning.textContent='';total.textContent='Checking delivery and stock…';
    try{
     const reviewed=await manage(path+'/preview',{method:'POST',body:{area:customer.area,phone:customer.phone}});
     if(ticket!==version||attempt!==review||already(reviewed))return;
     const q=reviewed.quote;
     if(!q.delivery_available)throw Error('Delivery unavailable. Please check the area.');
     $('[data-wa-items]',details).innerHTML=products(q);
     total.innerHTML=`
      ${reviewed.prices_changed?'<p role="alert">Prices changed since the request. Confirm the new total with the customer.</p>':''}
      <p>Products ${money(q.subtotal)} · Delivery ${money(q.delivery_fee)}${Number(q.discount_amount)?' · Discount −'+money(q.discount_amount):''}${Number(q.tax_amount)?' · Tax '+money(q.tax_amount):''}</p>
      <h3>Total ${money(q.total)}</h3>
      <div class="button-row"><button type="button" class="button" data-wa-confirm>Confirm order</button>
      <button type="button" class="button secondary" data-wa-deliver>Record as delivered</button></div>
      <p data-wa-handover hidden>Has the customer already received these items? <button class="button" type="button" data-wa-received>Yes, record delivery</button></p>`;
     $('[data-wa-deliver]',total).onclick=()=>{$('[data-wa-handover]',total).hidden=false};
     const save=async status=>{
      const controls=[...details.querySelectorAll('button,select,textarea,input'),...find.elements];
      controls.forEach(el=>el.disabled=true);warning.textContent='';
      try{
       const saved=await manage(path,{method:'POST',body:{...customer,status,handed_over:status==='DELIVERED',revision:reviewed.revision}});
       if(already(saved))location.assign(link('orders',{order:saved.order_number}));
      }catch(error){warning.textContent=error.message;controls.forEach(el=>el.disabled=false)}
     };
     $('[data-wa-confirm]',total).onclick=()=>save('CONFIRMED');
     $('[data-wa-received]',total).onclick=()=>save('DELIVERED');
    }catch(error){if(attempt===review){total.replaceChildren();warning.textContent=error.message}}
   };
  }catch(error){if(ticket===version){message.textContent=error.message;details.replaceChildren()}}
 };
 try{
  const d=await manage(route);
  counts.textContent=`Last 30 days · Requests prepared ${d.requests} · Orders recorded ${d.recorded} · Delivered ${d.delivered}. Requests include unsent messages.`;
 }catch{counts.textContent='Request summary unavailable. You can still look up a reference.'}
}
