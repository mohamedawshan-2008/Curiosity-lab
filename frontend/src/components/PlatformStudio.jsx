import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './OwnerTools.css'

function PlatformStudio() {
  const [tab,setTab]=useState('content')
  const [content,setContent]=useState([])
  const [feedback,setFeedback]=useState([])
  const [key,setKey]=useState('')
  const [value,setValue]=useState(JSON.stringify({}, null, 2))
  const [editing,setEditing]=useState(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [saving,setSaving]=useState(false)
  const load=useCallback(async()=>{
    setLoading(true);setError('')
    const [a,b]=await Promise.all([
      supabase.from('app_content').select('*').order('content_key'),
      supabase.from('site_feedback').select('*').order('created_at',{ascending:false}).limit(150)
    ])
    const failed=[a,b].find(x=>x.error)
    if(failed)setError(failed.error.message)
    else{setContent(a.data||[]);setFeedback(b.data||[])}
    setLoading(false)
  },[])
  useEffect(()=>{load()},[load])
  function startEdit(row){setEditing(row.content_key);setKey(row.content_key);setValue(JSON.stringify(row.content_value,null,2));setTab('content')}
  async function saveContent(e){
    e.preventDefault();setSaving(true);setError('');setNotice('')
    let parsed
    try{parsed=JSON.parse(value)}catch{setError('Content value must be valid JSON.');setSaving(false);return}
    const {error:e2}=await supabase.from('app_content').upsert({content_key:key.trim(),content_value:parsed},{onConflict:'content_key'})
    if(e2)setError(e2.message)
    else{setNotice('Site content saved.');setEditing(null);setKey('');setValue(JSON.stringify({}, null, 2));await load()}
    setSaving(false)
  }
  async function markReviewed(row){
    const {error:e}=await supabase.from('site_feedback').update({status:'reviewed'}).eq('id',row.id)
    if(e)setError(e.message);else{setNotice('Feedback marked as reviewed.');await load()}
  }
  return <section className="ot-wrap">
    <header className="ot-heading"><div><span className="owner-kicker">PLATFORM CONFIGURATION</span><h2>Design Studio & Feedback</h2><p>Manage structured site content and visitor feedback without changing the visual design.</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></header>
    <div className="ot-tabs"><button className={tab==='content'?'active':''} onClick={()=>setTab('content')}>Site content</button><button className={tab==='feedback'?'active':''} onClick={()=>setTab('feedback')}>Visitor feedback <span>{feedback.filter(x=>x.status==='new').length}</span></button></div>
    {error&&<div className="am-message am-error">{error}</div>}{notice&&<div className="am-message am-success">{notice}</div>}
    {tab==='content'?<div className="ot-content-grid"><div className="ot-panel"><h3>{editing?'Edit content record':'Add content record'}</h3><form onSubmit={saveContent}><label>Content key<input value={key} onChange={e=>setKey(e.target.value)} placeholder="home.hero" required disabled={!!editing}/></label><label>JSON content value<textarea rows="12" value={value} onChange={e=>setValue(e.target.value)} required spellCheck="false"/></label><div className="ot-actions"><button type="button" className="am-secondary" onClick={()=>{setEditing(null);setKey('');setValue(JSON.stringify({}, null, 2))}}>Clear</button><button className="am-primary" disabled={saving}>{saving?'Saving…':'Save content'}</button></div></form></div><div className="ot-panel"><div className="ot-panel-title"><h3>Stored content</h3><span>{content.length} keys</span></div>{loading?<p className="ot-muted">Loading…</p>:content.length===0?<p className="ot-muted">No structured content has been added yet.</p>:content.map(row=><article className="ot-content-row" key={row.content_key}><div><strong>{row.content_key}</strong><small>Updated {new Date(row.updated_at).toLocaleString()}</small><pre>{JSON.stringify(row.content_value,null,2)}</pre></div><button onClick={()=>startEdit(row)}>Edit</button></article>)}</div></div>:<div className="ot-panel"><div className="ot-panel-title"><h3>Visitor feedback</h3><span>{feedback.length} records · latest 150</span></div>{loading?<p className="ot-muted">Loading…</p>:feedback.length===0?<p className="ot-muted">No visitor feedback yet.</p>:<div className="ot-feedback-list">{feedback.map(row=><article key={row.id} className="ot-feedback"><div className="ot-feedback-top"><strong>{'★'.repeat(row.rating)}{'☆'.repeat(5-row.rating)} · {row.topic}</strong><span className={row.status==='new'?'ot-new':'ot-reviewed'}>{row.status}</span></div><p>{row.message}</p><small>{row.contact_email||'No contact email'} · {new Date(row.created_at).toLocaleString()}</small>{row.status==='new'&&<button className="am-secondary" onClick={()=>markReviewed(row)}>Mark reviewed</button>}</article>)}</div>}</div>}
    <p className="am-security-note">All changes are protected by the existing owner-only Supabase policies. Content values are stored as JSON and are not automatically injected into the public site until a public component is wired to that key.</p>
  </section>
}
export default PlatformStudio
