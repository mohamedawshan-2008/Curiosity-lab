import { useState } from 'react'
import StudyMaterialsManager from './StudyMaterialsManager'
import CommunityModeration from './CommunityModeration'
import './MaterialStudio.css'

function MaterialStudio() {
  const [tab,setTab]=useState('mine')
  return <section className="material-studio">
    <header className="ms-heading"><div><span className="owner-kicker">MATERIAL PUBLISHING DESK</span><h2>Material Studio</h2><p>Publish your own resources and review materials submitted by contributors in one workspace.</p></div></header>
    <div className="ms-tabs">
      <button className={tab==='mine'?'active':''} onClick={()=>setTab('mine')}>My materials</button>
      <button className={tab==='submissions'?'active':''} onClick={()=>setTab('submissions')}>Community submissions & reviews</button>
    </div>
    {tab==='mine'?<StudyMaterialsManager/>:<CommunityModeration/>}
  </section>
}
export default MaterialStudio
