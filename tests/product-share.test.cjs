const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function ui(navigator){
 const elements=[];
 const document={documentElement:{},body:{append:el=>elements.push(el)},querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({querySelector:()=>({}),addEventListener(){},showModal(){this.open=true},remove(){}})};
 const module={exports:{}};
 const source=fs.readFileSync(path.join(__dirname,'../frontend/mikyaj-demo/js/ui.js'),'utf8');
 vm.runInNewContext(require('esbuild').transformSync(source,{format:'cjs'}).code,{module,exports:module.exports,document,navigator,location:{origin:'https://mikyajkw.com',pathname:'/en/products/test-product',search:'?admin=1&id=5'},localStorage:{getItem:()=>null,setItem(){}},URL,URLSearchParams,setTimeout(){},sessionStorage:{getItem:()=>null}});
 return {...module.exports,elements};
}
const product={id:5,slug:'test-product',name_en:'Eye palette',name_ar:'ظلال العيون',selling_price:3,stock_status:'OUT_OF_STOCK'};
test('native sharing uses a public localized product URL without admin or order data',async()=>{
 let sent;const app=ui({share:async data=>{sent=data}});await app.shareProduct(product);
 assert.equal(sent.url,'https://mikyajkw.com/en/products/test-product');assert.equal(sent.title,'Eye palette');
 assert.match(app.card(product),/data-share="5"/);assert.match(app.shareButton(product),/Share product/);
});
test('cancelled native shares stop quietly; unsupported shares copy or show a selectable link',async()=>{
 let copies=0;const cancel=ui({share:async()=>{throw Object.assign(new Error('Cancelled'),{name:'AbortError'})},clipboard:{writeText:async()=>copies++}});await cancel.shareProduct(product);assert.equal(copies,0);
 let copied;const copy=ui({clipboard:{writeText:async value=>{copied=value}}});await copy.shareProduct(product);assert.equal(copied,'https://mikyajkw.com/en/products/test-product');
 const manual=ui({});await manual.shareProduct(product);assert.equal(manual.elements.at(-1).open,true);assert.match(manual.elements.at(-1).innerHTML,/input readonly value="https:\/\/mikyajkw.com\/en\/products\/test-product"/);
});
