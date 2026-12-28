import {visitSource} from './analytics.mjs';

const target=new URL(document.getElementById('product').href);
const request=new URL(location.href);
const language=request.searchParams.get('lang');
// Chinese is the default product-page language, so ?lang=zh is not copied onto the shop URL.
if(/^(en|ja|ko|vi|th|id|es|pt)$/.test(language))target.searchParams.set('lang',language);
target.searchParams.set('src',visitSource(request.href,document.referrer)||'share');
location.replace(target.href);
