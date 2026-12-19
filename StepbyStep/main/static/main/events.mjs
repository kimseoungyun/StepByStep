const sides = ['left', 'right'];
const footKeys = sides.flatMap(s => [s+'Heel', s+'Toe']);
const median = (a,b,c) => [a,b,c].sort((x,y)=>x-y)[1];

function segments(rows, keys) {
  const groups = [];
  let group;
  for (const r of rows) {
    if (!r.valid || !keys.every(k => Number.isFinite(r[k]))) { group = null; continue; }
    if (!group || r.t - group.at(-1).t > .3) groups.push(group = []);
    group.push(r);
  }
  return groups;
}

export function crossings(rows) {
  return segments(rows, ['signedSeparation']).map(group => {
    let sign = 0;
    const events = [];
    for (const {t, signedSeparation:x} of group) {
      const next = x > .12 ? 1 : x < -.12 ? -1 : 0;
      if (next && sign && next !== sign) events.push({t, sign:next, confirmed:t});
      if (next) sign = next;
    }
    return events;
  });
}

// Image y increases downwards. A three-frame median needs one future sample.
function contacts(group, dir) {
  const smooth = [];
  for (let i=1; i<group.length-1; i++) {
    const r = {...group[i], confirmed:group[i+1].t};
    for (const k of footKeys) r[k] = median(group[i-1][k], r[k], group[i+1][k]);
    smooth.push(r);
  }
  const events = [];
  for (const side of sides) {
    const heel = side+'Heel', toe = side+'Toe';
    let last = -Infinity;
    for (let i=1; i<smooth.length-1; i++) {
      const r = smooth[i], next = smooth[i+1];
      const lead = dir * r.signedSeparation * (side === 'left' ? 1 : -1);
      // Above 30 fps the same downward motion covers fewer pixels per frame.
      const tolerance = .025 * Math.min(1, 30 * (next.t - r.t));
      if (lead < .12 || r.t-last < .35 || Math.abs(next[heel]-r[heel]) > tolerance + 1e-9) continue;
      let descending = false;
      for (let j=i-1; j>=0 && r.t-smooth[j].t<=.32; j--) {
        const p = smooth[j];
        if (r[heel]-p[heel] >= .065 && next[toe]-p[toe] >= .035) {
          descending = true;
          break;
        }
      }
      if (!descending) continue;
      events.push({side,t:r.t,confirmed:next.confirmed});
      last = r.t;
    }
  }
  return events.sort((a,b)=>a.t-b.t);
}

export function compare(rows, usable) {
  const result = {crossing:[], contact:[], reasons:[], direction:null};
  if (!usable) return {...result,reasons:['quality']};
  const groups = segments(rows,['hipX','scale','signedSeparation']);
  const main = groups.sort((a,b)=>b.length-a.length)[0];
  if (!main || main.length < rows.length*.5 || main.at(-1).t-main[0].t < 3)
    return {...result,reasons:['fragmented']};
  const dx = main.at(-1).hipX-main[0].hipX;
  const dir = Math.sign(dx);
  if (Math.abs(dx) < .5*main[0].scale) return {...result,reasons:['no_progress']};
  let peak = -Infinity;
  for (const r of main) {
    peak = Math.max(peak,dir*r.hipX);
    if (peak-dir*r.hipX > .4*r.scale) return {...result,reasons:['turn']};
  }
  result.direction = dir;
  result.crossing = crossings(main).flat().map(({t,sign,confirmed}) =>
    ({t,confirmed,side:sign===dir?'left':'right'}));
  const feet = segments(main,footKeys);
  const n = feet.reduce((sum,g)=>sum+g.length,0);
  if (n < main.length*.7) result.reasons.push('feet_hidden');
  else {
    result.contact = feet.flatMap(g=>contacts(g,dir));
    if (result.contact.length < 2) result.reasons.push('few_contacts');
    else if (result.contact.some((e,i,a)=>i && (e.side===a[i-1].side || e.t-a[i-1].t<.25)))
      result.reasons.push('ambiguous');
  }
  if (result.reasons.length) result.contact = [];
  result.window = [main[0].t, main.at(-1).t];
  return result;
}
