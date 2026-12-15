import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {summarize, VERSION} from '../StepbyStep/main/static/main/gait.mjs';

const mean = a => a.length ? a.reduce((s,x)=>s+x,0)/a.length : null;
const requireValid = (ok,msg) => { if (!ok) throw Error(msg); };
const ordered = a => Array.isArray(a) && a.every((e,i)=>Number.isFinite(e.t) && e.t>=0 && (!i || e.t>a[i-1].t));
export function match(labels, predictions) {
  const delta = [];
  for (const side of ['left','right']) {
    const refs = labels.filter(e=>e.side===side);
    let j=0;
    for (const p of predictions.filter(e=>e.side===side)) {
      while (j<refs.length && refs[j].t < p.t-.100000001) j++;
      if (j<refs.length && refs[j].t <= p.t+.100000001)
        delta.push((p.t-refs[j++].t)*1000);
    }
  }
  return {tp:delta.length,fp:predictions.length-delta.length,fn:labels.length-delta.length,delta};
}

export function evaluate(records) {
  requireValid(Array.isArray(records) && records.length,'empty manifest');
  const subjects = new Map(), videos = new Set(), sessions = new Set();
  const results = [];
  for (const r of records) {
    const {subject_id:id,session_id:session,video_hash:hash,split,labels,samples} = r;
    requireValid([id,session,r.model,r.condition,r.label_source].every(x=>typeof x==='string' && x.trim()) &&
      /^[a-f0-9]{64}$/.test(hash) && ['train','dev','test'].includes(split) &&
      [r.fps,r.width,r.height].every(x=>Number.isFinite(x)&&x>0) && [1,-1].includes(r.direction) &&
      r.consent===true && r.rights===true,'invalid metadata or missing permission');
    requireValid(!subjects.has(id)||subjects.get(id)===split,'subject leakage');
    requireValid(!videos.has(hash)&&!sessions.has(session),'duplicate session or video');
    subjects.set(id,split); videos.add(hash); sessions.add(session);
    const entry = {session,split,condition:r.condition};
    if (r.exclusion) {
      requireValid(typeof r.exclusion==='string' && r.exclusion.trim(),'invalid exclusion');
      results.push({...entry,reason:r.exclusion}); continue;
    }
    requireValid(r.consensus===true && Array.isArray(r.reviewers) && new Set(r.reviewers.map(x=>String(x).trim())).size>=2 &&
      r.reviewers.every(x=>typeof x==='string'&&x.trim()),'two reviewers and consensus required');
    requireValid(ordered(samples)&&samples.length && samples.every(x=>typeof x.valid==='boolean' &&
      (!x.valid || (Number.isFinite(x.hipX)&&x.hipX>=0&&x.hipX<=1&&Number.isFinite(x.scale)&&x.scale>0&&Number.isFinite(x.signedSeparation)))),'invalid samples');
    requireValid(ordered(labels)&&labels.every(e=>['left','right'].includes(e.side)&&e.t<=samples.at(-1).t),'invalid labels');
    const {comparison:c} = summarize(samples);
    const reason = c.direction && c.direction!==r.direction ? 'direction_mismatch' : c.reasons[0];
    const row = {...entry,window:c.window,reason};
    if (!c.direction || c.direction!==r.direction) { results.push(row); continue; }
    for (const k of ['contact','crossing']) {
      if (k==='contact' && reason) continue;
      const events = c[k];
      row[k] = {...match(labels,events),countError:Math.abs(events.length-labels.length),
        delay:events.map(e=>(e.confirmed-e.t)*1000)};
    }
    results.push(row);
  }
  function aggregate(all) {
    const good=all.filter(x=>x.contact && x.crossing);
    const out={total:all.length,paired:good.length,coverage:good.length/all.length};
    function score(a) {
      const sum=key=>a.reduce((s,x)=>s+x[key],0);
      const tp=sum('tp'),fp=sum('fp'),fn=sum('fn');
      return {scored:a.length,coverage:a.length/all.length,tp,fp,fn,f1:2*tp+fp+fn ? 2*tp/(2*tp+fp+fn) : null,
        countMAE:mean(a.map(x=>x.countError)),timingBiasMs:mean(a.flatMap(x=>x.delta)),
        confirmationMs:mean(a.flatMap(x=>x.delay))};
    }
    for (const k of ['contact','crossing']) out[k]=score(good.map(x=>x[k]));
    out.crossingAll=score(all.filter(x=>x.crossing).map(x=>x.crossing));
    return out;
  }
  const splits = Object.fromEntries([...new Set(results.map(r=>r.split))].map(split=>{
    const rows=results.filter(x=>x.split===split);
    return [split,{...aggregate(rows),conditions:Object.fromEntries([...new Set(rows.map(x=>x.condition))]
      .map(c=>[c,aggregate(rows.filter(x=>x.condition===c))]))}];
  }));
  return {version:VERSION,splits,results};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const file=resolve(process.argv[2]);
  const records=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  for (const row of records) {
    if (!row.exclusion && row.labels_file)
      row.labels=JSON.parse(readFileSync(resolve(dirname(file),row.labels_file),'utf8'));
    if (!row.exclusion && row.report) {
      const report=JSON.parse(readFileSync(resolve(dirname(file),row.report),'utf8'));
      requireValid(report.version===VERSION,'report version mismatch');
      row.samples=report.samples;
    }
  }
  console.log(JSON.stringify(evaluate(records),null,2));
}
