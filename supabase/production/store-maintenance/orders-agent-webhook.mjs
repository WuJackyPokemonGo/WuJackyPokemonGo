// Optional second destination for store Discord notices. Unset URL or secret: no extra POST.
// Failures never throw: Discord delivery stays independent. Logs never include the URL or secret.
const TIMEOUT_MS=3000;
const TYPE={
 checkout_report_waiting:'payment_pending',
 checkout_payment_report:'payment_pending',
 checkout_delivery_waiting:'delivery_pending',
 daily:'daily_summary',
 checkout_order:'new_order',
 new_order:'new_order'
};

export function envReader(env){
 if(typeof env==='function')return env;
 if(env&&typeof env==='object')return key=>env[key];
 if(typeof Deno!=='undefined'&&Deno?.env?.get)return key=>Deno.env.get(key);
 if(typeof process!=='undefined'&&process.env)return key=>process.env[key];
 return ()=>undefined;
}

export function readOrdersAgentConfig(env){
 const get=envReader(env);
 const url=String(get('ORDERS_AGENT_WEBHOOK_URL')??'').trim();
 const secret=String(get('ORDERS_AGENT_WEBHOOK_SECRET')??'').trim();
 const header=String(get('ORDERS_AGENT_WEBHOOK_HEADER')??'').trim()||'Authorization';
 if(!url||!secret)return null;
 try{const parsed=new URL(url);if(parsed.protocol!=='https:')return null}catch{return null}
 if(!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(header))return null;
 return {url,secret,header};
}

const finite=v=>{if(v==null||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null};
const textOrNull=v=>{const s=String(v??'').trim();return s?s:null};

export function ordersAgentType(payload,{imageTraffic=false}={}){
 if(imageTraffic)return 'image_traffic';
 return TYPE[payload?.type]||'other';
}

export function ordersAgentBody({notification={},text,sentAt,imageTraffic=false}={}){
 const payload=notification.payload??notification??{};
 const payable=finite(payload.p8591_payable);
 const amountDue=payable??finite(payload.total)??(payload.type==='checkout_payment_report'?null:finite(payload.amount));
 const reported=payload.type==='checkout_payment_report'?finite(payload.amount):finite(payload.reported_amount);
 return {
  type:ordersAgentType(payload,{imageTraffic}),
  order_id:textOrNull(payload.code??payload.order_number??payload.order_id),
  sku:textOrNull(payload.sku),
  amount_due:amountDue,
  reported_amount:reported,
  payment_method:textOrNull(payload.method??payload.payment_method),
  screenshot_url:textOrNull(payload.screenshot_url),
  hours_elapsed:finite(payload.hours??payload.hours_elapsed),
  notify_id:textOrNull(notification.id??payload.notify_id),
  text:String(text??''),
  sent_at:sentAt||new Date().toISOString()
 };
}

export async function postOrdersAgentWebhook({config,body,fetchImpl=fetch,timeoutMs=TIMEOUT_MS,log=()=>{}}={}){
 if(!config)return {sent:false,skipped:true};
 try{
  const headers={'Content-Type':'application/json'};
  headers[config.header]='Bearer '+config.secret;
  const response=await fetchImpl(config.url,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(timeoutMs)});
  if(!response?.ok){log('orders agent webhook http '+(response?.status??'unknown'));return {sent:false,status:response?.status??null}}
  return {sent:true,status:response.status};
 }catch{
  log('orders agent webhook failed');
  return {sent:false,error:true};
 }
}

export async function fanOutOrdersAgent({env,notification,text,sentAt,imageTraffic=false,fetchImpl=fetch,log=console.error}={}){
 const config=readOrdersAgentConfig(env);
 if(!config)return {sent:false,skipped:true};
 return postOrdersAgentWebhook({config,body:ordersAgentBody({notification,text,sentAt,imageTraffic}),fetchImpl,log});
}
