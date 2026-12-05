const fs=require('node:fs'); const env={}
for(const l of fs.readFileSync('admin/.env','utf8').split('\n')){const m=l.match(/^([A-Z_0-9]+)=(.*)$/); if(m) env[m[1]]=m[2].trim().replace(/^["']|["']$/g,'')}
const tcb=require('@cloudbase/manager-node'); const C=tcb.CloudBase||tcb.default||tcb
const app=new C({secretId:env.TCB_SECRET_ID,secretKey:env.TCB_SECRET_KEY,envId:'cloud1-8gnkty5bfff9f0bf'})
;(async()=>{
  for (const name of ['askMuseumGuide']) {
    const r = await app.functions.getFunctionLogsV2({ name, startTime: new Date(Date.now()-3*24*3600*1000).toISOString(), endTime: new Date().toISOString(), limit: 40, offset: 0 }).catch(e=>({error:e.message}))
    if (r.error) { console.log('logs error', r.error); continue }
    const list = r.Data || r.data || r
    console.log(name, 'entries', Array.isArray(list)?list.length:typeof list)
    const s = JSON.stringify(list).slice(0,3000)
    // 只打印含关键字的片段
    for (const kw of ['模型[','失败','error','ERROR','Timeout','throttl','Invalid','401','400','429']) {
      let i = s.indexOf(kw); if (i>=0) console.log('...', s.slice(Math.max(0,i-160), i+260))
    }
  }
})()
