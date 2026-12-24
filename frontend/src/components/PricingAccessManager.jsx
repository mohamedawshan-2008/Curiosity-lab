import { useCallback,useEffect,useState } from 'react'
import { supabase } from '../lib/supabase'
import './OwnerTools.css'

const TARGETS=[['subject','subjects','name'],['course','courses','title'],['chapter','chapters','title'],['lesson','lessons','title'],['study_material','study_materials','title'],['community_submission','community_submissions','title'],['quiz','quizzes','title']]
function PricingAccessManager(){
 const [tab,setTab]=useState('access')
 const [items,setItems]=useState({targets:{},products:[],plans:[],rules:[],discounts:[],planLinks:[]})
 const [editor,setEditor]=useState(null)
 const [loading,setLoading]=useState(true)
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [linkPlanId,setLinkPlanId]=useState('')
 const [linkProductId,setLinkProductId]=useState('')
 const load=useCallback(async()=>{
  setLoading(true);setError('')
  const results=await Promise.all([
   ...TARGETS.map(([,table,field])=>supabase.from(table).select('id,'+field).order('created_at',{ascending:false}).limit(1000)),
   supabase.from('products').select('*').order('created_at',{ascending:false}),
   supabase.from('pricing_plans').select('*').order('created_at',{ascending:false}),
   supabase.from('access_rules').select('*').order('updated_at',{ascending:false}),
   supabase.from('discounts').select('*').order('created_at',{ascending:false}),
   supabase.from('plan_products').select('*').order('created_at',{ascending:false}),
  ])
  const failed=results.find(x=>x.error)
  if(failed)setError(failed.error.message)
  else{
   const targets={}
   TARGETS.forEach((t,i)=>{targets[t[0]]=(results[i].data||[]).map(row=>({id:row.id,label:row[t[2]]||row.id}))})
   setItems({targets,products:results[TARGETS.length].data||[],plans:results[TARGETS.length+1].data||[],rules:results[TARGETS.length+2].data||[],discounts:results[TARGETS.length+3].data||[],planLinks:results[TARGETS.length+4].data||[]})
  }
  setLoading(false)
 },[])
 useEffect(()=>{load()},[load])
 function startNew(){
  setError('');setNotice('')
  if(tab==='access')setEditor({kind:'access',id:null,values:{target_type:'course',target_id:'',access_type:'paid',is_active:true,preview_config:'{}'}})
  if(tab==='products')setEditor({kind:'products',id:null,values:{title:'',description:'',target_type:'course',target_id:'',price:'0',currency:'LKR',status:'draft'}})
  if(tab==='plans')setEditor({kind:'plans',id:null,values:{name:'',description:'',plan_type:'bundle',price:'0',currency:'LKR',duration_days:'',status:'draft'}})
  if(tab==='discounts')setEditor({kind:'discounts',id:null,values:{code:'',description:'',discount_type:'percentage',discount_value:'10',currency:'LKR',max_uses:'',is_active:true}})
 }
 function edit(row,kind){
  const values={...row}
  if(kind==='access')values.preview_config=JSON.stringify(row.preview_config||{},null,2)
  if(kind==='plans')values.duration_days=row.duration_days??''
  if(kind==='discounts')values.max_uses=row.max_uses??''
  setEditor({kind,id:row.id,values})
 }
 function change(key,value){setEditor(v=>({...v,values:{...v.values,[key]:value}}))}
 async function save(e){
  e.preventDefault();setSaving(true);setError('');setNotice('')
  const v=editor.values;let payload={...v}
  if(editor.kind==='access'){
   try{payload.preview_config=JSON.parse(v.preview_config||'{}')}catch{setError('Preview configuration must be valid JSON.');setSaving(false);return}
   payload.is_active=Boolean(v.is_active)
  }else if(editor.kind==='products'){
   payload.price=Number(v.price);payload.title=v.title.trim();payload.description=v.description.trim()
  }else if(editor.kind==='plans'){
   payload.price=Number(v.price);payload.duration_days=v.duration_days?Number(v.duration_days):null;payload.name=v.name.trim();payload.description=v.description.trim()
  }else{
   payload.code=v.code.trim().toUpperCase();payload.discount_value=Number(v.discount_value);payload.max_uses=v.max_uses?Number(v.max_uses):null;payload.is_active=Boolean(v.is_active)
  }
  delete payload.id
  const table=editor.kind==='access'?'access_rules':editor.kind==='products'?'products':editor.kind==='plans'?'pricing_plans':'discounts'
  if(!editor.id&&['products','plans'].includes(editor.kind)){const {data}=await supabase.auth.getUser();payload.created_by=data.user?.id}
  const result=editor.id?await supabase.from(table).update(payload).eq('id',editor.id):await supabase.from(table).insert(payload)
  if(result.error)setError(result.error.message)
  else{setNotice('Changes saved.');setEditor(null);await load()}
  setSaving(false)
 }
 async function addPlanProduct(event){
  event.preventDefault();setSaving(true);setError('');setNotice('')
  if(!linkPlanId||!linkProductId){setError('Choose both a plan and a product.');setSaving(false);return}
  const {error:e}=await supabase.from('plan_products').insert({plan_id:linkPlanId,product_id:linkProductId})
  if(e)setError(e.code==='23505'?'That product is already included in this plan.':e.message)
  else{setNotice('Product added to plan.');setLinkProductId('');await load()}
  setSaving(false)
 }
 async function removePlanProduct(link){
  if(!window.confirm('Remove this product from the plan?'))return
  const {error:e}=await supabase.from('plan_products').delete().eq('id',link.id)
  if(e)setError(e.message);else{setNotice('Product removed from plan.');await load()}
 }
 async function remove(row,kind){
  if(!window.confirm('Delete this '+(kind==='access'?'access rule':kind==='products'?'product':kind==='plans'?'pricing plan':'discount code')+' record?'))return
  const table=kind==='access'?'access_rules':kind==='plans'?'pricing_plans':kind
  const {error:e}=await supabase.from(table).delete().eq('id',row.id)
  if(e)setError(e.message);else{setNotice('Record deleted.');await load()}
 }
 function targetLabel(type,id){return items.targets[type]?.find(x=>x.id===id)?.label||id}
 const tabs=[['access','Free / paid access'],['products','Products'],['plans','Packages & plans'],['discounts','Discount codes']]
 const current=tab==='access'?items.rules:items[tab]
 return <section className="ot-wrap"><header className="ot-heading"><div><span className="owner-kicker">MONETISATION & ENTITLEMENTS</span><h2>Pricing & Access</h2><p>Control free previews, paid content, products, plans and discounts.</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></header>
  <div className="ot-tabs">{tabs.map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>{setTab(id);setEditor(null);setNotice('');setError('')}}>{label}</button>)}</div>
  {error&&<div className="am-message am-error">{error}</div>}{notice&&<div className="am-message am-success">{notice}</div>}
  <div className="ot-list-head"><div><h3>{tabs.find(x=>x[0]===tab)?.[1]}</h3><p>{current.length} records</p></div><button className="am-primary" onClick={startNew}>＋ Add {tab==='access'?'rule':tab==='discounts'?'discount':tab==='plans'?'plan':'product'}</button></div>
  {tab==='plans'&&<form className="ot-editor" onSubmit={addPlanProduct}><h3>Add a product to a plan</h3><label>Pricing plan<select required value={linkPlanId} onChange={e=>setLinkPlanId(e.target.value)}><option value="">Choose plan…</option>{items.plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label><label>Study material<select required value={linkProductId} onChange={e=>setLinkProductId(e.target.value)}><option value="">Choose product…</option>{items.products.filter(product=>['study_material','community_submission'].includes(product.target_type)&&product.status==='active'&&Number(product.price)>0).map(product=><option key={product.id} value={product.id}>{product.title}</option>)}</select></label><div className="ot-actions"><button className="am-primary" disabled={saving||!linkPlanId||!linkProductId}>{saving?'Adding…':'Add product to plan'}</button></div></form>}
  {editor&&<form className="ot-editor" onSubmit={save}><h3>{editor.id?'Edit':'Create'} {editor.kind==='access'?'access rule':editor.kind==='discounts'?'discount code':editor.kind==='plans'?'pricing plan':'product'}</h3>
   {editor.kind==='access'?<><label>Content type<select value={editor.values.target_type} onChange={e=>{change('target_type',e.target.value);change('target_id','')}}>{TARGETS.map(([type])=><option key={type} value={type}>{type.replace('_',' ')}</option>)}</select></label><label>Content<select required value={editor.values.target_id} onChange={e=>change('target_id',e.target.value)}><option value="">Choose content…</option>{(items.targets[editor.values.target_type]||[]).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label><label>Access<select value={editor.values.access_type} onChange={e=>change('access_type',e.target.value)}><option value="free">Free</option><option value="paid">Paid</option></select></label><label className="ot-check"><input type="checkbox" checked={editor.values.is_active} onChange={e=>change('is_active',e.target.checked)}/> Active rule</label><label>Preview configuration (JSON)<textarea rows="3" value={editor.values.preview_config} onChange={e=>change('preview_config',e.target.value)}/></label></>:
   editor.kind==='products'?<><label>Product title<input required value={editor.values.title} onChange={e=>change('title',e.target.value)}/></label><label>Description<textarea rows="2" value={editor.values.description} onChange={e=>change('description',e.target.value)}/></label><label>Content type<select value={editor.values.target_type} onChange={e=>{change('target_type',e.target.value);change('target_id','')}}>{TARGETS.map(([type])=><option key={type} value={type}>{type.replace('_',' ')}</option>)}</select></label><label>Content<select required value={editor.values.target_id} onChange={e=>change('target_id',e.target.value)}><option value="">Choose content…</option>{(items.targets[editor.values.target_type]||[]).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label><label>Price (LKR)<input type="number" min="0" step="0.01" required value={editor.values.price} onChange={e=>change('price',e.target.value)}/></label><label>Status<select value={editor.values.status} onChange={e=>change('status',e.target.value)}><option value="draft">Draft</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label></>:
   editor.kind==='plans'?<><label>Plan name<input required value={editor.values.name} onChange={e=>change('name',e.target.value)}/></label><label>Description<textarea rows="2" value={editor.values.description} onChange={e=>change('description',e.target.value)}/></label><label>Plan type<select value={editor.values.plan_type} onChange={e=>change('plan_type',e.target.value)}><option value="subscription">Subscription</option><option value="bundle">Bundle</option></select></label><label>Price (LKR)<input type="number" min="0" step="0.01" required value={editor.values.price} onChange={e=>change('price',e.target.value)}/></label><label>Duration (days)<input type="number" min="1" value={editor.values.duration_days} onChange={e=>change('duration_days',e.target.value)} placeholder="Leave blank for no expiry"/></label><label>Status<select value={editor.values.status} onChange={e=>change('status',e.target.value)}><option value="draft">Draft</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label></>:
   <><label>Discount code<input required value={editor.values.code} onChange={e=>change('code',e.target.value.toUpperCase())}/></label><label>Description<input value={editor.values.description} onChange={e=>change('description',e.target.value)}/></label><label>Discount type<select value={editor.values.discount_type} onChange={e=>change('discount_type',e.target.value)}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></label><label>Value<input type="number" min="0.01" step="0.01" required value={editor.values.discount_value} onChange={e=>change('discount_value',e.target.value)}/></label><label>Maximum uses<input type="number" min="1" value={editor.values.max_uses} onChange={e=>change('max_uses',e.target.value)} placeholder="Unlimited"/></label><label className="ot-check"><input type="checkbox" checked={editor.values.is_active} onChange={e=>change('is_active',e.target.checked)}/> Active code</label></>}
   <div className="ot-actions"><button type="button" className="am-secondary" onClick={()=>setEditor(null)}>Cancel</button><button className="am-primary" disabled={saving}>{saving?'Saving…':'Save'}</button></div>
  </form>}
  {loading?<div className="am-empty">Loading pricing and access data…</div>:current.length===0?<div className="am-empty">No records yet. Add your first {tab==='access'?'access rule':tab==='discounts'?'discount code':tab==='plans'?'pricing plan':'product'}.</div>:<div className="ot-record-list">{current.map(row=><article className="ot-record" key={row.id}><div><strong>{tab==='access'?targetLabel(row.target_type,row.target_id):tab==='products'?row.title:tab==='plans'?row.name:row.code}</strong><p>{tab==='access'?row.target_type+' · '+row.access_type+' · '+(row.is_active?'active':'inactive'):tab==='products'?row.target_type+' · '+targetLabel(row.target_type,row.target_id)+' · LKR '+Number(row.price).toLocaleString()+' · '+row.status:tab==='plans'?row.plan_type+' · LKR '+Number(row.price).toLocaleString()+' · '+(row.duration_days?row.duration_days+' days':'no expiry')+' · '+row.status:row.discount_type+' · '+row.discount_value+' · '+(row.is_active?'active':'inactive')}</p>{tab==='plans'&&<div className="ot-plan-products">{items.planLinks.filter(link=>link.plan_id===row.id).map(link=><span key={link.id}>{items.products.find(product=>product.id===link.product_id)?.title||'Unknown product'} <button type="button" onClick={()=>removePlanProduct(link)}>×</button></span>)}</div>}</div><div className="ot-record-actions"><button onClick={()=>edit(row,tab)}>Edit</button><button className="am-delete" onClick={()=>remove(row,tab)}>Delete</button></div></article>)}</div>}
  <p className="am-security-note">The access engine applies the most specific active rule first. A free child item can remain available as a preview inside a paid parent. Existing user entitlements are not modified when a price or package changes.</p>
 </section>
}
export default PricingAccessManager
