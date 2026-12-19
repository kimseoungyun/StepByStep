import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {evaluate,match} from '../scripts/evaluate.mjs';
import {summarize} from '../StepbyStep/main/static/main/gait.mjs';

function fixture(dir=1,fps=20) {
  const labels=Array.from({length:9},(_,i)=>({t:.5+i*.5,side:i%2?'right':'left'}));
  const samples=Array.from({length:5*fps+1},(_,i)=>{
    const t=i/fps;
    const x={t,valid:true,hipX:.5+dir*(t-2.5)*.1,scale:.2,
      signedSeparation:-dir*Math.cos(2*Math.PI*t)*.65};
    for(const side of ['left','right']) {
      const phase=(t+(side==='left'?.5:0))%1;
      const lift=phase>.6 ? Math.min(1,(phase-.6)*10,(1-phase)*5) : 0;
      x[side+'Heel']=1.5-.2*lift;
      x[side+'Toe']=1.6-.15*lift;
    }
    return x;
  });
  return {subject_id:'s1',session_id:'a',video_hash:'a'.repeat(64),split:'test',
    condition:'synthetic',fps,width:640,height:480,direction:dir,model:'synthetic',
    consent:true,rights:true,reviewers:['a','b'],consensus:true,label_source:'generated',samples,labels};
}
test('mirrored walking and sampling rates preserve contact side and timing',()=>{
  for(const d of [-1,1]) for(const fps of [15,20,30,50,60,120]) {
    const result=evaluate([fixture(d,fps)]).splits.test;
    assert.equal(result.contact.f1,1);
    assert.equal(result.contact.countMAE,0);
    assert.equal(result.crossing.f1,0);
    assert.ok(result.contact.confirmationMs>0);
  }
});
test('single heel spike filtered, missing toe and stationary walking withheld',()=>{
  const r=fixture();
  r.samples[22].leftHeel=99;
  assert.equal(evaluate([r]).splits.test.contact.countMAE,0);
  for(const s of r.samples) s.leftToe=null;
  assert.equal(evaluate([r]).splits.test.crossingAll.scored,1);
  assert.equal(evaluate([r]).results[0].reason,'feet_hidden');
  for(const s of r.samples) s.hipX=.5;
  assert.equal(summarize(r.samples).metrics.cadence_estimate_spm,null);
  assert.equal(evaluate([r]).results[0].reason,'no_progress');
});
test('gaps, reversals and exclusions stay in denominator',()=>{
  const a=fixture();
  a.samples[50].valid=false;
  assert.equal(evaluate([a]).results[0].reason,'fragmented');
  const b=fixture();
  b.samples[60].hipX=.95;
  assert.equal(evaluate([b]).results[0].reason,'turn');
  const c={...fixture(),session_id:'b',video_hash:'b'.repeat(64),exclusion:'multiple_people'};
  assert.equal(evaluate([fixture(),c]).splits.test.coverage,.5);
});
test('late frames cannot change the contact sequence or cadence',()=>{
  const {samples}=fixture();
  const expected=summarize(samples);
  samples.splice(45,0,{...samples[0],t:NaN},samples[2],samples[3],samples[44]);
  assert.deepEqual(summarize(samples),expected);
});
test('cadence cannot come from a different, shorter walking segment',()=>{
  const {samples}=fixture();
  const still=samples.map(r=>({...r,t:r.t+6,signedSeparation:0}));
  still.push({...still.at(-1),t:11.05});
  const result=summarize([...samples,...still]);
  assert.deepEqual(result.comparison.window,[6,11.05]);
  assert.equal(result.metrics.cadence_estimate_spm,null);
});
test('one-to-one inclusive tolerance and wrong side',()=>{
  const e=(t,side='left')=>({t,side});
  const m=match([e(1),e(2),e(3)],[e(.9),e(1.05),e(2.101),e(3,'right')]);
  assert.deepEqual([m.tp,m.fp,m.fn],[1,3,2]);
});
test('reject leakage, duplicates, invalid labels, permission and consensus',()=>{
  const a=fixture();
  assert.throws(()=>evaluate([a,a]),/duplicate/);
  assert.throws(()=>evaluate([{...a,reviewers:['a',' a ']}]),/reviewers/);
  assert.throws(()=>evaluate([a,{...a,split:'dev'}]),/leakage/);
  for(const patch of [{labels:[{side:'left',t:6}]},{consent:false},{rights:false},{reviewers:['a','a']},{consensus:false}])
    assert.throws(()=>evaluate([{...a,...patch}]));
});
test('CLI joins separate manual labels and report, rejects duplicates',()=>{
  const dir=mkdtempSync(join(tmpdir(),'step-eval-'));
  try {
    const {samples,labels,...meta}=fixture();
    const save=(name,data)=>writeFileSync(join(dir,name),JSON.stringify(data));
    save('report.json',{version:'2d-descriptive-2',samples});
    save('labels.json',labels);
    save('manifest.json',[{...meta,report:'report.json',labels_file:'labels.json'}]);
    const run=()=>execFileSync(process.execPath,['scripts/evaluate.mjs',join(dir,'manifest.json')],{stdio:'pipe'});
    const scores=JSON.parse(run()).splits.test;
    assert.equal(scores.contact.tp,9);
    console.log('Synthetic only',scores);
    save('labels.json',[labels[0],labels[0]]);
    assert.throws(run,/invalid labels/);
  } finally { rmSync(dir,{recursive:true}); }
});
