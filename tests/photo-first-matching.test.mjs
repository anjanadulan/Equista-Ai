
import test from "node:test"
import assert from "node:assert/strict"
import {randomUUID} from "node:crypto"
import {freshDatabase} from "./db-fixture.mjs"
import {parseReportInput} from "../lib/reports/validation.ts"
import {PHOTO_FIRST_TITLE,PHOTO_FIRST_SUMMARY,PHOTO_FIRST_CATEGORY,PHOTO_FIRST_ZONE,PHOTO_FIRST_CATEGORY_SLUG} from "../lib/reports/photo-first.ts"
import {JINA_EMBEDDING_VERSION} from "../lib/matching/model.ts"
import {reportAttributes} from "../lib/matching/attributes.ts"
import {consume} from "../workers/matching/processing.ts"

test("new Found intake requires an item photo and matching approval; Lost still needs user description",()=>{
 const data=new FormData()
 data.set("id",randomUUID())
 data.set("kind","Found")
 const now=new Date("2026-11-20T12:00:00Z"), options={photoFirstFound:true}
 assert.match(parseReportInput(data,now,options).error.fields.photo,/photo/)
 data.set("photo",new File(["image bytes"],"item.webp",{type:"image/webp"}))
 assert.match(parseReportInput(data,now,options).error.fields.photo,/confirm/i)
 data.set("photoApproval",JINA_EMBEDDING_VERSION)
 data.set("title","Must not use untrusted hidden values")
 data.set("details","Must not use untrusted hidden values")
 const saved=parseReportInput(data,now,options)
 assert.equal(saved.ok,true)
 assert.equal(saved.value.title,PHOTO_FIRST_TITLE)
 assert.equal(saved.value.summary,PHOTO_FIRST_SUMMARY)
 assert.equal(saved.value.details,"")
 assert.equal(saved.value.categoryId,PHOTO_FIRST_CATEGORY)
 assert.equal(saved.value.zoneId,PHOTO_FIRST_ZONE)
 assert.equal(saved.value.eventAt,now.toISOString())
 assert.equal(saved.value.photoMatchingApproved,true)
 data.set("kind","Lost")
 const lost=parseReportInput(data,now,options)
 assert.equal(lost.ok,false)
 assert.match(lost.error.fields.summary,/summary/i)
 assert.match(lost.error.fields.zoneId,/place/i)
})

test("photo-first worker does not read or embed the placeholder text",async()=>{
 const calls=[]
 const job={title:PHOTO_FIRST_TITLE,summary:PHOTO_FIRST_SUMMARY,category:PHOTO_FIRST_CATEGORY_SLUG,photo:{key:"sample",size:9},embeddingVersion:JINA_EMBEDDING_VERSION}
 const args={jobId:randomUUID(),token:randomUUID()}
 await consume(args,{
  claim:async()=>job,
  checkpoint:async(_,step,value)=>{calls.push([step,value]);return true},
  finish:async()=>calls.push("finish")
 },{
  text:async()=>assert.fail("must not embed the placeholder text"),
  image:async()=>[1,0]
 })
 assert.deepEqual(calls,[["image",[1,0]],["attributes",reportAttributes("","")],"finish"])
})

test("a completed private Found photograph matches a distinct owner's Lost description only when eligible", async()=>{
 const db=await freshDatabase()
 try {
  const q=async(text,args=[]) => (await db.query(text,args)).rows
  const value=async(text,args=[]) => Object.values((await q(text,args))[0])[0]
  const [finder,owner,other,custodian,cat,zone]=Array.from({length:6},randomUUID)
  await q("INSERT INTO equista.profiles(id,display_name,role) VALUES ($1,'Finder','Reporter'),($2,'Owner','Reporter'),($3,'Other','Reporter'),($4,'Desk','Custodian')",[finder,owner,other,custodian])
  await q("INSERT INTO equista.categories(id,slug,name) VALUES ($1,'bottles','Bottles')",[cat])
  await q("INSERT INTO equista.zones(id,slug,name) VALUES ($1,'zone','Library')",[zone])
  const win=JSON.stringify([1,...Array(511).fill(0)]), miss=JSON.stringify([0.48,Math.sqrt(1-0.48**2),...Array(510).fill(0)])
  async function add(actor,kind,{approve=true,date="2026-11-20T10:00:00Z"}={}){
   const id=randomUUID(),photo=kind==="Found"
   const result=await value("SELECT result FROM equista.save_report_with_matching_consent($1,$2,NULL,$3,$4,$5,'',$6,$7,$8,$9,$10,$11,$12,$13)",
    [actor,id,kind,photo?PHOTO_FIRST_TITLE:"Navy water bottle",photo?PHOTO_FIRST_SUMMARY:"Dark blue metal bottle with black loop lid",
     photo?PHOTO_FIRST_CATEGORY:cat,photo?PHOTO_FIRST_ZONE:zone,date,photo?"replace":"keep",photo?"reports/"+id+"/sample.webp":null,photo?9:null,photo&&approve,JINA_EMBEDDING_VERSION])
   assert.equal(result,"saved")
   return id
  }
  async function finish(id,modality,vector){
   const [j]=await q("SELECT id,attempt_token FROM equista.matching_jobs WHERE report_id=$1",[id])
   const args=[j.id,j.attempt_token]
   assert.equal((await q("SELECT * FROM equista.claim_matching_job($1,$2)",args)).length,1)
   assert.equal(await value("SELECT equista.checkpoint_matching_job($1,$2,'attributes','null')",args),true)
   if(modality){
    assert.equal(await value("SELECT equista.finish_matching_job($1,$2,NULL,false)",args),false)
    assert.equal(await value("SELECT equista.checkpoint_matching_job($1,$2,$3,$4)",[...args,modality,vector]),true)
   }
   assert.equal(await value("SELECT equista.finish_matching_job($1,$2,NULL,false)",args),true)
  }
  const lost=await add(owner,"Lost"), sameOwner=await add(finder,"Lost"), otherLost=await add(other,"Lost"),
   stale=await add(other,"Lost",{date:"2026-08-20T10:00:00Z"}), privateOnly=await add(other,"Found",{approve:false}),
   found=await add(finder,"Found",{date:"2026-11-20T11:00:00Z"})
  for(const item of [lost,sameOwner,stale])await finish(item,"text",win)
  await finish(otherLost,"text",miss)
  await finish(privateOnly,null)
  await finish(found,"image",win)
  const pairs=await q("SELECT lost_id,found_id,ranker_version, factors->'photoText' as photo_text FROM equista.match_candidates WHERE found_id=ANY($1::uuid[])",[[found,privateOnly]])
  assert.deepEqual(pairs,[{lost_id:lost,found_id:found,ranker_version:"combined-v3",photo_text:{value:1,weight:0.25}}])
  assert.equal((await q("SELECT listing_id FROM equista.report_suggestions($1,$2)",[owner,lost])).some(row=>row.listing_id===found),true)
  assert.equal((await q("SELECT listing_id FROM equista.report_suggestions($1,$2)",[finder,found])).some(row=>row.listing_id===lost),true)
  assert.equal((await q("SELECT listing_id FROM equista.report_suggestions($1,$2)",[other,lost])).length,0)
  assert.equal(await value("SELECT equista.moderate_report($1,$2,true,'Withheld by staff',1)",[custodian,found]),"saved")
  assert.equal((await q("SELECT listing_id FROM equista.report_suggestions($1,$2)",[owner,lost])).some(row=>row.listing_id===found),false)
 }finally{await db.close()}
})
