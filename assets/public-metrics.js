// Keep query strings, fragments and individual school names out of page fields.
(() => {
  if (typeof window.gtag === 'function') return;
  window.dataLayer=window.dataLayer||[];
  window.gtag=function(){window.dataLayer.push(arguments);};
  const id='G-0D18ZSSLMH';
  window.gtag('js',new Date());
  window.gtag('config',id,{
    page_location:location.origin+location.pathname,
    page_title:'PTA適正化推進委員会｜公開資料',
    page_referrer:document.referrer?new URL(document.referrer).origin:'',
    allow_google_signals:false,allow_ad_personalization_signals:false
  });
  const tag=document.createElement('script');
  tag.async=true;
  tag.referrerPolicy='origin';
  tag.src='https://www.googletagmanager.com/gtag/js?id='+id;
  document.head.append(tag);
})();
