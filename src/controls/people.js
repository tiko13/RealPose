/** Keep focus on the same person through edits and reordering. */
export function personTabs(list,choose,signal) {
  const tabs=new Map()
  let selected
  list.addEventListener('click',e=>{
    if(e.target.matches('[role=tab]')&&e.target.value!==selected) choose(e.target.value)
  },{signal})
  list.addEventListener('keydown',e=>{
    const tab=e.target
    const next={
      ArrowLeft:tab.previousElementSibling??list.lastElementChild,
      ArrowRight:tab.nextElementSibling??list.firstElementChild,
      Home:list.firstElementChild,End:list.lastElementChild
    }[e.key]
    if(!next||e.ctrlKey||e.altKey||e.metaKey) return
    e.preventDefault()
    if(next!==tab) choose(next.value)
    next.focus()
  },{signal})
  list.addEventListener('wheel',e=>{
    if(!e.deltaY||e.deltaX||e.ctrlKey||list.scrollWidth<=list.clientWidth) return
    e.preventDefault()
    list.scrollLeft+=e.deltaY*(e.deltaMode?32:1)
  },{signal,passive:false})
  let previous
  return (people,id)=>{
    if(previous===people&&selected===id) return
    const changed=previous?.length!==people.length||people.some((p,i)=>previous[i].id!==p.id)
    previous=people
    if(changed) {
      const focused=list.contains(list.getRootNode().activeElement)
      tabs.clear()
      list.replaceChildren(...people.map((p,i)=>{
        const tab=document.createElement('button')
        tab.type='button'
        tab.className='plain'
        tab.setAttribute('role','tab')
        tab.setAttribute('aria-controls','inspector')
        tab.textContent='Person '+(i+1)
        tab.value=p.id
        tabs.set(p.id,tab)
        return tab
      }))
      if(focused) tabs.get(id)?.focus()
    } else if(id===selected) return
    selected=id
    for(const [key,tab] of tabs) {
      tab.tabIndex=key===id?0:-1
      tab.setAttribute('aria-selected',String(key===id))
    }
    const active=tabs.get(id)
    if(active) {
      const bounds=list.getBoundingClientRect(),tab=active.getBoundingClientRect()
      if(tab.left<bounds.left) list.scrollLeft+=tab.left-bounds.left
      else if(tab.right>bounds.right) list.scrollLeft+=tab.right-bounds.right
    }
  }
}
