import { useCallback,useEffect,useState } from 'react'
import { supabase } from '../lib/supabase'
import './PaymentsManager.css'

function PaymentsManager(){
 const [payments,setPayments]=useState([])
 const [profiles,setProfiles]=useState({})
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const load=useCallback(async()=>{
  setLoading(true);setError('')
  const [paymentResult,profileResult]=await Promise.all([
   supabase.from('payments').select('id,user_id,provider,provider_payment_id,amount,currency,status,metadata,created_at,updated_at').order('created_at',{ascending:false}).limit(300),
   supabase.from('user_profiles').select('id,display_name')
  ])
  if(paymentResult.error||profileResult.error)setError(paymentResult.error?.message||profileResult.error?.message||'Unable to load payment records.')
  else{
   const map={}
   ;(profileResult.data||[]).forEach(row=>{map[row.id]=row.display_name||'Student'})
   setProfiles(map);setPayments(paymentResult.data||[])
  }
  setLoading(false)
 },[])
 useEffect(()=>{load()},[load])
 const paid=payments.filter(x=>x.status==='paid')
 const pending=payments.filter(x=>x.status==='pending')
 const total=paid.reduce((sum,x)=>sum+Number(x.amount||0),0)
 const money=(value,currency)=>new Intl.NumberFormat('en-LK',{style:'currency',currency:currency||'LKR',maximumFractionDigits:2}).format(Number(value||0))
 const date=(value)=>value?new Date(value).toLocaleString():'—'
 return <section className="payments-manager">
  <header className="payments-heading"><div><span className="owner-kicker">PAYMENTS & ORDERS</span><h2>Payment Monitor</h2><p>Verified payment notifications and purchase records. Payment status is controlled by the server callback.</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></header>
  <div className="payments-stats">
   <article><small>SUCCESSFUL PAYMENTS</small><strong>{paid.length}</strong><span>{money(total,'LKR')} total received</span></article>
   <article><small>AWAITING NOTIFICATION</small><strong>{pending.length}</strong><span>Pending gateway confirmation</span></article>
   <article><small>ALL PAYMENT ATTEMPTS</small><strong>{payments.length}</strong><span>Latest 300 records</span></article>
  </div>
  {error&&<div className="am-message am-error">{error}</div>}
  {loading?<div className="am-empty">Loading payment records…</div>:payments.length===0?<div className="am-empty">No payment attempts have been recorded yet.</div>:<div className="payments-table-wrap"><table className="payments-table"><thead><tr><th>Customer</th><th>Item</th><th>Amount</th><th>Status</th><th>Provider</th><th>Created</th></tr></thead><tbody>
   {payments.map(row=><tr key={row.id}>
    <td><strong>{profiles[row.user_id]||'Student'}</strong><small>{row.user_id.slice(0,8)}…</small></td>
    <td><strong>{row.metadata?.item_title||row.metadata?.plan_name||'Learning access'}</strong><small>{row.metadata?.purchase_kind==='plan'?'Pricing plan':'Individual product'}</small></td>
    <td>{money(row.amount,row.currency)}</td>
    <td><span className={'payment-status '+row.status}>{row.status.replace('_',' ')}</span></td>
    <td>{row.provider}<small>{row.provider_payment_id||'Awaiting gateway ID'}</small></td>
    <td>{date(row.created_at)}</td>
   </tr>)}
  </tbody></table></div>}
  <p className="payments-footnote">Only verified PayHere server notifications can mark a payment as successful or activate access. This screen is read-only to prevent manual payment-status changes.</p>
 </section>
}
export default PaymentsManager
