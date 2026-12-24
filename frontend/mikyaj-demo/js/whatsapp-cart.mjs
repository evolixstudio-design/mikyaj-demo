const text=value=>String(value??'').replace(/[\r\n\t]+/g,' ').trim();
export function whatsappNumber(contact={}){return /^965[24569]\d{7}$/.test(contact.whatsapp||'')?contact.whatsapp:'96566232231'}
export function cartMessage(items,lang='en',reference=''){
 const ar=lang==='ar',label=(en,arabic)=>ar?arabic:en;
 if(!Array.isArray(items)||!items.length)throw new Error(label('Your bag is empty.','حقيبتك فارغة.'));
 const money=fils=>(fils/1000).toFixed(3)+' KWD';let subtotal=0;
 const lines=items.map((item,index)=>{
  const qty=Number(item.qty),price=Number(item.price),unit=Math.round(price*1000),slug=text(item.slug);
  if(item.unavailable||item.price===null||item.price===''||!Number.isFinite(price)||price<0||!slug||!Number.isInteger(qty)||qty<1||qty>99||!Number.isSafeInteger(unit)||unit<0||!Number.isSafeInteger(unit*qty))throw new Error(label('Please remove unavailable products and try again.','يرجى إزالة المنتجات غير المتوفرة والمحاولة مجدداً.'));
  const names=[text(item.name_en),text(item.name_ar)].filter((v,i,a)=>v&&a.indexOf(v)===i);
  if(!names.length)throw new Error(label('A product name is missing. Please refresh your bag.','اسم أحد المنتجات مفقود. يرجى تحديث الحقيبة.'));
  const variants=[text(item.variant_name_en),text(item.variant_name_ar)].filter((v,i,a)=>v&&a.indexOf(v)===i);
  if(item.variantId&&!variants.length)throw new Error(label('Please choose the product option again.','يرجى اختيار نوع المنتج مجدداً.'));
  const amount=unit*qty;subtotal+=amount;
  return [`${index+1}. ${names.join(' / ')}`,item.variantId?`${label('Option','الخيار')}: ${variants.join(' / ')}`:'',`${label('Quantity','الكمية')}: ${qty}`,`${label('Unit price','سعر الوحدة')}: ${money(unit)}`,`${label('Item total','مجموع المنتج')}: ${money(amount)}`,`https://mikyajkw.com/${ar?'ar':'en'}/products/${encodeURIComponent(slug)}`].filter(Boolean).join('\n');
 });
 if(!Number.isSafeInteger(subtotal))throw new Error(label('Please check the quantities in your bag.','يرجى التحقق من الكميات في الحقيبة.'));
 return [...(reference?[label('Mikyaj order reference','مرجع طلب مكياج')+' · '+reference]:[]),label('Hello Mikyaj Kuwait, I would like to order:','مرحباً مكياج الكويت، أرغب بطلب المنتجات التالية:'),...lines,`${label('Products subtotal','المجموع الفرعي للمنتجات')}: ${money(subtotal)}`,label('Please confirm availability, delivery and the final total, then share the payment link.','يرجى تأكيد التوفر والتوصيل والإجمالي النهائي، ثم إرسال رابط الدفع.')].join('\n\n');
}
export function cartWhatsApp(items,contact={},lang='en',reference=''){
 const message=cartMessage(items,lang,reference),number=whatsappNumber(contact);
 return {message,number,href:`https://wa.me/${number}?text=${encodeURIComponent(message)}`};
}
