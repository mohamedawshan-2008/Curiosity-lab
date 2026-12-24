import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './PublicStudyMaterials.css'

const MAX_FILE_SIZE = 50 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set(['application/pdf','image/jpeg','image/png','image/webp','audio/mpeg','audio/wav','audio/ogg','audio/mp4','audio/x-m4a','video/mp4','video/webm','video/quicktime'])
const EMPTY_SUBMISSION = { title: '', author_name: '', uploader_email: '', description: '', category: 'Anatomy', source_url: '', external_url: '', access_type: 'free', requested_price: '0' }

function getVisitorToken() {
  const key = 'curiosity-lab-material-visitor'
  try {
    let token = window.localStorage.getItem(key)
    if (!token) { token = crypto.randomUUID(); window.localStorage.setItem(key, token) }
    return token
  } catch { return crypto.randomUUID() }
}
function safeName(name) { return name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-120) || 'material' }
function validUrl(value) {
  if (!value.trim()) return true
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}

function PublicStudyMaterials({ onSignIn }) {
  const [rows, setRows] = useState([])
  const [targets, setTargets] = useState({})
  const [engagement, setEngagement] = useState({})
  const [session, setSession] = useState(null)
  const [creatorSettings, setCreatorSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [drafts, setDrafts] = useState({})
  const [commentNames, setCommentNames] = useState({})
  const [showSubmit, setShowSubmit] = useState(false)
  const [submission, setSubmission] = useState(EMPTY_SUBMISSION)
  const [selectedFile, setSelectedFile] = useState(null)
  const [rightsConfirmed, setRightsConfirmed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    const [catalog, subjects, courses, chapters, lessons, marketplace] = await Promise.all([
      supabase.rpc('get_public_study_material_catalog'),
      supabase.from('subjects').select('id,name'), supabase.from('courses').select('id,title'),
      supabase.from('chapters').select('id,title'), supabase.from('lessons').select('id,title'),
      supabase.from('creator_marketplace_settings').select('owner_commission_percent,minimum_material_price_lkr').eq('id',1).maybeSingle(),
    ])
    const failed = [catalog, subjects, courses, chapters, lessons, marketplace].find(x => x.error)
    if (failed) { setError(failed.error.message); setLoading(false); return }
    const names = {}
    ;(subjects.data||[]).forEach(x => { names[x.id] = x.name })
    ;(courses.data||[]).forEach(x => { names[x.id] = x.title })
    ;(chapters.data||[]).forEach(x => { names[x.id] = x.title })
    ;(lessons.data||[]).forEach(x => { names[x.id] = x.title })
    const combined = (catalog.data||[]).map(x=>({...x,views:x.view_count||0}))
      .sort((a,b)=>(b.views-a.views)||(new Date(b.created_at)-new Date(a.created_at)))
    setTargets(names); setRows(combined); setCreatorSettings(marketplace.data||null)
    const materialIds=combined.filter(x=>x.feed_kind==='owner').map(x=>x.id)
    const submissionIds=combined.filter(x=>x.feed_kind==='community').map(x=>x.id)
    const [mi,ci]=await Promise.all([
      materialIds.length?supabase.from('study_material_interactions').select('id,study_material_id,community_submission_id,interaction_type,rating,comment_text,display_name,created_at').in('study_material_id',materialIds):Promise.resolve({data:[]}),
      submissionIds.length?supabase.from('study_material_interactions').select('id,study_material_id,community_submission_id,interaction_type,rating,comment_text,display_name,created_at').in('community_submission_id',submissionIds):Promise.resolve({data:[]}),
    ])
    const grouped={}
    ;[...(mi.data||[]),...(ci.data||[])].forEach(item=>{
      const id=item.study_material_id||item.community_submission_id
      grouped[id]||={likes:0,ratingSum:0,ratingCount:0,comments:[]}
      if(item.interaction_type==='like')grouped[id].likes++
      if(item.interaction_type==='rating'){grouped[id].ratingSum+=item.rating;grouped[id].ratingCount++}
      if(item.interaction_type==='comment')grouped[id].comments.push(item)
    })
    setEngagement(grouped); setLoading(false)
  }, [])

  useEffect(() => {
    let active=true
    supabase.auth.getSession().then(({data})=>{if(active){setSession(data.session);if(data.session?.user?.email)setSubmission(v=>({...v,uploader_email:v.uploader_email||data.session.user.email}))}})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(active){setSession(next);if(next?.user?.email)setSubmission(v=>({...v,uploader_email:v.uploader_email||next.user.email}))}})
    load()
    return ()=>{active=false;subscription.unsubscribe()}
  },[load])

  function changeSubmission(key,value){setSubmission(v=>({...v,[key]:value}))}

  async function submitMaterial(event){
    event.preventDefault();setError('');setNotice('')
    if(!rightsConfirmed){setError('Please confirm that you own this material or have permission to share it.');return}
    const isPaid=submission.access_type==='paid'
    const requestedPrice=isPaid?Number(submission.requested_price):0
    if(isPaid&&!session){setError('Sign in with Google before submitting a paid material so your creator earnings can be assigned to your account.');return}
    if(isPaid&&(!Number.isFinite(requestedPrice)||requestedPrice<=0)){setError('Enter a valid price greater than zero.');return}
    if(isPaid&&(creatorSettings?.owner_commission_percent==null||creatorSettings?.minimum_material_price_lkr==null)){setError('Paid submissions are not available until the owner configures marketplace terms.');return}
    if(isPaid){
      const {data:latestTerms,error:termsError}=await supabase.from('creator_marketplace_settings').select('owner_commission_percent,minimum_material_price_lkr').eq('id',1).maybeSingle()
      if(termsError){setError(termsError.message);return}
      if(Number(latestTerms?.owner_commission_percent)!==Number(creatorSettings.owner_commission_percent)||Number(latestTerms?.minimum_material_price_lkr)!==Number(creatorSettings.minimum_material_price_lkr)){
        setCreatorSettings(latestTerms||null)
        setError('The marketplace terms changed while you were preparing this submission. Review the updated commission and minimum price, then submit again.')
        return
      }
    }
    if(isPaid&&requestedPrice<Number(creatorSettings.minimum_material_price_lkr)){setError('The minimum allowed material price is LKR '+Number(creatorSettings.minimum_material_price_lkr).toLocaleString()+'.');return}
    if(!submission.title.trim()||!submission.author_name.trim()||!submission.uploader_email.trim()||!submission.description.trim()){setError('Complete the title, display name, email and description.');return}
    if(!validUrl(submission.source_url)||!validUrl(submission.external_url)){setError('Enter valid http or https links.');return}
    if(!selectedFile&&!submission.external_url.trim()){setError('Attach a file or provide an external resource URL.');return}
    if(selectedFile&&(!ALLOWED_MIME_TYPES.has(selectedFile.type)||selectedFile.size>MAX_FILE_SIZE)){setError('Use an allowed PDF, image, audio or video file up to 50 MB.');return}
    setBusy('submit')
    let filePath=null
    if(selectedFile){
      const id=crypto.randomUUID()
      filePath='public-inbox/'+id+'/'+safeName(selectedFile.name)
      const {error:uploadError}=await supabase.storage.from('community-submissions').upload(filePath,selectedFile,{contentType:selectedFile.type,cacheControl:'3600',upsert:false})
      if(uploadError){setError('Upload failed: '+uploadError.message);setBusy('');return}
    }
    const payload={
      title:submission.title.trim(),author_name:submission.author_name.trim(),description:submission.description.trim(),
      category:submission.category,source_url:submission.source_url.trim()||null,external_url:submission.external_url.trim()||null,
      file_path:filePath,uploader_email:submission.uploader_email.trim(),licence_status:'original_or_permission_granted',
      requested_price:requestedPrice,access_type:isPaid?'paid':'free',
      status:'pending',user_id:session?.user?.id||null,
    }
    const {error:insertError}=await supabase.from('community_submissions').insert(payload)
    if(insertError)setError(insertError.message)
    else{setSubmission({...EMPTY_SUBMISSION,uploader_email:session?.user?.email||''});setSelectedFile(null);setRightsConfirmed(false);setShowSubmit(false);setNotice('Thank you! Your material and proposed price have been sent to the owner for review. It will appear in the library only after approval.')}
    setBusy('')
  }

  async function openMaterial(row){
    setBusy(row.id);setError('');setNotice('')
    const targetType=row.feed_kind==='owner'?'study_material':'community_submission'
    const {data:allowed,error:accessError}=await supabase.rpc('curiosity_lab_can_access_content',{p_target_type:targetType,p_target_id:row.id})
    if(accessError){setError(accessError.message);setBusy('');return}
    if(!allowed){setError('This is a paid material. Sign in and purchase access from the Pricing page.');setBusy('');return}
    const table=row.feed_kind==='owner'?'study_materials':'community_submissions'
    const fields=row.feed_kind==='owner'?'storage_path,external_url':'file_path,external_url'
    const {data:resource,error:resourceError}=await supabase.from(table).select(fields).eq('id',row.id).single()
    if(resourceError){setError(resourceError.message);setBusy('');return}
    const args=row.feed_kind==='owner'?{p_study_material_id:row.id,p_community_submission_id:null}:{p_study_material_id:null,p_community_submission_id:row.id}
    const {error:viewError}=await supabase.rpc('record_study_material_view',args)
    if(viewError){setError(viewError.message);setBusy('');return}
    let url=resource.external_url||null
    const storagePath=row.feed_kind==='owner'?resource.storage_path:resource.file_path
    if(!url&&storagePath){
      const bucket=row.feed_kind==='owner'?'owner-assets':'community-submissions'
      const {data,error:linkError}=await supabase.storage.from(bucket).createSignedUrl(storagePath,300)
      if(linkError){setError(linkError.message);setBusy('');return}
      url=data?.signedUrl
    }
    if(url)window.open(url,'_blank','noopener,noreferrer')
    setRows(v=>v.map(x=>x.id===row.id?{...x,views:x.views+1}:x).sort((a,b)=>(b.views-a.views)||(new Date(b.created_at)-new Date(a.created_at))))
    setBusy('')
  }

  async function reactTo(row,type,value=null){
    setBusy(row.id);setError('');setNotice('')
    const {error:insertError}=await supabase.from('study_material_interactions').insert({
      study_material_id:row.feed_kind==='owner'?row.id:null,
      community_submission_id:row.feed_kind==='community'?row.id:null,
      interaction_type:type,rating:value,visitor_token:getVisitorToken(),user_id:session?.user?.id||null,
    })
    if(insertError)setError(insertError.code==='23505'?(type==='like'?'You have already liked this material.':'You have already rated this material.'):insertError.message)
    else{setNotice(type==='like'?'You liked this material.':'Thanks for rating this material.');await load()}
    setBusy('')
  }

  async function comment(row){
    const commentText=(drafts[row.id]||'').trim()
    const displayName=(commentNames[row.id]||session?.user?.user_metadata?.full_name||session?.user?.email?.split('@')[0]||'').trim()
    if(!displayName||!commentText){setError('Enter your name and a comment.');return}
    if(!session){setError('Sign in with Google before posting a comment.');return}
    setBusy(row.id);setError('');setNotice('')
    const {error:commentError}=await supabase.from('study_material_interactions').insert({
      study_material_id:row.feed_kind==='owner'?row.id:null,
      community_submission_id:row.feed_kind==='community'?row.id:null,
      interaction_type:'comment',comment_text:commentText,display_name:displayName,
      visitor_token:getVisitorToken(),user_id:session?.user?.id||null,
    })
    if(commentError)setError(commentError.message)
    else{setDrafts(v=>({...v,[row.id]:''}));setNotice('Comment posted.');await load()}
    setBusy('')
  }

  return <section className="public-materials">
    <header className="pmt-hero">
      <span className="eyebrow">YOUR LEARNING TOOLKIT</span><h1>Study Materials</h1>
      <p>One shared library for Curiosity Lab resources and materials submitted by the community. Popular resources appear first.</p>
      <button className="pmt-submit-toggle" onClick={()=>setShowSubmit(v=>!v)}>{showSubmit?'Close submission form':'＋ Send a study material'}</button>
      {showSubmit&&<form className="pmt-submit-form" onSubmit={submitMaterial}>
        <h2>Submit a material for review</h2><p>Your submission is private until the owner reviews and publishes it.</p>
        <label>Material title<input maxLength="160" required value={submission.title} onChange={e=>changeSubmission('title',e.target.value)}/></label>
        <div className="pmt-form-grid">
          <label>Your display name<input maxLength="80" required value={submission.author_name} onChange={e=>changeSubmission('author_name',e.target.value)}/></label>
          <label>Email address<input type="email" maxLength="254" required value={submission.uploader_email} onChange={e=>changeSubmission('uploader_email',e.target.value)}/></label>
          <label>Category<select value={submission.category} onChange={e=>changeSubmission('category',e.target.value)}>{['Anatomy','Biology','Physics','Chemistry','Technology','General Science','Other'].map(x=><option key={x}>{x}</option>)}</select></label>
        </div>
        <label>Description<textarea rows="3" maxLength="3000" required value={submission.description} onChange={e=>changeSubmission('description',e.target.value)}/></label>
        {!session&&<div className="pmt-creator-terms">Anyone can submit a free material. To set a price and receive earnings, sign in with Google before completing this form. <button type="button" onClick={onSignIn}>Sign in with Google</button></div>}
        {session&&(creatorSettings?.owner_commission_percent==null||creatorSettings?.minimum_material_price_lkr==null)&&<div className="pmt-creator-terms">Paid submissions are temporarily unavailable until the owner configures the commission and minimum material price. Free submissions are open.</div>}
        <label>Access and price<select value={submission.access_type} onChange={e=>changeSubmission('access_type',e.target.value)}><option value="free">Free</option><option value="paid" disabled={!session||creatorSettings?.owner_commission_percent==null||creatorSettings?.minimum_material_price_lkr==null}>Paid</option></select></label>
        {submission.access_type==='paid'&&<><label>Your price (LKR)<input type="number" min={creatorSettings?.minimum_material_price_lkr||0.01} step="0.01" required value={submission.requested_price} onChange={e=>changeSubmission('requested_price',e.target.value)}/></label>{creatorSettings?.owner_commission_percent!=null&&<div className="pmt-creator-terms">Curiosity Lab receives {creatorSettings.owner_commission_percent}% of each sale. You receive {100-Number(creatorSettings.owner_commission_percent)}% before payment-provider fees. For packages, your share is allocated in proportion to your material's listed price. Minimum price: LKR {Number(creatorSettings.minimum_material_price_lkr).toLocaleString()}.</div>}</>}

        <label>Upload a file<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.mp3,.wav,.ogg,.m4a,.mp4,.webm,.mov,application/pdf,image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a,video/mp4,video/webm,video/quicktime" onChange={e=>setSelectedFile(e.target.files?.[0]||null)}/><small>{selectedFile?selectedFile.name:'PDF, image, audio or video · maximum 50 MB'}</small></label>
        <label>External resource URL (optional)<input type="url" value={submission.external_url} onChange={e=>changeSubmission('external_url',e.target.value)} placeholder="https://…"/></label>
        <label>Source / reference URL (optional)<input type="url" value={submission.source_url} onChange={e=>changeSubmission('source_url',e.target.value)} placeholder="https://…"/></label>
        <label className="pmt-rights"><input type="checkbox" checked={rightsConfirmed} onChange={e=>setRightsConfirmed(e.target.checked)}/> I confirm this is my original work or I have permission to share it.</label>
        <button type="submit" disabled={busy==='submit'}>{busy==='submit'?'Sending…':'Send to owner for review'}</button>
      </form>}
    </header>
    {error&&<div className="pmt-error" role="alert">{error}</div>}{notice&&<div className="pmt-notice" role="status">{notice}</div>}
    {loading?<div className="pmt-empty">Loading the shared material library…</div>:rows.length===0?<div className="pmt-empty">No published study materials yet. You can be the first to share one.</div>:<div className="pmt-grid">{rows.map(row=>{
      const stats=engagement[row.id]||{likes:0,ratingSum:0,ratingCount:0,comments:[]}
      return <article className="pmt-card" key={row.feed_kind+row.id}>
        <div className="pmt-card-top"><span className="pmt-type">{row.resource_type?.replace('_',' ')||'resource'}</span><small>◉ {(row.views||0).toLocaleString()} views</small></div>
        <h2>{row.title}</h2><p>{row.description||'A learning resource from Curiosity Lab.'}</p>
        <small>{row.feed_kind==='owner'?'Curiosity Lab':'Shared by '+row.author_name} · {row.feed_kind==='owner'?(targets[row.target_id]||row.target_type):row.category}</small>
        <span className="pmt-access-label">{row.access_type==='paid'?'Paid · LKR '+Number(row.price||0).toLocaleString():'Free'}</span>
        {row.access_type==='paid'&&<a className="pmt-buy-link" href="/pricing">View pricing and get access ↗</a>}
        <button className="pmt-open" disabled={busy===row.id} onClick={()=>openMaterial(row)}>{busy===row.id?'Preparing…':'Open resource ↗'}</button>
        <div className="pmt-engagement">
          <button disabled={busy===row.id} onClick={()=>reactTo(row,'like')}>♡ Like · {stats.likes}</button>
          <span>{stats.ratingCount?(stats.ratingSum/stats.ratingCount).toFixed(1)+' / 5 · '+stats.ratingCount+' ratings':'No ratings yet'}</span>
          <div className="pmt-rate">{[1,2,3,4,5].map(n=><button key={n} disabled={busy===row.id} onClick={()=>reactTo(row,'rating',n)} aria-label={'Rate '+n+' out of 5'}>{n}★</button>)}</div>
        </div>
        <div className="pmt-comments"><strong>Comments ({stats.comments.length})</strong>
          {stats.comments.map(c=><div className="pmt-comment" key={c.id}><b>{c.display_name}</b><p>{c.comment_text}</p><small>{new Date(c.created_at).toLocaleDateString()}</small></div>)}
          <input value={commentNames[row.id]??(session?.user?.user_metadata?.full_name||'')} onChange={e=>setCommentNames(v=>({...v,[row.id]:e.target.value}))} placeholder="Your name" maxLength={80}/>
          <textarea rows="2" maxLength={2000} value={drafts[row.id]||''} onChange={e=>setDrafts(v=>({...v,[row.id]:e.target.value}))} placeholder="Write a comment…"/>
          <button className="pmt-comment-submit" disabled={busy===row.id||!(drafts[row.id]||'').trim()} onClick={()=>comment(row)}>Post comment</button>
        </div>
      </article>
    })}</div>}
    <p className="pmt-footnote">Community submissions are reviewed by the owner before publication. User-submitted material is provided by its uploader; please verify accuracy and respect copyright.</p>
  </section>
}
export default PublicStudyMaterials
