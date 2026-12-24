import { useCallback,useEffect,useState } from 'react'
import { supabase } from '../lib/supabase'
import './CreatorEconomyManager.css'

const EMPTY={owner_commission_percent:'',minimum_withdrawal_lkr:'',minimum_material_price_lkr:''}
const money=value=>'LKR '+Number(value||0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})

function CreatorEconomyManager(){
  const [settings,setSettings]=useState(EMPTY)
  const [requests,setRequests]=useState([])
  const [earnings,setEarnings]=useState([])
  const [creators,setCreators]=useState({})
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')

  const load=useCallback(async()=>{
    setLoading(true);setError('')
    const [s,w,e,submissions]=await Promise.all([
      supabase.from('creator_marketplace_settings').select('*').eq('id',1).maybeSingle(),
      supabase.from('creator_withdrawal_requests').select('*').order('requested_at',{ascending:false}).limit(300),
      supabase.from('creator_earnings').select('*').order('created_at',{ascending:false}).limit(500),
      supabase.rpc('curiosity_lab_get_owner_community_submissions'),
    ])
    const failed=[s,w,e,submissions].find(x=>x.error)
    if(failed)setError(failed.error.message)
    else{
      setSettings({owner_commission_percent:s.data?.owner_commission_percent??'',minimum_withdrawal_lkr:s.data?.minimum_withdrawal_lkr??'',minimum_material_price_lkr:s.data?.minimum_material_price_lkr??''})
      setRequests(w.data||[]);setEarnings(e.data||[])
      const map={}
      ;(submissions.data||[]).forEach(x=>{if(x.user_id){map[x.user_id]={name:x.author_name||map[x.user_id]?.name||'Contributor',email:x.uploader_email}}})
      setCreators(map)
    }
    setLoading(false)
  },[])
  useEffect(()=>{load()},[load])

  function change(key,value){setSettings(v=>({...v,[key]:value}))}
  async function saveSettings(event){
    event.preventDefault();setSaving(true);setError('');setNotice('')
    const commission=Number(settings.owner_commission_percent)
    const withdrawal=Number(settings.minimum_withdrawal_lkr)
    const minimum=Number(settings.minimum_material_price_lkr)
    if(!Number.isFinite(commission)||commission<0||commission>100||!Number.isFinite(withdrawal)||withdrawal<=0||!Number.isFinite(minimum)||minimum<=0){
      setError('Enter an owner percentage from 0 to 100, and positive minimum withdrawal and material prices.');setSaving(false);return
    }
    const {error:e}=await supabase.from('creator_marketplace_settings').upsert({
      id:1,owner_commission_percent:commission,minimum_withdrawal_lkr:withdrawal,
      minimum_material_price_lkr:minimum,updated_at:new Date().toISOString()
    },{onConflict:'id'})
    if(e)setError(e.message);else{setNotice('Marketplace rules saved. New paid submissions use these terms; each submitted material keeps the commission and minimum-price terms shown at submission.');await load()}
    setSaving(false)
  }

  async function processRequest(row,status){
    const prompt=status==='paid'?'Confirm you have already sent this bank transfer.':'Optional reason for rejecting this request.'
    const note=window.prompt(prompt,'')
    if(note===null)return
    if(status==='paid'&&!note.trim()){setError('Enter a bank transfer reference or confirmation note before marking this request as paid.');return}
    setBusy(row.id);setError('');setNotice('')
    const {error:e}=await supabase.rpc('curiosity_lab_process_creator_withdrawal',{
      p_request_id:row.id,p_new_status:status,p_owner_note:note
    })
    if(e)setError(e.message);else{setNotice(status==='paid'?'Withdrawal marked paid.':'Withdrawal rejected.');await load()}
    setBusy('')
  }

  const creatorShare=earnings.filter(x=>x.status==='available').reduce((s,x)=>s+Number(x.creator_amount||0),0)
  const reservedWithdrawals=requests.filter(x=>['pending','paid'].includes(x.status)).reduce((s,x)=>s+Number(x.amount||0),0)
  const totalCreator=Math.max(0,creatorShare-reservedWithdrawals)
  const totalOwner=earnings.filter(x=>x.status==='available').reduce((s,x)=>s+Number(x.owner_amount||0),0)
  const pending=requests.filter(x=>x.status==='pending').length
  const configured=settings.owner_commission_percent!==''&&settings.minimum_withdrawal_lkr!==''&&settings.minimum_material_price_lkr!==''
  return <section className="creator-economy">
    <header className="cem-heading"><div><span className="owner-kicker">CONTRIBUTOR COMMERCE</span><h2>Creator Marketplace</h2><p>Set the platform commission, price floor and withdrawal threshold; review creator earnings and bank payouts.</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></header>
    {error&&<div className="am-message am-error" role="alert">{error}</div>}{notice&&<div className="am-message am-success" role="status">{notice}</div>}
    <div className="cem-stats">
      <article><small>CREATOR EARNINGS AVAILABLE</small><strong>{money(totalCreator)}</strong></article>
      <article><small>OWNER COMMISSION RECORDED</small><strong>{money(totalOwner)}</strong></article>
      <article><small>PENDING WITHDRAWALS</small><strong>{pending}</strong></article>
    </div>
    <form className="cem-settings" onSubmit={saveSettings}>
      <div><span className="owner-kicker">OWNER-CONTROLLED RULES</span><h3>Marketplace settings</h3><p>These values are shown to contributors before they submit paid materials.</p></div>
      <div className="cem-fields">
        <label>Owner commission (%)<input type="number" min="0" max="100" step="0.01" required value={settings.owner_commission_percent} onChange={e=>change('owner_commission_percent',e.target.value)} placeholder="e.g. 15"/></label>
        <label>Minimum withdrawal (LKR)<input type="number" min="0.01" step="0.01" required value={settings.minimum_withdrawal_lkr} onChange={e=>change('minimum_withdrawal_lkr',e.target.value)} placeholder="e.g. 5000"/></label>
        <label>Minimum material price (LKR)<input type="number" min="0.01" step="0.01" required value={settings.minimum_material_price_lkr} onChange={e=>change('minimum_material_price_lkr',e.target.value)} placeholder="e.g. 100"/></label>
      </div>
      <div className="cem-preview">{configured?'For each LKR 1,000 sale: owner receives '+money(1000*Number(settings.owner_commission_percent)/100)+' and creator receives '+money(1000*(100-Number(settings.owner_commission_percent))/100)+' before payment-provider fees.':'Set all three values to enable paid contributor submissions and withdrawals.'}</div>
      <button className="am-primary" disabled={saving}>{saving?'Saving…':'Save marketplace rules'}</button>
    </form>
    <section className="cem-panel"><div className="cem-panel-head"><div><h3>Withdrawal requests</h3><p>Send the bank transfer outside Curiosity Lab, then mark it as paid.</p></div><span>{requests.length} REQUESTS</span></div>
      {loading?<div className="am-empty">Loading…</div>:requests.length===0?<div className="am-empty">No withdrawal requests yet.</div>:<div className="cem-requests">{requests.map(row=><article key={row.id} className="cem-request">
        <div className="cem-request-top"><strong>{creators[row.creator_id]?.name||'Contributor'}</strong><span className={'cem-status '+row.status}>{row.status}</span></div>
        <h4>{money(row.amount)}</h4><p>{creators[row.creator_id]?.email||'Contributor account'} · {new Date(row.requested_at).toLocaleString()}</p>
        <div className="cem-bank"><strong>{row.account_holder_name}</strong><span>{row.bank_name} · {row.branch_name}</span><code>{row.account_number}</code></div>
        {row.owner_note&&<small>Owner note: {row.owner_note}</small>}
        {row.status==='pending'&&<div className="cem-actions"><button className="am-secondary" disabled={busy===row.id} onClick={()=>processRequest(row,'rejected')}>Reject</button><button className="am-primary" disabled={busy===row.id} onClick={()=>processRequest(row,'paid')}>{busy===row.id?'Saving…':'Mark paid'}</button></div>}
      </article>)}</div>}
    </section>
    <section className="cem-panel"><div className="cem-panel-head"><div><h3>Creator sales ledger</h3><p>Each contributor material keeps the commission percentage shown when it was submitted, even if you later change the default.</p></div><span>{earnings.length} ENTRIES</span></div>
      {loading?<div className="am-empty">Loading…</div>:earnings.length===0?<div className="am-empty">No contributor material sales have been recorded yet.</div>:<div className="cem-ledger">{earnings.map(row=><article key={row.id}><div><strong>{creators[row.creator_id]?.name||'Contributor'}</strong><small>{creators[row.creator_id]?.email||row.creator_email||'Creator account'} · {new Date(row.created_at).toLocaleDateString()}</small></div><div><small>Sale value</small><strong>{money(row.gross_amount)}</strong></div><div><small>Owner {row.owner_commission_percent}%</small><strong>{money(row.owner_amount)}</strong></div><div><small>Creator</small><strong>{money(row.creator_amount)}</strong></div><span className={'cem-status '+row.status}>{row.status}</span></article>)}</div>}
    </section>
    <p className="am-security-note">When PayHere is enabled, customer payments are collected into the platform merchant account. Creator payouts are manual bank transfers; the system records the split and prevents withdrawals below your configured threshold. Creator earnings are calculated from the gross listed price; package and subscription revenue is allocated proportionally across included materials. PayHere processing fees are separate platform costs and reduce the owner's net commission.</p>
  </section>
}
export default CreatorEconomyManager
