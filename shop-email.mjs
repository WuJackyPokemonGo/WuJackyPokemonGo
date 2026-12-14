// Shop contact address. Visible text keeps the capitalised domain; the mailto is lowercase.
export const SHOP_EMAIL_TEXT='service@WuJacky.com';
export const SHOP_EMAIL_HREF='mailto:service@wujacky.com';
// Clause 12 is the delivery clause. It names the buyer's own email, not a shop address.
// Add the shop address there when that clause does not already contain it.
export function clauseNeedsShopEmail(line,index,count){const text=String(line??'');const is12=/^12[.\s]/.test(text.trim())||(index===11&&count>=12);return is12&&!/service@wujacky\.com/i.test(text)}
