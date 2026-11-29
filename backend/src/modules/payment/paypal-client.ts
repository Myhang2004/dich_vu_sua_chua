import {AppError} from '../../shared/errors/app-error.js';

export interface PaypalOrder {
  id: string; status: string; intent?: string;
  purchase_units?: Array<{reference_id?: string;custom_id?: string;invoice_id?: string;
    amount?: {currency_code:string;value:string};payee?: {merchant_id?:string};
    payments?: {captures?: PaypalCapture[]}}>;
  links?: Array<{rel:string;href:string}>;
}
export interface PaypalCapture {
  id:string;status:string;amount:{currency_code:string;value:string};final_capture?:boolean;
  supplementary_data?: {related_ids?: {order_id?:string}};
}
export interface PaypalGateway {
  verifyWebhook?(body:unknown):Promise<boolean>;
  create(body:unknown,key:string):Promise<PaypalOrder>;
  order(id:string):Promise<PaypalOrder>;
  capture(id:string,key:string):Promise<PaypalOrder>;
  captureDetails(id:string):Promise<PaypalCapture>;
}
// The host is deliberately fixed. No live endpoint or caller-supplied URL.
export function createPaypalClient(clientId:string,secret:string,transport:typeof fetch=fetch):PaypalGateway {
  const base='https://api-m.sandbox.paypal.com';
  async function api(endpoint:string,method='GET',body?:unknown,key?:string):Promise<unknown>{
    try {
      const auth=await transport(`${base}/v1/oauth2/token`,{method:'POST',headers:{Authorization:`Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',signal:AbortSignal.timeout(8000)});
      if(!auth.ok)throw Error('AUTH');
      const token=await auth.json() as {access_token?:string};
      if(!token.access_token)throw Error('AUTH');
      const response=await transport(base+endpoint,{method,headers:{Authorization:`Bearer ${token.access_token}`,'Content-Type':'application/json',Prefer:'return=representation',...(key?{'PayPal-Request-Id':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error('API');
      return await response.json();
    }catch{throw new AppError(502,'PAYPAL_UNAVAILABLE','Chưa xác minh được PayPal Sandbox. Không thanh toán lại bằng phương thức khác; hãy kiểm tra lại giao dịch.');}
  }
  const safeId=(id:string)=>{if(!/^[A-Z0-9]{5,100}$/.test(id))throw new AppError(502,'PAYPAL_INVALID_ID','Mã PayPal không hợp lệ');return id;};
  return {
    verifyWebhook:async body=>(await api('/v1/notifications/verify-webhook-signature','POST',body) as {verification_status?:string}).verification_status==='SUCCESS',
    create:async(body,key)=>await api('/v2/checkout/orders','POST',body,key) as PaypalOrder,
    order:async id=>await api(`/v2/checkout/orders/${safeId(id)}`) as PaypalOrder,
    capture:async(id,key)=>await api(`/v2/checkout/orders/${safeId(id)}/capture`,'POST',{},key) as PaypalOrder,
    captureDetails:async id=>await api(`/v2/payments/captures/${safeId(id)}`) as PaypalCapture,
  };
}

export function approvalLink(order:PaypalOrder):string|null {
  const href=order.links?.find(link=>link.rel==='approve'||link.rel==='payer-action')?.href;
  if(!href)return null;
  const url=new URL(href);
  if(url.protocol!=='https:'||url.hostname!=='www.sandbox.paypal.com')throw new AppError(502,'PAYPAL_INVALID_LINK','Đường dẫn PayPal Sandbox không hợp lệ');
  return url.href;
}
