import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const DEFAULT_FEATURES=[
 {id:'anatomy',icon:'🧬',title:'Anatomy Dictionary',description:'Explore 7,113 anatomical records, terminology and descriptions.',link_page:'Anatomy Dictionary',link_label:'Explore dictionary →'},
 {id:'library',icon:'📚',title:'Learning Library',description:'Discover educational resources and expand your knowledge.',link_page:'Learning Library',link_label:'Explore library →'},
 {id:'materials',icon:'🔬',title:'Study Materials',description:'Find useful materials for learning and scientific exploration.',link_page:'Study Materials',link_label:'View materials →'},
 {id:'community',icon:'🌍',title:'Community',description:'Share knowledge, discover contributions and learn together.',link_page:'Community',link_label:'Meet the community →'},
]
function HomePage({onNavigate}){
 const [content,setContent]=useState({})
 useEffect(()=>{
  let active=true
  supabase.from('app_content').select('content_key,content_value').in('content_key',['home.hero','home.features','site.banner']).then(({data})=>{
   if(active){const next={};(data||[]).forEach(row=>{next[row.content_key]=row.content_value});setContent(next)}
  })
  return()=>{active=false}
 },[])
 const hero=content['home.hero']||{}
 const features=Array.isArray(content['home.features'])?content['home.features']:DEFAULT_FEATURES
 const rawBanner=content['site.banner']
 const banner=typeof rawBanner==='string'?{text:rawBanner,visible:true}:rawBanner||{}
 return <>
  {banner.visible!==false&&banner.text&&<div className="site-banner">{banner.text}</div>}
  <section className="hero">
   <div className="hero-content">
    <span className="eyebrow">{hero.eyebrow||'A WORLD OF KNOWLEDGE AWAITS'}</span>
    <h1>{hero.title||'Never stop'}<span>{hero.highlight||' being curious.'}</span></h1>
    <p>{hero.description||'Explore science, discover new ideas and understand the fascinating world around you. Your journey of discovery starts here.'}</p>
    <div className="hero-actions">
     <button className="primary-button" onClick={()=>onNavigate(hero.primary_page||'Anatomy Dictionary')}>{hero.primary_label||'Explore Anatomy →'}</button>
     <button className="secondary-button" onClick={()=>onNavigate(hero.secondary_page||'Learning Library')}>{hero.secondary_label||'Discover Learning'}</button>
    </div>
   </div>
   <div className="hero-art"><div className="orbit orbit-one"></div><div className="orbit orbit-two"></div><div className="planet">✦</div><span className="floating-symbol symbol-one">⚛</span><span className="floating-symbol symbol-two">∑</span><span className="floating-symbol symbol-three">DNA</span></div>
  </section>
  <section className="explore-section">
   <div className="section-heading"><span className="eyebrow">START EXPLORING</span><h2>Knowledge is everywhere.</h2><p>Choose a destination and follow your curiosity.</p></div>
   <div className="feature-grid">{features.map((feature,index)=><button className="feature-card" key={feature.id||feature.title||index} onClick={()=>onNavigate(feature.link_page||'Learning Library')}><span className="feature-icon">{feature.icon||'✦'}</span><h3>{feature.title||'Explore'}</h3><p>{feature.description||''}</p><span className="card-link">{feature.link_label||'Explore →'}</span></button>)}</div>
  </section>
 </>
}
export default HomePage
