import {$,api,dialog,esc,lang,safeRead,t,toast} from './ui.js';
import {cartWhatsApp} from './whatsapp-cart.mjs';

const storage='mikyaj_whatsapp_request';
export function bindWhatsApp(bag,contact){
 const open=$('#cart-whatsapp'),copy=$('#copy-cart-request'),note=$('#request-note');
 if(!open)return;
 const items=bag.map(({productId,variantId,qty,price})=>({productId,variantId,qty,price}));
 const fingerprint=JSON.stringify(items);
 let state=safeRead(storage,null);
 if(state?.fingerprint!==fingerprint)state=null;
 const save=()=>localStorage.setItem(storage,JSON.stringify(state));
 function showCode(){
  if(!state?.reference)return;
  note.innerHTML=`<strong>${t('WhatsApp reference','مرجع واتساب')} <bdi dir="ltr">${esc(state.reference)}</bdi></strong>
  <br>${t('Keep this code in your message. Only the shop can confirm the order.','احتفظي بهذا الرمز في الرسالة. يؤكد المتجر الطلب بعد استلامها.')}`;
 }
 showCode();
 function manual(request){
  const d=dialog(t('Your WhatsApp order request','تفاصيل طلبك عبر واتساب'),`<label class="field">${t('Copy this message, then paste it into WhatsApp.','انسخي هذه الرسالة ثم الصقيها في واتساب.')}<textarea readonly rows="12" dir="auto">${esc(request.message)}</textarea></label><a class="button" href="https://wa.me/${request.number}" target="_blank" rel="noopener">${t('Open WhatsApp','فتح واتساب')}</a>`);
  $('textarea',d).select();
 }
 async function start(clipboard){
  if(open.disabled)return;
  open.disabled=copy.disabled=true;
  note.textContent=t('Preparing your reference…','جارٍ تجهيز مرجع الطلب…');
  try {
   if(!state){state={fingerprint,key:crypto.randomUUID()};save()}
   const data=await api('/store/whatsapp-requests',{method:'POST',body:{key:state.key,items}});
   if(!open.isConnected)return;
   state.reference=data.reference;save();showCode();
   if(data.recorded){
    note.innerHTML=`${t('The shop already recorded this request.','سبق للمتجر تسجيل هذا الطلب.')} <bdi>${esc(data.reference)}</bdi> <button class="text-button" type="button">${t('Start a new request','إنشاء طلب جديد')}</button>`;
    $('button',note).onclick=()=>{localStorage.removeItem(storage);state=null;note.textContent=t('Ready for a new request.','يمكنكِ الآن إرسال طلب جديد.')};
    return;
   }
   const request=cartWhatsApp(bag,contact,lang,data.reference);
   if(clipboard){
    try{await navigator.clipboard.writeText(request.message);toast(t('Order request copied','تم نسخ تفاصيل الطلب'))}catch{manual(request)}
   }else if(request.href.length>8000)manual(request);
   else location.assign(request.href);
  }catch(e){
   note.textContent=e.message+' '+t('Try again or refresh your bag.','أعيدي المحاولة أو حدّثي الحقيبة.');
  }finally{open.disabled=copy.disabled=false}
 }
 open.onclick=()=>start(false);
 copy.onclick=()=>start(true);
}
