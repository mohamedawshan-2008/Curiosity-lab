import { useCallback,useEffect,useState } from 'react'
import { supabase } from '../lib/supabase'
import './FeedbackInbox.css'

function FeedbackInbox(){
  const [tab,setTab]=useState('site')
  const [siteRows,setSiteRows]=useState([])
  const [interactionRows,setInteractionRows]=useState([])
  const [titles,setTitles]=useState({})
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState('')

  const load=useCallback(async()=>{
    setLoading(true);setError('')
    const [site,interactions,identities,materials,submissions]=await Promise.all([
      supabase.from('site_feedback').select('id,rating,topic,message,contact_email,user_id,status,created_at').order('created_at',{ascending:false}).limit(300),
      supabase.from('study_material_interactions').select('id,study_material_id,community_submission_id,interaction_type,rating,comment_text,display_name,is_visible,created_at').order('created_at',{ascending:false}).limit(500),
      supabase.from('study_material_interaction_identities').select('interaction_id,user_email,user_id'),
      supabase.from('study_materials').select('id,title'),
      supabase.from('community_submissions').select('id,title'),
    ])
    const failed=[site,interactions,identities,materials,submissions].find(x=>x.error)
    if(failed)setError(failed.error.message)
    else{
      setSiteRows(site.data||[]);const identityMap=Object.fromEntries((identities.data||[]).map(x=>[x.interaction_id,x]));setInteractionRows((interactions.data||[]).map(x=>({...x,...identityMap[x.id]})))
      const map={}
      ;[...(materials.data||[]),...(submissions.data||[])].forEach(x=>{map[x.id]=x.title})
      setTitles(map)
    }
    setLoading(false)
  },[])
  useEffect(()=>{load()},[load])

  async function markReviewed(row){
    setBusy(row.id);setError('');setNotice('')
    const {error:e}=await supabase.from('site_feedback').update({status:'reviewed'}).eq('id',row.id)
    if(e)setError(e.message);else{setNotice('Feedback marked as reviewed.');await load()}
    setBusy('')
  }
  async function setVisible(row,visible){
    setBusy(row.id);setError('');setNotice('')
    const {error:e}=await supabase.from('study_material_interactions').update({is_visible:visible}).eq('id',row.id)
    if(e)setError(e.message);else{setNotice(visible?'Review made visible.':'Review hidden from the public page.');await load()}
    setBusy('')
  }

  const newCount=siteRows.filter(x=>x.status==='new').length
  const reviewCount=interactionRows.filter(x=>x.interaction_type!=='like').length
  return <section className="feedback-inbox">
    <header className="fi-heading"><div><span className="owner-kicker">VISITOR VOICE</span><h2>Feedback & Reviews</h2><p>All website feedback, material ratings and comments from every account, including other Google accounts.</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></header>
    <div className="fi-tabs">
      <button className={tab==='site'?'active':''} onClick={()=>setTab('site')}>Website feedback <span>{newCount}</span></button>
      <button className={tab==='materials'?'active':''} onClick={()=>setTab('materials')}>Material ratings & comments <span>{reviewCount}</span></button>
    </div>
    {error&&<div className="am-message am-error" role="alert">{error}</div>}
    {notice&&<div className="am-message am-success" role="status">{notice}</div>}
    {loading?<div className="am-empty">Loading feedback…</div>:tab==='site'?(
      siteRows.length===0?<div className="am-empty">No website feedback has been submitted yet.</div>:
      <div className="fi-list">{siteRows.map(row=><article className="fi-card" key={row.id}>
        <div className="fi-card-top"><strong>{'★'.repeat(row.rating)}{'☆'.repeat(5-row.rating)} · {row.topic}</strong><span className={row.status==='new'?'fi-new':'fi-reviewed'}>{row.status}</span></div>
        <p>{row.message}</p><small>{row.contact_email||'No contact email supplied'}{row.user_id?' · Signed-in account':''} · {new Date(row.created_at).toLocaleString()}</small>
        {row.status==='new'&&<button className="am-secondary" disabled={busy===row.id} onClick={()=>markReviewed(row)}>{busy===row.id?'Saving…':'Mark reviewed'}</button>}
      </article>)}</div>
    ):(
      interactionRows.filter(x=>x.interaction_type!=='like').length===0?<div className="am-empty">No material ratings or comments have been submitted yet.</div>:
      <div className="fi-list">{interactionRows.filter(x=>x.interaction_type!=='like').map(row=><article className="fi-card" key={row.id}>
        <div className="fi-card-top"><strong>{row.interaction_type==='rating'?'★'.repeat(row.rating||0)+' · '+(row.rating||0)+'/5 rating':row.display_name||'Visitor comment'}</strong><span className={row.is_visible?'fi-reviewed':'fi-new'}>{row.is_visible?'visible':'hidden'}</span></div>
        <h3>{titles[row.study_material_id||row.community_submission_id]||'Study material'}</h3>
        {row.interaction_type==='comment'&&<p>{row.comment_text}</p>}
        <small>{row.display_name||'Visitor'} · {row.user_email||'No account email captured'} · {new Date(row.created_at).toLocaleString()}</small>
        <button className="am-secondary" disabled={busy===row.id} onClick={()=>setVisible(row,!row.is_visible)}>{busy===row.id?'Saving…':row.is_visible?'Hide from public page':'Publish review'}</button>
      </article>)}</div>
    )}
    <p className="am-security-note">This private inbox is owner-only. Visitors' ratings and comments are read from the shared material interaction feed; website feedback is stored separately.</p>
  </section>
}
export default FeedbackInbox
