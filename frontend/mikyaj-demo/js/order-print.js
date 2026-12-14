import {api,lang,t,toast} from './ui.js';
export async function printOrder(number,{admin=false,kind='receipt',headers={}}={}){
 const win=window.open('about:blank','_blank');
 if(!win){toast(t('Allow popups to print this order.','اسمحي بالنوافذ المنبثقة لطباعة الطلب.'));return}
 win.document.title=t('Loading order…','جاري تحميل الطلب…');
 try{
  const d=await api((admin?'/manage':'/store')+'/orders/'+encodeURIComponent(number)+'/document?'+new URLSearchParams({kind,lang}),{headers});
  if(win.closed)return;
  win.document.open();win.document.write(d.html);win.document.close();win.document.title=d.filename;
  const button=win.document.querySelector('[data-print-document],.controls button'),status=win.document.querySelector('[data-print-status],.controls span');
  button.disabled=true;
  status.textContent=t('Loading product images before printing…','جاري تحميل صور المنتجات قبل الطباعة…');
  const images=[...win.document.images];
  await Promise.all(images.map(img=>new Promise(resolve=>{
   if(img.complete)return resolve();
   const done=()=>{clearTimeout(timer);img.removeEventListener('load',done);img.removeEventListener('error',done);resolve()};
   const timer=setTimeout(done,15000);img.addEventListener('load',done);img.addEventListener('error',done);
  })));
  if(win.closed)return;
  let missing=0;
  for(const img of images.filter(img=>img.classList.contains('receipt-item-image'))){
   if(!img.complete||!img.naturalWidth){missing++;const note=win.document.createElement('span');note.className='no-photo';note.textContent=t('Image unavailable','الصورة غير متاحة');img.replaceWith(note)}
  }
  status.textContent=missing?t('Some images could not load. Close this tab and retry for a complete receipt.','تعذر تحميل بعض الصور. أغلقي هذه الصفحة وحاولي مجدداً للحصول على إيصال كامل.'):t('Images are ready. Print or choose “Save as PDF” to keep the receipt with photos.','الصور جاهزة. اطبعي الإيصال أو اختاري «حفظ بصيغة PDF» للاحتفاظ به مع الصور.');
  button.disabled=false;button.onclick=()=>{win.focus();win.print()};
 }catch(e){if(!win.closed)win.close();toast(e.message)}
}
