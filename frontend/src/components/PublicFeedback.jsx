import { useState } from 'react'
import { supabase } from '../lib/supabase'
import './PublicFeedback.css'

function PublicFeedback(){
 const [rating,setRating]=useState(5)
 const [topic,setTopic]=useState('General feedback')
 const [message,setMessage]=useState('')
 const [email,setEmail]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [success,setSuccess]=useState(false)
 async function submit(e){
  e.preventDefault();setBusy(true);setError('');setSuccess(false)
  const {error:e2}=await supabase.from('site_feedback').insert({rating,topic,message:message.trim(),contact_email:email.trim()||null})
  if(e2)setError(e2.message)
  else{setSuccess(true);setMessage('');setEmail('');setRating(5);setTopic('General feedback')}
  setBusy(false)
 }
 return <section className="public-feedback"><header className="pf-hero"><span className="eyebrow">HELP US IMPROVE</span><h1>Your feedback matters.</h1><p>Tell us what works, what could be better, or what you'd love to see next.</p></header><form className="pf-form" onSubmit={submit}><h2>Send feedback</h2><label>How would you rate Curiosity Lab?</label><div className="pf-stars">{[1,2,3,4,5].map(n=><button type="button" key={n} className={rating>=n?'active':''} onClick={()=>setRating(n)} aria-label={n+' stars'}>★</button>)}</div><label>Topic<select value={topic} onChange={e=>setTopic(e.target.value)}><option>General feedback</option><option>Learning content</option><option>Anatomy dictionary</option><option>Study materials</option><option>Community</option><option>Website design</option><option>Bug report</option><option>Feature request</option></select></label><label>Your message<textarea required minLength="5" maxLength="3000" rows="6" value={message} onChange={e=>setMessage(e.target.value)} placeholder="Share your thoughts…"/></label><label>Contact email (optional)<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>{error&&<div className="pf-error">{error}</div>}{success&&<div className="pf-success">Thank you! Your feedback has been received.</div>}<button className="primary-button" disabled={busy||message.trim().length<5}>{busy?'Sending…':'Send feedback →'}</button><small>Your feedback is visible only to the Curiosity Lab owner. You can submit without signing in.</small></form></section>
}
export default PublicFeedback
