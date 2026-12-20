import http from 'k6/http';
import { sleep } from 'k6';
import exec from 'k6/execution';
import { Rate, Trend, Counter } from 'k6/metrics';

const cfg = JSON.parse(open('/data/load.json'));
const url = 'http://api-gateway:8080/api/v1';
const warm = Number(__ENV.WARM);
const steady = Number(__ENV.STEADY);
const latency = new Trend('steady_ms', true);
const failures = new Rate('steady_errors');
const requests = new Counter('steady_requests');
const actions = ['list','detail','search','cart','cod','cancel'];
export const options = {
  vus: Number(__ENV.USERS), duration: (warm+steady)+'s',
  summaryTrendStats: ['avg','med','p(95)','p(99)'],
  thresholds: Object.fromEntries(actions.map(action=>['steady_ms{action:'+action+'}', ['avg>=0']])),
};

export default function () {
  const headers = {'Content-Type':'application/json', Authorization:'Bearer '+cfg.tokens[__VU-1]};
  function send(action, method, path, body) {
    const start = exec.instance.currentTestRunDuration / 1000;
    const res = http.request(method,url+path,body ? JSON.stringify(body) : null,{headers,tags:{name:action}});
    if (start>=warm && start<warm+steady) {
      latency.add(res.timings.duration,{action});
      failures.add(res.status!==200,{action});
      requests.add(1,{action});
    }
    return res;
  }
  send('list','GET','/products?limit=12');
  send('detail','GET','/products/'+cfg.item.productId);
  send('search','GET','/products?q=cardigan&size=L&maxPrice=800000');
  send('cart','POST','/cart/items',cfg.item);
  headers['Idempotency-Key']=__ENV.RUN+'-'+__VU+'-'+__ITER;
  const r=send('cod','POST','/orders',{paymentMethod:'COD',shippingAddress:cfg.address,
    items:[{variantId:cfg.item.variantId,quantity:1}]});
  if (r.status===200) send('cancel','PATCH','/orders/'+r.json('data.id')+'/cancel');
  sleep(1);
}

export function handleSummary(data) {
  return {['/results/'+__ENV.RUN+'.json']:JSON.stringify(data,null,2)};
}
