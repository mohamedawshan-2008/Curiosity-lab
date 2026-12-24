import { useCallback,useEffect,useMemo,useState } from 'react'
import { supabase } from '../lib/supabase'
import './CreatorDashboard.css'

const EMPTY={amount:'',account_holder_name:'',bank_name:'',branch_name:'',account_number:''}
const money=value=>'LKR '+Number(value||0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})

function CreatorDashboard({session,onSignIn}){
  const [settings,setSettings]=useState(null)
  const [earnings,setEarnings]=useState([])
  const [requests,setRequests]=useState([])
  const [submissions,setSubmissions]=useState([])
  const [form,setForm]=useState(EMPTY)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')

  const load=useCallback(async()=>{
    if(!session?.user?.id){setLoading(false);return}
    setLoading(true);setError('')
    const [s,e,w,m]=await Promise.all([
      supabase.from('creator_marketplace_settings').select('*').eq('id',1).maybeSingle(),
      supabase.from('creator_earnings').select('*').eq('creator_id',session.user.id).order('created_at',{ascending:false}).limit(300),
      supabase.from('creator_withdrawal_requests').select('*').eq('creator_id',session.user.id).order('requested_at',{ascending:false}).limit(100),
      supabase.rpc('curiosity_lab_get_my_creator_submissions'),
    ])
    const failed=[s,e,w,m].find(x=>x.error)
    if(failed)setError(failed.error.message)
    else{setSettings(s.data||null);setEarnings(e.data||[]);setRequests(w.data||[]);setSubmissions(m.data||[])}
    setLoading(false)
  },[session?.user?.id])
  useEffect(()=>{load()},[load])

  const available=useMemo(()=>{
    const earned=earnings.filter(x=>x.status==='available').reduce((s,x)=>s+Number(x.creator_amount||0),0)
    const reserved=requests.filter(x=>['pending','paid'].includes(x.status)).reduce((s,x)=>s+Number(x.amount||0),0)
    return Math.max(0,earned-reserved)
  },[earnings,requests])
  const minimum=Number(settings?.minimum_withdrawal_lkr||0)
  const creatorPercent=settings?.owner_commission_percent==null?null:100-Number(settings.owner_commission_percent)
  function change(key,value){setForm(v=>({...v,[key]:value}))}

  async function requestWithdrawal(e){
    e.preventDefault();setBusy(true);setError('');setNotice('')
    const {error:e2}=await supabase.rpc('curiosity_lab_request_creator_withdrawal',{
      p_amount:Number(form.amount),
      p_account_holder_name:form.account_holder_name,
      p_bank_name:form.bank_name,
      p_branch_name:form.branch_name,
      p_account_number:form.account_number,
    })
    if(e2)setError(e2.message)
    else{setNotice('Your withdrawal request has been sent to the owner.');setForm(EMPTY);await load()}
    setBusy(false)
  }

  if(!session?.user)return <section className="creator-dashboard"><div className="cd-gate"><span className="eyebrow">CONTRIBUTOR ACCOUNT</span><h1>Creator Dashboard</h1><p>Sign in with Google to view your material sales, earnings and withdrawal requests.</p><button className="primary-button" onClick={onSignIn}>Continue with Google</button></div></section>

  return <section className="creator-dashboard">
    <header className="cd-hero"><span className="eyebrow">CONTRIBUTOR ACCOUNT</span><h1>Creator Dashboard</h1><p>Track your approved materials, sales, earnings and bank withdrawals.</p><small>{session.user.email}</small></header>
    {error&&<div className="cd-message error">{error}</div>}{notice&&<div className="cd-message">{notice}</div>}
    {loading?<div className="cd-panel">Loading your creator account…</div>:<>
      <div className="cd-stats"><article><small>AVAILABLE TO WITHDRAW</small><strong>{money(available)}</strong></article><article><small>MINIMUM WITHDRAWAL</small><strong>{settings?.minimum_withdrawal_lkr?money(settings.minimum_withdrawal_lkr):'Not set'}</strong></article><article><small>YOUR SHARE OF NEW SALES</small><strong>{creatorPercent==null?'Not configured':creatorPercent+'%'}</strong></article></div>
      {settings?.owner_commission_percent!=null&&<p className="cd-share-note">Curiosity Lab keeps {settings.owner_commission_percent}% on new submissions. Each paid material locks the owner percentage shown when you submit it; your share is calculated from the gross sale price before payment-provider fees. Package and subscription sales are allocated proportionally across included materials by their listed prices.</p>}
      <section className="cd-panel"><h2>Your submitted materials</h2>{submissions.length===0?<p>You have not submitted any materials while signed in to this account.</p>:<div className="cd-list">{submissions.map(row=><article key={row.id}><div><strong>{row.title}</strong><small>{Number(row.requested_price||0)>0?'Your requested price: '+money(row.requested_price)+' · Owner '+row.owner_commission_percent+'% / You '+(100-Number(row.owner_commission_percent||0))+'%':'Free submission'}{row.owner_note?' · Owner note: '+row.owner_note:''} · Submitted {new Date(row.created_at).toLocaleDateString()}</small></div><span className={'cd-status '+row.status}>{row.status}</span></article>)}</div>}</section>
      <section className="cd-panel"><h2>Request a withdrawal</h2><p>{minimum?'You can request a bank transfer when your available balance reaches '+money(minimum)+'.':'The owner has not configured the minimum withdrawal amount yet.'} Payouts are processed manually after review.</p>
        <form onSubmit={requestWithdrawal} className="cd-form">
          <label>Amount (LKR)<input type="number" min={minimum||0.01} max={available} step="0.01" required value={form.amount} onChange={e=>change('amount',e.target.value)} placeholder={available.toFixed(2)}/></label>
          <label>Account holder name<input maxLength="120" required value={form.account_holder_name} onChange={e=>change('account_holder_name',e.target.value)}/></label>
          <label>Bank name<input maxLength="120" required value={form.bank_name} onChange={e=>change('bank_name',e.target.value)}/></label>
          <label>Branch<input maxLength="120" required value={form.branch_name} onChange={e=>change('branch_name',e.target.value)}/></label>
          <label>Account number<input maxLength="40" required value={form.account_number} onChange={e=>change('account_number',e.target.value)}/></label>
          <button className="primary-button" disabled={busy||!minimum||available<minimum||Number(form.amount)<minimum||Number(form.amount)>available}>{busy?'Sending request…':'Request bank withdrawal'}</button>
        </form>
        <small className="cd-privacy">Your bank details are visible only to you and the Curiosity Lab owner for payout processing.</small>
      </section>
      <section className="cd-panel"><h2>Your earnings</h2>{earnings.length===0?<p>No paid material sales yet. Once one of your approved materials is purchased, your share will appear here.</p>:<div className="cd-list">{earnings.map(row=><article key={row.id}><div><strong>{money(row.creator_amount)}</strong><small>{new Date(row.created_at).toLocaleDateString()} · Sale value {money(row.gross_amount)}</small></div><span className={'cd-status '+row.status}>{row.status}</span></article>)}</div>}</section>
      <section className="cd-panel"><h2>Withdrawal history</h2>{requests.length===0?<p>No withdrawal requests yet.</p>:<div className="cd-list">{requests.map(row=><article key={row.id}><div><strong>{money(row.amount)}</strong><small>{new Date(row.requested_at).toLocaleString()}{row.owner_note?' · '+row.owner_note:''}</small></div><span className={'cd-status '+row.status}>{row.status}</span></article>)}</div>}</section>
    </>}
  </section>
}
export default CreatorDashboard
