/* 离线观察。只在内存里装配页面，所有存储、时钟、云服务均为替身。 */
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const root = path.join(__dirname,'..')
const read = file => fs.readFileSync(path.join(root,file),'utf8')
let now='2026-12-31T15:59:00Z'
class Clock extends Date { constructor(...a){super(...(a.length?a:[now]))} static now(){return Date.parse(now)} }
const mem = new Map()
const wx = {getStorageSync:k=>structuredClone(mem.get(k)), setStorageSync:(k,v)=>mem.set(k,structuredClone(v)),
  setNavigationBarTitle(){},showToast(){},cloud:{}}
function load(file, mocks={}){
  const mod={exports:{}}
  let page
  const context={Date:Clock,setTimeout:fn=>fn,clearTimeout(){},wx,console,getApp:()=>({}),Page:p=>{page=p},module:mod,exports:mod.exports,
    require:id=>Object.hasOwn(mocks,id)?mocks[id]:load(path.join(path.dirname(file),id+'.js'),mocks)}
  vm.runInNewContext(read(file),context,{filename:file})
  if(!page) return mod.exports
  return Object.assign(page,{setData(p){Object.assign(this.data,p)}})
}
const cal='subpackages/content/calendar/'
const mocks={'../utils/calendarCard':{},'../../../../utils/brandShareCard':{},'../plates/index':{plateUri:()=>''},
  '../../../../utils/contentDisplayFlags':{fetchContentDisplayFlags:async()=>({flags:{showNatureCalendar:true}})}}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
async function run(){

  let calls=0
  wx.cloud.callFunction=async()=>{calls++;return {result:{stamp:{stamped:true,first:false},matched:false,mmdd:'0101'}}}
  const page=load(cal+'index/index.js',mocks)
  page.loadRelated=page.loadTermGift=page.prepareShareImage=()=>{}
  page.onLoad({}); await tick(); page.onShow()
  assert.equal(calls,0);assert.equal(page.data.preview,true)
  now='2026-12-31T16:01:00Z'
  page.onShow();await tick()
  assert.equal(page._today,'2027-01-01');assert.equal(page.data.preview,false);assert.equal(calls,1)
  page.onLoad({});await tick()
  assert.equal(calls,1)
  now='2027-01-03T04:00:00Z'
  page._today='2027-01-03'
  page.showDate('2027-01-02')
  mem.set('calendar_stamps_2027',{...mem.get('calendar_stamps_2027'),'0102':1})
  page.onShow();await tick()
  assert.ok(page.data.stamped && page.data.postmark);assert.equal(page.data.stampCount,2)
  const save=wx.setStorageSync
  wx.setStorageSync=()=>{throw Error('storage full')}
  page.onNoteEdit();page.onNoteInput({detail:{value:'模拟观察'}});page.onNoteSave()
  assert.ok(page.data.noteEditing && page.data.noteError)
  page.showDate('2027-01-02')
  assert.equal(page.data.noteDraft,'模拟观察')
  wx.setStorageSync=save
  page.onNoteSave(); page.showDate('2027-01-02')
  assert.equal(page.data.note,'模拟观察')
  page.onNoteEdit();page.onNoteInput({detail:{value:''}});page.onNoteSave()
  page.showDate('2027-01-02');assert.equal(page.data.note,'')
  const days=load(cal+'data/calendar2027.js').DAYS
  for(const linked of [true,false]){
    calls=0
    const d=days.find(item=>!!item.a===linked && item.d>'0103').d
    page._today='2027-'+d.slice(0,2)+'-'+d.slice(2)
    page.showDate(page._today)
    wx.cloud.callFunction=async()=>{calls++;return {result:{mmdd:d,stamp:{stamped:!linked,first:false},matched:linked}}}
    page.collectToday();await tick();page.collectToday();await tick()
    assert.equal(calls,linked ? 2 : 1);assert.equal(page.data.stamped,!linked);assert.equal(!!page.data.syncError,linked)
  }
  // 指定日分享不随午夜翻页；旧请求在换日后不能把图鉴状态套到新日期。
  now='2027-01-10T12:00:00Z'
  let resolveOld
  wx.cloud.callFunction=()=>new Promise(resolve=>{resolveOld=resolve})
  const shared=load(cal+'index/index.js',mocks)
  shared.loadRelated=shared.loadTermGift=shared.prepareShareImage=()=>{}
  shared.onLoad({date:'2027-01-02',from:'gift'});await tick()
  now='2027-01-10T16:01:00Z'
  wx.cloud.callFunction=async()=>({result:{mmdd:'0111',stamp:{stamped:false}}})
  shared._midnight();await tick()
  resolveOld({result:{matched:true,mmdd:'0110',stamp:{stamped:true}}});await tick()
  assert.equal(shared.data.day.date,'2027-01-02')
  assert.equal(shared._today,'2027-01-11')
  assert.equal(shared.data.atlasLit,false)
  assert.ok(shared.data.syncError)
  shared.onUnload()
  const rows=Array.from({length:101},(_,i)=>({_id:String(i),productId:'item'+i}))
  let fail=false
  wx.cloud.database=()=>({command:{in:()=>[]},collection:()=>({
    skip(n){this.offset=n;return this},where(cond){this.cond=cond;return this},orderBy(){return this},limit(n){this.n=n;return this},
    async get(){if(fail&&this.cond.type==='favorite')throw Error('offline');return {data:this.cond.type?rows.slice(this.offset||0,(this.offset||0)+this.n):[]}}
  })})
  const wish=load('subpackages/extra/user/wishlist/index.js',{'../../../../utils/cartHelper':{ensureOpenId:async()=>'mock'},
    '../../../../config/cloudEnv':{cdnPath:()=>''},'../../../../utils/productDetailNav':{}})
  await wish.loadLists()
  for(let i=0;i<12 && wish.data.hasMore;i++) await wish.onReachBottom()
  assert.equal(wish.data.list.length,101);assert.equal(+wish.data.favoriteCount,101)
  fail=true
  await wish.loadLists()
  assert.ok(wish.data.loadError);assert.equal(wish.data.list.length,101)
  fail=false
  for (const length of [0,1,20,100,101,201]) {
    rows.splice(0,rows.length,...Array.from({length},(_,i)=>({_id:String(i),productId:'p'+i})))
    await wish.loadLists()
    for(let i=0;i<12 && wish.data.hasMore;i++) await wish.onReachBottom()
    assert.equal(wish.data.hasMore,false)
    assert.equal(wish.data.list.length,length)
  }
  rows.length=101
  const sdk = load('utils/analytics/index.js',{'./session':{getSession:()=>({id:'fake'})},'../systemInfo':{getSystemSnapshot:()=>({platform:'mock'})}})
  const detail = read('subpackages/feature/detail/index.js')
  for(const action of ['product_add_cart','product_favorite','product_wishlist']){
    const start = detail.indexOf("trackBehavior('"+action+"'")
    if(start<0) throw Error('检查新调用形式 '+action)
    const end = detail.indexOf('});',start)
    const call = detail.slice(start,end+3)
    for(const op of action==='product_add_cart'?['added','merged']:['added','removed']){
      const result={action:op,success:true}
      const payload=vm.runInNewContext(call,{trackBehavior:sdk.buildPayload,p:{_id:'mock'},res:{result},result,skuId:'s',count:1,soldOut:true,wasIn:op==='removed'})
      assert.equal(payload.action,action);assert.equal(payload.properties.operation,op)
    }
  }
  assert.equal(sdk.buildPayload('product_view','product','1',{action:'removed'}).action,'product_view')
  for(const action of ['identify_to_product','wiki_to_product']) assert.ok(!detail.includes("trackBehavior('"+action+"'"))
  assert.ok(!read('pages/index/index.js').includes("trackBehavior('product_view'"))
  // 校验真实云函数的明细与日汇总，客户端属性不能覆盖服务端身份或动作。
  const writes={}
  const cloudDb={command:{},serverDate:()=>new Date(),collection:name=>({
    add:async({data})=>{writes[name]=data}
  })}
  const cloud={init(){},database:()=>cloudDb,getWXContext:()=>({OPENID:'server-owner'})}
  const tracker=load('cloudfunctions/trackUserBehavior/index.js',{'wx-server-sdk':cloud})
  const tracked=await tracker.main({events:[sdk.buildPayload('product_wishlist','product','1',
    {properties:{action:'removed',operation:'added',userId:'unexpected'}})]})
  assert.ok(tracked.success)
  assert.equal(writes.user_behaviors.action,'product_wishlist')
  assert.equal(writes.user_behaviors.userId,'server-owner')
  assert.equal(writes.user_behaviors.operation,'added')
  assert.equal(writes.analytics_daily.action,'product_wishlist')
  let sent=0
  const notify=load('cloudfunctions/manageDeposit/depositNotify.js',{'wx-server-sdk':{callFunction:async()=>({result:{success:++sent!==1}})},'./staffNotify':{}})
  const db={command:{gt:v=>v},collection:()=>({
    where(c){this.after=c._openid || '';return this},orderBy(){return this},limit(n){this.n=n;return this},
    async get(){return {data:rows.map(row=>({_openid:'mock'+row._id.padStart(3,'0')})).filter(r=>r._openid>this.after).slice(0,this.n)}}
  })}
  const out=await notify.notifyWishlistAvailable(db,{productId:'demo'})
  assert.equal(sent,101);assert.equal(out.success,false);assert.equal(out.failed,1);assert.equal(out.delivered,100)
  console.log('✓ 日历跨年、状态同步、草稿恢复、部分成功重试、分页、断网、六个商详动作及 101 人候补')
}
run().then(queueRegression).catch(e=>{console.error(e);process.exitCode=1})

// 真实调度逻辑与站内信写入，数据库为内存替身。只实现本次涉及的查询运算。
async function queueRegression() {
  const product = {_id:'p',shelfApprovalId:'batch1',title:'sample'}
  const tables = {
    products:[product],wishlist_jobs:[],message_templates:[],notification_logs:[],user_messages:[],
    collections:Array.from({length:201},(_,i)=>({_id:'c'+i,_openid:'user'+String(i).padStart(3,'0'),productId:'p',type:'wishlist'}))
  }
  const db = {
    serverDate:()=>new Date(),
    command:{gt:n=>v=>v>n, lte:n=>v=>v<=n, in:a=>v=>a.includes(v)},
    collection(name) {
      const rows=tables[name]
      return {
        where(c){this.c=c;return this},
        doc(id){this.id=id;return this.where({_id:id})},
        limit(n){this.n=n;return this},
        orderBy(key){this.key=key;return this},
        matched(){
          const items=rows.filter(r=>Object.entries(this.c).every(([k,v])=>typeof v==='function'?v(r[k]):v===r[k]))
          if(this.key)items.sort((a,b)=>a[this.key]<b[this.key]?-1:a[this.key]>b[this.key]?1:0)
          return items.slice(0,this.n??items.length)
        },
        async get(){const a=this.matched();return {data:structuredClone(this.id?a[0]:a)}},
        async add({data}){
          if(data._id && rows.some(r=>r._id===data._id))throw Error('duplicate')
          rows.push(structuredClone(data));return {_id:data._id}
        },
        async update({data}){
          const selected=this.matched()
          for(const x of selected)Object.assign(x,data)
          return {stats:{updated:selected.length}}
        }
      }
    }
  }
  const dispatch=require('../cloudfunctions/dispatchMessage/core.js').dispatch
  let first=true
  const mockCloud={callFunction:async({data})=>{
    if(first){first=false;return {result:{success:false}}}
    return {result:await dispatch(db,data)}
  }}
  const jobs=load('cloudfunctions/manageDeposit/wishlistJobs.js',{
    crypto:require('node:crypto'),'wx-server-sdk':mockCloud,'./staffNotify':{}
  })
  await jobs.enqueueWishlist(db,product,'user200')
  await jobs.enqueueWishlist(db,product,'user200')
  assert.equal(tables.wishlist_jobs.length,1)
  const job=tables.wishlist_jobs[0]
  await jobs.sweepWishlist(db)
  assert.equal(job.failed,1)
  assert.equal(job.cursor,'')
  job.due=0
  tables.collections.splice(100,1)
  tables.collections.push({...tables.collections[99],_id:'duplicate'})
  await jobs.sweepWishlist(db)
  assert.equal(job.status,'done')
  assert.equal(job.sent,199)
  assert.equal(job.skipped,1)
  assert.equal(tables.user_messages.length,199)
  assert.equal(new Set(tables.user_messages.map(r=>r._openid)).size,199)
  assert.ok(tables.user_messages.every(r=>!['user100','user200'].includes(r._openid) && r.actionUrl.endsWith('id=p')))
  product.shelfApprovalId='batch2'
  await jobs.enqueueWishlist(db,product,'user200')
  await jobs.sweepWishlist(db)
  assert.equal(tables.user_messages.length,398)
  product.shelfApprovalId='batch3'
  await jobs.enqueueWishlist(db,product,'user200')
  product.isOffShelf=true
  await jobs.sweepWishlist(db)
  assert.equal(tables.wishlist_jobs[2].status,'cancelled')
  assert.equal(tables.user_messages.length,398)
  console.log('✓ 201 人队列、跨页续跑、部分失败、重试去重、撤销、定金排除、换批与下架')
}
