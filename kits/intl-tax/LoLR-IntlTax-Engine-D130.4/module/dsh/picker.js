// Tax Harness 0.3.0-rc.2 client module. No DOM selectors, shared catalog writes or network.
window.__ModuleLoader__.load({
  id:'@lolr/dsh-international-tax',
  factory:()=>{
    const local='lolr-service'
    function scoped(snapshot,tax) {
      const value=snapshot?.value
      if(!value)return snapshot
      const groups=value.groups.filter(g=>tax||g.id!==local)
      const failures=(value.failures??[]).filter(g=>tax||g.id!==local)
      // Never inherit the local tool as a global default, even from an obsolete profile.
      const preferred=value.default?.provider===local?undefined:value.default
      return {...snapshot,value:{...value,default:preferred,groups,failures}}
    }
    function apply(ctx) {
      const models=ctx.modelDirectories
      const original=models.directoryFor
      const descriptor=Object.getOwnPropertyDescriptor(models,'directoryFor')
      const live=new Map()
      function attach(d){
        if(live.has(d)||d.disposed)return d
        const binding=ctx.sessions.binding(d.sessionId)
        if(!binding)return d
        const preset=binding.session.projections.faceOf('agentPreset')
        const base=d.catalog
        // Leave the host's actual catalog intact. Each mounted composer has an independent view.
        const store={getSnapshot:()=>scoped(base.store.getSnapshot(),preset.getSnapshot()==='international-tax'&&
          ctx.sessions.subagentAddress(d.sessionId)===undefined)}
        const view=Object.create(base,{store:{value:store},load:{value:base.load.bind(base)},reasoningFor:{value:base.reasoningFor.bind(base)}})
        d.catalog=view
        const reset=()=>d.syncInputs()
        const release=preset.subscribe(reset)
        function detach(){
          if(!live.delete(d))return
          release()
          if(d.catalog===view)d.catalog=base
          if(!d.disposed)d.syncInputs()
        }
        live.set(d,detach)
        binding.ctx.effect(()=>detach,'TaxLexis picker view')
        reset()
        return d
      }
      function directoryFor(...args){return attach(original.apply(this,args))}
      Object.defineProperty(models,'directoryFor',{configurable:true,writable:true,value:directoryFor})
      for(const d of models.live.directories.values)attach(d)
      ctx.on('dispose',()=>{
        if(Object.getOwnPropertyDescriptor(models,'directoryFor')?.value===directoryFor){
          if(descriptor)Object.defineProperty(models,'directoryFor',descriptor)
          else delete models.directoryFor
        }
        for(const drop of [...live.values()])drop()
      })
    }
    return {inject:['sessions','modelDirectories'],apply}
  },
  meta:()=>({stylesheets:{}})
})
