// One external consumer for both paths. It has no built-in business schema.
export async function execute(session,{contract,org,snapshot,input}){
  try{
    const {sources,answer}=await session.run(contract,org,snapshot,input)
    return JSON.parse(JSON.stringify({sources,answer}))
  }catch{return {refused:true}}
}
