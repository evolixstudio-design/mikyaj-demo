export const bannerPlacements = {
    hero: 'Homepage hero', after_hero: 'Homepage · below hero', after_categories: 'Homepage · below categories',
    after_featured: 'Homepage · below featured products', before_footer: 'Homepage · above footer',
    shop_top: 'Shop & category pages · above products', product_bottom: 'Product pages · below details'
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photo = (url, width) => String(url || '').replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${width}/`);
export function bannerLink(value, lang) {
    const url = new URL(value || '/shop.html', 'https://mikyajkw.com');
    url.pathname = url.pathname.replace(/^\/(ar|en)\//, '/' + lang + '/');
    if (/\.html$/.test(url.pathname)) url.searchParams.set('lang', lang);
    return url.pathname + url.search + url.hash;
}
export const roseBanner = {
    placement:'hero', fit:'cover', link_url:'/en/categories/new-arrivals',
    title_en:'New in beauty', title_ar:'جديد عالم الجمال',
    image_alt_en:'Berry lipstick, a pink blush compact and a serum bottle in soft sunlight.',
    image_alt_ar:'أحمر شفاه بلون التوت وبلاشر وردي وعبوة سيروم تحت ضوء الشمس.',
    image_url:'/assets/images/hero-rose-1536.webp',image_width:1536,image_height:1024,
    seo_description_en:'Explore new makeup, skincare and personal care at Mikyaj Kuwait. Free delivery on orders of 25 KWD and above.',
    seo_description_ar:'اكتشفي جديد المكياج والعناية بالبشرة والعناية الشخصية في مكياج الكويت. توصيل مجاني للطلبات بقيمة 25 د.ك وأكثر.'
};
function roseHero(banner,lang,preview) {
    const ar=lang==='ar', t=(en,arabic)=>ar?arabic:en;
    const headline=banner['title_'+lang]||roseBanner['title_'+lang];
    const copy=headline===roseBanner.title_en?'New in <em>beauty</em>':esc(headline);
    const arrivals=banner.link_url===roseBanner.link_url;
    const content=`<div class="rose-copy">
      <span class="rose-label">${t('Mikyaj Kuwait','مكياج الكويت')}</span>
      <h1>${copy}</h1>
      <p>${t('Discover the latest lip colours, skincare and everyday essentials in our shop.','اكتشفي أحدث ألوان الشفاه ومنتجات العناية بالبشرة واختياراتك اليومية في متجرنا.')}</p>
      <span class="rose-cta">${arrivals?t('Shop new arrivals','تسوّقي أحدث المنتجات'):t('Shop now','تسوّقي الآن')} <span aria-hidden="true">${ar?'←':'→'}</span></span>
    </div><img width="1536" height="1024" fetchpriority="high" src="${roseBanner.image_url}" srcset="/assets/images/hero-rose-600.webp 600w, /assets/images/hero-rose-1000.webp 1000w, ${roseBanner.image_url} 1536w" sizes="(max-width:680px) 100vw, (max-width:1360px) 54vw, 700px" alt="${esc(banner['image_alt_'+lang])}">`;
    return `<section class="rose-hero" dir="${ar?'rtl':'ltr'}" ${banner.id?'data-banner-id="'+esc(banner.id)+'"':''}>${preview?'<div>'+content+'</div>':'<a href="'+esc(bannerLink(banner.link_url,lang))+'">'+content+'</a>'}</section>`;
}
export function bannerMarkup(banner, lang = 'ar', { preview = false, responsiveImages = [] } = {}) {
    if(banner.placement==='hero' && banner.image_url===roseBanner.image_url)return roseHero(banner,lang,preview);
    const title = banner['title_' + lang] || '', alt = banner['image_alt_' + lang] || title || 'Mikyaj Kuwait';
    const description = banner['seo_description_' + lang] || '';
    const hero = banner.placement === 'hero', source = banner.image_url;
    if (!source) return '<div class="banner-empty-preview">Upload an image to see the preview</div>';
    const candidates = source.includes('res.cloudinary.com/') ? [480,768,1200,1600].map(width => ({url:photo(source,width),width})) : responsiveImages;
    const responsive = candidates.length ? `srcset="${candidates.map(image => esc(image.url)+' '+Number(image.width)+'w').join(', ')}" sizes="(max-width:767px) calc(100vw - 32px), (max-width:1050px) calc(100vw - 48px), (max-width:1360px) calc(100vw - 80px), 1280px"` : '';
    const ratio = Number(banner.image_width) > 0 && Number(banner.image_height) > 0 ? Number(banner.image_width) / Number(banner.image_height) : 16/7;
    const x = Math.min(100,Math.max(0,Number(banner.focus_x ?? 50))), y = Math.min(100,Math.max(0,Number(banner.focus_y ?? 50)));
    const image = `<img src="${esc(photo(source,hero?1600:1200))}" ${responsive} alt="${esc(alt)}" width="${Number(banner.image_width)||1600}" height="${Number(banner.image_height)||700}" decoding="async" loading="${hero?'eager':'lazy'}" ${hero?'fetchpriority="high"':''} style="object-position:${x}% ${y}%">`;
    const media = `${hero?`<h1 class="banner-sr-only">${esc(title||(lang==='ar'?'مكياج وعناية بالبشرة في الكويت':'Makeup and skincare in Kuwait'))}</h1>`:''}<div class="banner-media" style="--art-ratio:${ratio}">${image}</div>${!hero&&(title||description)?`<div class="banner-caption" dir="${lang==='ar'?'rtl':'ltr'}">${title?`<h2>${esc(title)}</h2>`:''}${description?`<p>${esc(description)}</p>`:''}<span>${lang==='ar'?'تسوقي الآن':'Shop now'} ↗</span></div>`:''}`;
    return `<section class="store-banner" ${banner.id?`data-banner-id="${esc(banner.id)}"`:''} data-fit="${banner.fit === 'cover' ? 'cover' : 'contain'}">${preview?`<div>${media}</div>`:`<a href="${esc(bannerLink(banner.link_url,lang))}" aria-label="${esc(title||alt)}">${media}</a>`}</section>`;
}
