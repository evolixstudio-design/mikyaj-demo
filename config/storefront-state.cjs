// Reopening the storefront does not re-enable cash on delivery.
module.exports={
 maintenance:false,
 cashOnDelivery:false,
 whatsappCheckout:true,
 allowsPath:path=>/^\/(?:admin|api|assets|js|css|mikyaj|__preview)(?:\/|$)/.test(path)||/^\/(?:favicon[^/]*\.(?:ico|png)|apple-touch-icon\.png|site\.webmanifest|robots\.txt|sitemap(?:-[a-z-]+)?\.xml)$/.test(path)
};
