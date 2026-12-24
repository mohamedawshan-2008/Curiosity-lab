import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './PublicCommunity.css'

const MAX_FILE_SIZE = 50 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set(['application/pdf','image/jpeg','image/png','image/webp','audio/mpeg','audio/wav','audio/ogg','audio/mp4','audio/x-m4a','video/mp4','video/webm','video/quicktime'])
const initialContribution = { title: '', author_name: '', description: '', category: 'Biology', source_url: '', external_url: '' }
function getAnonymousVoterToken() {
  try {
    const key = 'curiosity-lab-anonymous-voter'
    let token = window.localStorage.getItem(key)
    if (!token) { token = crypto.randomUUID(); window.localStorage.setItem(key, token) }
    return token
  } catch {
    return crypto.randomUUID()
  }
}
function safeName(name) { return name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g,'-').slice(-120) || 'contribution' }

function PublicCommunity() {
  const [posts,setPosts]=useState([])
  const [comments,setComments]=useState({})
  const [ratings,setRatings]=useState({})
  const [session,setSession]=useState(null)
  const [canSubmit,setCanSubmit]=useState(false)
  const [drafts,setDrafts]=useState({})
  const [contribution,setContribution]=useState(initialContribution)
  const [selectedFile,setSelectedFile]=useState(null)
  const [rightsConfirmed,setRightsConfirmed]=useState(false)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')

  async function checkContributor(sessionValue) {
    if (!sessionValue) { setCanSubmit(false); return }
    const { data, error: permissionError } = await supabase.rpc('curiosity_lab_can_submit')
    setCanSubmit(!permissionError && Boolean(data))
  }

  useEffect(()=>{
    let active=true
    async function load(){
      const {data,error:loadError}=await supabase.from('community_submissions').select('id,title,author_name,description,category,source_url,external_url,file_path,created_at').eq('status','published').order('created_at',{ascending:false}).limit(100)
      if(!active)return
      if(loadError){setError(loadError.message);setLoading(false);return}
      const items=data||[]
      setPosts(items)
      const [commentResults,ratingResults]=await Promise.all([
        items.length?supabase.from('community_comments').select('id,submission_id,comment_text,display_name,created_at').in('submission_id',items.map(x=>x.id)).eq('is_visible',true).order('created_at',{ascending:true}):Promise.resolve({data:[]}),
        items.length?supabase.from('community_ratings').select('submission_id,rating').in('submission_id',items.map(x=>x.id)).eq('is_visible',true):Promise.resolve({data:[]}),
      ])
      if(!active)return
      const cm={};(commentResults.data||[]).forEach(x=>(cm[x.submission_id]??=[]).push(x));setComments(cm)
      const rt={};(ratingResults.data||[]).forEach(x=>{rt[x.submission_id]??={sum:0,count:0};rt[x.submission_id].sum+=x.rating;rt[x.submission_id].count+=1});setRatings(rt)
      setLoading(false)
    }
    supabase.auth.getSession().then(({data})=>{if(active){setSession(data.session);checkContributor(data.session)}})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(active){setSession(next);window.setTimeout(()=>{if(active)checkContributor(next)},0)}})
    load()
    return()=>{active=false;subscription.unsubscribe()}
  },[])

  async function login(){
    setError('');setNotice('')
    const {error:e}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.href,queryParams:{prompt:'select_account'}}})
    if(e)setError(e.message)
  }
  function changeContribution(key,value){setContribution(v=>({...v,[key]:value}))}

  async function submitContribution(event){
    event.preventDefault()
    if(!session){await login();return}
    if(!canSubmit){setError('Contributor access has not been granted to this Google account yet.');return}
    if(!rightsConfirmed){setError('Please confirm that you own this work or have permission to share it.');return}
    if(!selectedFile&&!contribution.external_url.trim()){setError('Attach a file or provide an external resource URL.');return}
    for(const key of ['source_url','external_url']){
      const value=contribution[key].trim()
      if(value){try{const url=new URL(value);if(!['http:','https:'].includes(url.protocol))throw new Error()}catch{setError('Enter a valid http or https URL.');return}}
    }
    if(selectedFile&&(!ALLOWED_MIME_TYPES.has(selectedFile.type)||selectedFile.size>MAX_FILE_SIZE)){setError('Use an allowed PDF, image, audio or video file up to 50 MB.');return}
    setBusy('contribution');setError('');setNotice('')
    const user=session.user
    const author=contribution.author_name.trim()||user.user_metadata?.full_name||user.user_metadata?.name||user.email?.split('@')[0]||'Community member'
    const {data:created,error:createError}=await supabase.from('community_submissions').insert({
      title:contribution.title.trim(),author_name:author,description:contribution.description.trim(),
      category:contribution.category,source_url:contribution.source_url.trim()||null,
      external_url:contribution.external_url.trim()||null,licence_status:'original_or_permission_granted',
      uploader_email:user.email,status:'pending',user_id:user.id,
    }).select('id').single()
    if(createError){setError(createError.message);setBusy('');return}
    if(selectedFile){
      const path=user.id+'/'+created.id+'/'+safeName(selectedFile.name)
      const {error:uploadError}=await supabase.storage.from('community-submissions').upload(path,selectedFile,{contentType:selectedFile.type,cacheControl:'3600',upsert:false})
      if(uploadError){setError('Your submission was created, but the file upload failed: '+uploadError.message);setBusy('');return}
      const {error:pathError}=await supabase.from('community_submissions').update({file_path:path}).eq('id',created.id)
      if(pathError){setError('The file uploaded, but its submission link could not be saved. Please contact the owner.');setBusy('');return}
    }
    setContribution(initialContribution);setSelectedFile(null);setRightsConfirmed(false)
    setNotice('Your contribution has been submitted for owner review. It will appear publicly only after approval.')
    setBusy('')
  }

  async function submitComment(post){
    if(!session){await login();return}
    const text=(drafts[post.id]||'').trim()
    if(!text)return
    setBusy(post.id);setError('');setNotice('')
    const user=session.user
    const displayName=user.user_metadata?.full_name||user.user_metadata?.name||user.email?.split('@')[0]||'Community member'
    const {error:e}=await supabase.from('community_comments').insert({submission_id:post.id,comment_text:text,display_name:displayName,commenter_email:user.email,user_id:user.id})
    if(e)setError(e.code==='23505'?'This comment has already been submitted.':e.message)
    else{setDrafts(v=>({...v,[post.id]:''}));setNotice('Your comment has been submitted. It will appear when visible under the community rules.');const {data}=await supabase.from('community_comments').select('id,submission_id,comment_text,display_name,created_at').eq('submission_id',post.id).eq('is_visible',true).order('created_at');setComments(v=>({...v,[post.id]:data||[]}))}
    setBusy('')
  }
  async function openAttachment(post){
    if(!post.file_path)return
    setBusy(post.id);setError('')
    const {data,error:e}=await supabase.storage.from('community-submissions').createSignedUrl(post.file_path,300)
    if(e)setError(e.message)
    else if(data?.signedUrl)window.open(data.signedUrl,'_blank','noopener,noreferrer')
    setBusy('')
  }
  async function rate(post,value){
    setBusy(post.id);setError('');setNotice('')
    const userId=session?.user?.id||null
    const voterToken=userId||getAnonymousVoterToken()
    const {error:e}=await supabase.from('community_ratings').insert({submission_id:post.id,rating:value,voter_token:voterToken,user_id:userId})
    if(e)setError(e.code==='23505'?'You have already rated this contribution from this browser profile.':e.message)
    else{setNotice('Thanks for rating this contribution.');setRatings(v=>({...v,[post.id]:{sum:(v[post.id]?.sum||0)+value,count:(v[post.id]?.count||0)+1}}))}
    setBusy('')
  }

  return <section className="public-community"><header className="pc-hero"><span className="eyebrow">KNOWLEDGE GROWS WHEN SHARED</span><h1>Community</h1><p>Explore knowledge shared by the Curiosity Lab community.</p><div className="pc-disclaimer">Community contributions are provided by their uploaders. Curiosity Lab does not guarantee or take responsibility for the accuracy, completeness or reliability of user-submitted material. Please verify information before relying on it.</div></header>
    {error&&<div className="pc-message pc-error">{error}</div>}{notice&&<div className="pc-message">{notice}</div>}
    {!session&&<div className="pc-signin"><span>Want to join the discussion or submit a contribution?</span><button onClick={login}>Continue with Google</button></div>}
    {session&&!canSubmit&&<div className="pc-access-note">You're signed in with Google. Contribution uploads are available to accounts approved by the Curiosity Lab owner. Your account does not have contributor permission yet.</div>}
    {session&&canSubmit&&<form className="pc-submit-form" onSubmit={submitContribution}><h2>Share a contribution</h2><p>All submissions enter the moderation queue before they can appear publicly.</p><label>Title<input required maxLength="160" value={contribution.title} onChange={e=>changeContribution('title',e.target.value)}/></label><label>Display name<input value={contribution.author_name} onChange={e=>changeContribution('author_name',e.target.value)} placeholder="Your name (optional)"/></label><label>Category<select value={contribution.category} onChange={e=>changeContribution('category',e.target.value)}>{['Biology','Physics','Chemistry','Anatomy','Technology','General Science','Other'].map(x=><option key={x}>{x}</option>)}</select></label><label>Description<textarea required rows="3" maxLength="3000" value={contribution.description} onChange={e=>changeContribution('description',e.target.value)}/></label><label>Upload file<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.mp3,.wav,.ogg,.m4a,.mp4,.webm,.mov,application/pdf,image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a,video/mp4,video/webm,video/quicktime" onChange={e=>setSelectedFile(e.target.files?.[0]||null)}/><small>{selectedFile?selectedFile.name:'PDF, image, audio or video · maximum 50 MB'}</small></label><label>External resource URL (optional)<input type="url" value={contribution.external_url} onChange={e=>changeContribution('external_url',e.target.value)} placeholder="https://…"/></label><label>Source / reference URL (optional)<input type="url" value={contribution.source_url} onChange={e=>changeContribution('source_url',e.target.value)} placeholder="https://…"/></label><label className="pc-rights"><input type="checkbox" checked={rightsConfirmed} onChange={e=>setRightsConfirmed(e.target.checked)}/> I confirm this is my original work or I have permission to share it.</label><button className="pc-submit-button" disabled={busy==='contribution'}>{busy==='contribution'?'Submitting…':'Submit for review'}</button></form>}
    {loading?<div className="pc-empty">Loading community contributions…</div>:posts.length===0?<div className="pc-empty">No approved community contributions have been published yet.</div>:<div className="pc-grid">{posts.map(post=>{const rating=ratings[post.id];return <article className="pc-card" key={post.id}><div className="pc-card-top"><span>{post.category}</span><small>{new Date(post.created_at).toLocaleDateString()}</small></div><h2>{post.title}</h2><p className="pc-description">{post.description}</p><div className="pc-author">Shared by {post.author_name}</div><div className="pc-resource-links">{post.source_url&&<a href={post.source_url} target="_blank" rel="noreferrer">Source ↗</a>}{post.external_url&&<a href={post.external_url} target="_blank" rel="noreferrer">Open resource ↗</a>}{post.file_path&&<button className="pc-attachment" disabled={busy===post.id} onClick={()=>openAttachment(post)}>{busy===post.id?'Preparing file…':'Open attachment ↗'}</button>}</div><div className="pc-rating"><span>{rating?.count?((rating.sum/rating.count).toFixed(1)+' ★ · '+rating.count+' ratings'):'No ratings yet'}</span><div>{[1,2,3,4,5].map(n=><button key={n} disabled={busy===post.id} aria-label={'Rate '+n+' out of 5'} onClick={()=>rate(post,n)}>{n}★</button>)}</div></div><div className="pc-comments"><h3>Discussion ({comments[post.id]?.length||0})</h3>{(comments[post.id]||[]).map(c=><div className="pc-comment" key={c.id}><strong>{c.display_name}</strong><p>{c.comment_text}</p><small>{new Date(c.created_at).toLocaleString()}</small></div>)}<textarea rows="2" value={drafts[post.id]||''} onChange={e=>setDrafts(v=>({...v,[post.id]:e.target.value}))} placeholder={session?'Share a constructive comment…':'Sign in with Google to comment'} /><button className="pc-comment-submit" disabled={busy===post.id||!(drafts[post.id]||'').trim()} onClick={()=>submitComment(post)}>{busy===post.id?'Sending…':'Post comment'}</button></div></article>})}</div>}
    <p className="pc-footnote">Ratings are anonymous and limited to one vote per browser profile. Comments require Google sign-in. Contributions require owner-approved contributor access and are reviewed before publication.</p>
  </section>
}
export default PublicCommunity
