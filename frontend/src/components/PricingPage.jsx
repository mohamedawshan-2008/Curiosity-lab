import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './PricingPage.css'

const emptyCustomer={first_name:'',last_name:'',phone:'',address:'',city:'',country:'Sri Lanka'}

function PricingPage({session,onSignIn}){
 const [products,setProducts]=useState([])
 const [plans,setPlans]=useState([])
 const [planItems,setPlanItems]=useState({})
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [selected,setSelected]=useState(null)
 const [customer,setCustomer]=useState(emptyCustomer)
 const [busy,setBusy]=useState(false)
 const userId=session?.user?.id

 useEffect(()=>{
  let active=true
  async function load(){
   setLoading(true);setError('')
   const [productResult,planResult,linksResult]=await Promise.all([
    supabase.from('products').select('id,title,description,target_type,target_id,price,currency').eq('status','active').eq('currency','LKR').gt('price',0).order('created_at',{ascending:false}),
    supabase.from('pricing_plans').select('id,name,description,plan_type,price,currency,duration_days').eq('status','active').gt('price',0).order('created_at',{ascending:false}),
    supabase.from('plan_products').select('plan_id,product_id')
   ])
   if(!active)return
   const failure=productResult.error||planResult.error||linksResult.error
   if(failure)setError(failure.message)
   else{
    setProducts(productResult.data||[])
    setPlans(planResult.data||[])
    const ids=[...new Set((linksResult.data||[]).map(x=>x.product_id))]
    let names={}
    if(ids.length){
     const {data}=await supabase.from('products').select('id,title').in('id',ids)
     ;(data||[]).forEach(x=>{names[x.id]=x.title})
    }
    const grouped={}
    ;(linksResult.data||[]).forEach(x=>{(grouped[x.plan_id]??=[]).push(names[x.product_id]||'Learning resource')})
    if(active)setPlanItems(grouped)
   }
   if(active)setLoading(false)
  }
  load()
  return()=>{active=false}
 },[])

 useEffect(()=>{
  const params=new URLSearchParams(window.location.search)
  const paymentState=params.get('payment')
  const orderId=params.get('order_id')
  if(!paymentState||!orderId)return
  if(paymentState==='return'&&!userId)return
  let active=true
  if(paymentState==='cancel'){
   setNotice('Checkout was cancelled. No access has been granted and no successful payment was recorded.')
   window.history.replaceState({},'',window.location.pathname+'?open=pricing')
   return()=>{active=false}
  }
  if(paymentState==='return'){
   setNotice('PayHere has returned you to Curiosity Lab. We are checking the verified payment notification…')
   async function checkStatus(){
    let resolved=false
    for(let attempt=0;attempt<15&&active;attempt++){
     const {data,error:readError}=await supabase.from('payments').select('status,amount,currency').eq('id',orderId).maybeSingle()
     if(!active)return
     if(readError){setError(readError.message);break}
     if(data?.status==='paid'){setNotice('Payment confirmed! Your access has been activated. Welcome aboard.');resolved=true;break}
     if(data?.status==='failed'||data?.status==='refunded'){setNotice('The payment was not completed. No access was granted. You can try again.');resolved=true;break}
     await new Promise(resolve=>setTimeout(resolve,1800))
    }
    if(active&&!resolved)setNotice('Your payment notification is still pending. Access will activate automatically after PayHere verification. Refresh this page in a moment to check again.')
    if(active)window.history.replaceState({},'',window.location.pathname+'?open=pricing')
   }
   checkStatus()
  }
  return()=>{active=false}
 },[userId])

 function beginCheckout(item,kind){
  if(!session){onSignIn();return}
  const metadata=session.user.user_metadata||{}
  const fullName=metadata.full_name||metadata.name||''
  const parts=fullName.trim().split(/\s+/).filter(Boolean)
  setCustomer({
   ...emptyCustomer,
   first_name:metadata.given_name||parts[0]||'',
   last_name:metadata.family_name||(parts.length>1?parts.slice(1).join(' '):''),
  })
  setSelected({kind,item})
  setError('');setNotice('')
 }

 async function checkout(event){
  event.preventDefault()
  if(!selected||!session)return
  setBusy(true);setError('')
  const body={purchase_kind:selected.kind,...customer}
  if(selected.kind==='product')body.product_id=selected.item.id
  else body.plan_id=selected.item.id
  const {data,error:invokeError}=await supabase.functions.invoke('payhere-checkout',{body})
  if(invokeError||!data?.checkout_url||!data?.fields){
   setError(data?.error||invokeError?.message||'Unable to start PayHere checkout.')
   setBusy(false);return
  }
  const form=document.createElement('form')
  form.method='POST';form.action=data.checkout_url
  Object.entries(data.fields).forEach(([name,value])=>{
   const input=document.createElement('input')
   input.type='hidden';input.name=name;input.value=String(value??'')
   form.appendChild(input)
  })
  document.body.appendChild(form)
  form.submit()
  setBusy(false)
 }

 const money=(value,currency='LKR')=>new Intl.NumberFormat('en-LK',{style:'currency',currency,maximumFractionDigits:2}).format(Number(value||0))
 const closeCheckout=()=>{if(!busy)setSelected(null)}

 return <section className="pricing-page">
  <header className="pricing-intro">
   <span className="eyebrow">INVEST IN YOUR CURIOSITY</span>
   <h1>Choose your learning journey.</h1>
   <p>Unlock focused learning resources, courses and curated bundles. Secure payments are processed by PayHere.</p>
   {session?<span className="pricing-signed-in">Signed in as {session.user.email}</span>:<button className="primary-button" onClick={onSignIn}>Sign in with Google to purchase</button>}
  </header>

  {notice&&<div className="pricing-notice" role="status">{notice}</div>}
  {error&&<div className="pricing-error" role="alert">{error}</div>}

  {loading?<div className="pricing-empty">Loading available products and plans…</div>:<>
   <section className="pricing-section">
    <div className="pricing-section-heading"><div><span className="eyebrow">INDIVIDUAL ACCESS</span><h2>Learning products</h2></div></div>
    {products.length===0?<p className="pricing-empty">No individual products are available for purchase yet.</p>:<div className="pricing-grid">
     {products.map(item=><article className="pricing-card" key={item.id}>
      <span className="pricing-tag">INDIVIDUAL</span><h3>{item.title}</h3><p>{item.description||'Unlock access to this learning resource.'}</p>
      <strong className="pricing-price">{money(item.price,item.currency)}</strong>
      <button className="primary-button" onClick={()=>beginCheckout(item,'product')}>Get access</button>
     </article>)}
    </div>}
   </section>

   <section className="pricing-section">
    <div className="pricing-section-heading"><div><span className="eyebrow">CURATED ACCESS</span><h2>Plans & bundles</h2></div></div>
    {plans.length===0?<p className="pricing-empty">No pricing plans are available yet.</p>:<div className="pricing-grid">
     {plans.map(plan=><article className="pricing-card" key={plan.id}>
      <span className="pricing-tag">{plan.plan_type==='bundle'?'BUNDLE':'ACCESS PLAN'}</span><h3>{plan.name}</h3><p>{plan.description||'A curated collection of learning resources.'}</p>
      <ul className="pricing-includes">{(planItems[plan.id]||[]).map((name,index)=><li key={index}>{name}</li>)}</ul>
      <small className="pricing-duration">{plan.duration_days?('Access for '+plan.duration_days+' days'):'No expiry configured'} · One-time payment</small>
      <strong className="pricing-price">{money(plan.price,plan.currency)}</strong>
      <button className="primary-button" onClick={()=>beginCheckout(plan,'plan')}>Choose plan</button>
     </article>)}
    </div>}
   </section>
  </>}

  {selected&&<div className="pricing-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeCheckout()}}>
   <form className="pricing-checkout-modal" onSubmit={checkout}>
    <button type="button" className="pricing-modal-close" onClick={closeCheckout} aria-label="Close">×</button>
    <span className="eyebrow">SECURE CHECKOUT</span><h2>{selected.item.title||selected.item.name}</h2>
    <p className="pricing-modal-price">{money(selected.item.price,selected.item.currency)}</p>
    <p className="pricing-modal-note">Enter the billing details PayHere requires. Your payment is verified securely on our server before access is activated.</p>
    <div className="pricing-form-grid">
     <label>First name<input required maxLength="50" value={customer.first_name} onChange={e=>setCustomer(v=>({...v,first_name:e.target.value}))}/></label>
     <label>Last name<input required maxLength="50" value={customer.last_name} onChange={e=>setCustomer(v=>({...v,last_name:e.target.value}))}/></label>
     <label>Phone number<input required type="tel" placeholder="+94771234567" value={customer.phone} onChange={e=>setCustomer(v=>({...v,phone:e.target.value}))}/></label>
     <label>City<input required maxLength="50" value={customer.city} onChange={e=>setCustomer(v=>({...v,city:e.target.value}))}/></label>
     <label className="pricing-address">Billing address<input required maxLength="100" value={customer.address} onChange={e=>setCustomer(v=>({...v,address:e.target.value}))}/></label>
     <label>Country<input required maxLength="50" value={customer.country} onChange={e=>setCustomer(v=>({...v,country:e.target.value}))}/></label>
    </div>
    <div className="pricing-form-actions"><button type="button" className="secondary-button" onClick={closeCheckout} disabled={busy}>Cancel</button><button className="primary-button" disabled={busy}>{busy?'Preparing secure checkout…':'Continue to PayHere'}</button></div>
    <small className="pricing-secure-note">Payments are processed on PayHere. Curiosity Lab never receives or stores your card number or CVV.</small>
   </form>
  </div>}
 </section>
}
export default PricingPage
