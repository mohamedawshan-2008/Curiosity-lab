import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './PublicStudyMaterials.css'

function PublicStudyMaterials() {
  const [rows,setRows]=useState([])
  const [session,setSession]=useState(null)
  const [targets,setTargets]=useState({})
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [opening,setOpening]=useState(null)
  useEffect(()=>{
    let active=true
    async function load(){
      const [materials,subjects,courses,chapters,lessons]=await Promise.all([
        supabase.from('study_materials').select('*').eq('status','published').order('display_order').order('created_at',{ascending:false}),
        supabase.from('subjects').select('id,name'),
        supabase.from('courses').select('id,title'),
        supabase.from('chapters').select('id,title'),
        supabase.from('lessons').select('id,title'),
      ])
      if(!active)return
      const failed=[materials,subjects,courses,chapters,lessons].find(r=>r.error)
      if(failed)setError(failed.error.message)
      else{
        const names={}
        ;(subjects.data||[]).forEach(x=>names[x.id]=x.name)
        ;(courses.data||[]).forEach(x=>names[x.id]=x.title)
        ;(chapters.data||[]).forEach(x=>names[x.id]=x.title)
        ;(lessons.data||[]).forEach(x=>names[x.id]=x.title)
        setTargets(names);setRows(materials.data||[])
      }
      setLoading(false)
    }
    load()
    supabase.auth.getSession().then(({data})=>{if(active)setSession(data.session)})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(active){setSession(next);window.setTimeout(()=>{if(active)load()},0)}})
    return()=>{active=false;subscription.unsubscribe()}
  },[])
  async function signIn(){const {error:e}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.href,queryParams:{prompt:'select_account'}}});if(e)setError(e.message)}
  async function openFile(row){
    if(row.external_url){window.open(row.external_url,'_blank','noopener,noreferrer');return}
    if(!row.storage_path)return
    setOpening(row.id);setError('')
    const {data,error:linkError}=await supabase.storage.from('owner-assets').createSignedUrl(row.storage_path,300)
    if(linkError)setError(linkError.message)
    else if(data?.signedUrl)window.open(data.signedUrl,'_blank','noopener,noreferrer')
    setOpening(null)
  }
  return <section className="public-materials"><header className="pmt-hero"><span className="eyebrow">YOUR LEARNING TOOLKIT</span><h1>Study Materials</h1><p>Explore published notes, documents and useful learning resources.</p>{!session&&<button className="pmt-signin" onClick={signIn}>Sign in to access purchased materials</button>}</header>
    {error&&<div className="pmt-error">{error}</div>}
    {loading?<div className="pmt-empty">Loading published resources…</div>:rows.length===0?<div className="pmt-empty">No published study materials are available yet.</div>:<div className="pmt-grid">{rows.map(row=><article className="pmt-card" key={row.id}><span className="pmt-type">{row.resource_type.replace('_',' ')}</span><h2>{row.title}</h2><p>{row.description||'A learning resource from Curiosity Lab.'}</p><small>For: {targets[row.target_id]||row.target_type}</small><button disabled={opening===row.id} onClick={()=>openFile(row)}>{opening===row.id?'Preparing…':row.storage_path?'Open / download ↗':'Open resource ↗'}</button></article>)}</div>}
    <p className="pmt-footnote">Some resources may require an active purchase or entitlement. Access is checked securely when a file is opened.</p>
  </section>
}
export default PublicStudyMaterials
