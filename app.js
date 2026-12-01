(() => {
  const STORE = 'anywhere-workout-v1';
  const defaults = [
    { id: 'warmup', name: '5 Min Warm Up', unit: 'check', warmup: true },
    { id: 'squats', name: 'Bodyweight Squats (any style)', unit: 'reps' },
    { id: 'pushups', name: 'Push Ups (any style)', unit: 'reps' },
    { id: 'plank', name: 'Plank', unit: 'seconds' },
    { id: 'reverse-plank', name: 'Reverse Plank', unit: 'seconds' },
    { id: 'side-plank-r', name: 'Side Plank R', unit: 'seconds' },
    { id: 'side-plank-l', name: 'Side Plank L', unit: 'seconds' },
    { id: 'pike-pushups', name: 'Pike Push Ups', unit: 'reps' },
    { id: 'tricep-dips', name: 'Tricep Dips', unit: 'reps' },
    { id: 'bowing', name: 'Bowing', unit: 'reps' }
  ];
  const $ = (s) => document.querySelector(s);
  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  };
  const parse = (value) => {
    try { return JSON.parse(value); } catch { return null; }
  };
  let state = parse(localStorage.getItem(STORE)) || { exercises: defaults, days: {} };
  if (!Array.isArray(state.exercises) || !state.days || typeof state.days !== 'object') state = { exercises: defaults, days: {} };
  let selectedDate = todayISO();
  let deferredInstall = null;
  let toastTimer;

  function save(message='Saved') {
    localStorage.setItem(STORE, JSON.stringify(state));
    const status = $('#save-status');
    status.textContent = message;
    window.clearTimeout(save.statusTimer);
    save.statusTimer = window.setTimeout(() => status.textContent = 'Ready when you are', 1800);
  }
  function dayRecord(date=selectedDate) {
    if (!state.days[date]) state.days[date] = {};
    return state.days[date];
  }
  function esc(text) {
    return String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function shortDate(iso) {
    const [y,m,d] = iso.split('-').map(Number);
    return new Date(y,m-1,d).toLocaleDateString(undefined,{month:'short',day:'numeric'});
  }
  function headingDate(iso) {
    if (iso === todayISO()) return 'Today';
    const [y,m,d] = iso.split('-').map(Number);
    return new Date(y,m-1,d).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
  }
  function renderToday() {
    $('#log-date').value = selectedDate;
    $('#day-heading').textContent = headingDate(selectedDate);
    const day = dayRecord();
    let reps=0, seconds=0;
    for (const ex of state.exercises) {
      if (ex.unit === 'check') continue;
      const sets = Array.isArray(day[ex.id]) ? day[ex.id] : [];
      const sum = sets.reduce((a,n)=>a+(Number(n)||0),0);
      if (ex.unit === 'seconds') seconds += sum; else reps += sum;
    }
    $('#score-total').textContent = (reps+seconds).toLocaleString();
    $('#rep-total').textContent = reps.toLocaleString();
    $('#second-total').textContent = seconds.toLocaleString();
    $('#exercise-list').innerHTML = state.exercises.map(ex => {
      if (ex.unit === 'check') {
        const checked = Boolean(day[ex.id]);
        return `<article class="exercise-card warmup-card"><div><h3 class="exercise-name">${esc(ex.name)}</h3><div class="unit-label">A little movement to get started</div></div><input class="warmup-check" data-warmup="${esc(ex.id)}" type="checkbox" aria-label="Mark ${esc(ex.name)} complete" ${checked?'checked':''}></article>`;
      }
      const sets = Array.isArray(day[ex.id]) ? day[ex.id] : [];
      const unitLabel = ex.unit === 'seconds' ? 'Seconds held' : 'Reps';
      const chips = sets.length ? sets.map((n,i)=>`<button class="set-chip" data-remove="${esc(ex.id)}" data-index="${i}" type="button" aria-label="Remove set ${i+1}: ${n} ${unitLabel.toLowerCase()}">${n}</button>`).join('') : '<span class="empty-sets">No sets yet</span>';
      const hint = ex.unit === 'seconds' ? 'e.g. 30 sec' : 'e.g. 10 reps';
      return `<article class="exercise-card"><div class="exercise-top"><div><h3 class="exercise-name">${esc(ex.name)}</h3><div class="unit-label">${unitLabel}</div></div></div><div class="sets" aria-label="Logged sets for ${esc(ex.name)}">${chips}</div><form class="entry-row" data-exercise="${esc(ex.id)}"><input class="set-input" name="amount" type="number" min="1" step="1" inputmode="numeric" placeholder="${hint}" aria-label="${unitLabel} for ${esc(ex.name)}" required><button class="add-set" type="submit">＋ Log set</button></form></article>`;
    }).join('');
  }
  function totalFor(date, exerciseId=null) {
    const day = state.days[date] || {};
    if (exerciseId) return (day[exerciseId] || []).reduce((a,n)=>a+(Number(n)||0),0);
    return state.exercises.reduce((sum,ex)=>sum+(ex.unit === 'check' ? 0 : (day[ex.id] || []).reduce((a,n)=>a+(Number(n)||0),0)),0);
  }
  function lastDates(n=14) {
    const result=[]; const now=new Date(); now.setHours(12,0,0,0);
    for(let i=n-1;i>=0;i--){const d=new Date(now);d.setDate(d.getDate()-i);result.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`);}
    return result;
  }
  function chartSvg(values, color='var(--blue)') {
    const W=360,H=155,L=28,R=5,T=10,B=27, iw=W-L-R, ih=H-T-B;
    const max=Math.max(5,...values.map(v=>v.value));
    const points=values.map((v,i)=>({x:L+(values.length===1?iw/2:i*iw/(values.length-1)),y:T+ih-(v.value/max)*ih}));
    const guides=[0,.5,1].map(t=>{const y=T+ih*(1-t);return `<line x1="${L}" y1="${y}" x2="${W-R}" y2="${y}" stroke="#414b50" stroke-width="1"/><text x="${L-6}" y="${y+4}" fill="#899499" font-size="10" text-anchor="end">${Math.round(max*t)}</text>`}).join('');
    const line=points.map(p=>`${p.x},${p.y}`).join(' ');
    const path=points.length>1?`<polyline points="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`:'';
    const dots=points.map((p,i)=>`<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${color}"><title>${shortDate(values[i].date)}: ${values[i].value}</title></circle>`).join('');
    const labels=values.map((v,i)=>i%3===0||i===values.length-1?`<text x="${points[i].x}" y="${H-5}" fill="#899499" font-size="9" text-anchor="middle">${shortDate(v.date)}</text>`:'').join('');
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${guides}${path}${dots}${labels}</svg>`;
  }
  function renderTrends() {
    const dates=lastDates();
    const daily=dates.map(date=>({date,value:totalFor(date)}));
    $('#daily-chart').innerHTML=chartSvg(daily);
    const sum=daily.reduce((a,d)=>a+d.value,0), active=daily.filter(d=>d.value>0).length;
    $('#trend-total').textContent=`${sum.toLocaleString()} points in 14 days`;
    $('#active-days').textContent=`${active} active ${active===1?'day':'days'}`;
    const selector=$('#exercise-select');
    const previous=selector.value;
    const options=state.exercises.filter(x=>x.unit!=='check');
    selector.innerHTML=options.map(ex=>`<option value="${esc(ex.id)}">${esc(ex.name)}</option>`).join('');
    if(options.some(x=>x.id===previous)) selector.value=previous;
    renderExerciseChart();
  }
  function renderExerciseChart() {
    const id=$('#exercise-select').value;
    const ex=state.exercises.find(x=>x.id===id);
    const values=lastDates().map(date=>({date,value:totalFor(date,id)}));
    $('#exercise-chart').innerHTML=chartSvg(values);
    const sum=values.reduce((a,d)=>a+d.value,0), best=Math.max(0,...values.map(d=>d.value));
    const unit=ex?.unit==='seconds'?'sec':'reps';
    $('#exercise-total').textContent=`${sum.toLocaleString()} ${unit} in 14 days`;
    $('#exercise-best').textContent=`Best day: ${best ? `${best} ${unit}` : '—'}`;
    $('#exercise-chart').setAttribute('aria-label',`${ex?.name||'Exercise'} volume for the last 14 days`);
  }
  function switchView(name) {
    document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
    document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==`${name}-view`);
    if(name==='trends') renderTrends();
  }
  function toast(message) {
    const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2100);
  }
  function download(name,content,type) {
    const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function csvCell(value) { return `"${String(value).replaceAll('"','""')}"`; }

  $('#log-date').value=selectedDate;
  $('#log-date').addEventListener('change',e=>{if(e.target.value){selectedDate=e.target.value;renderToday();}});
  $('#exercise-list').addEventListener('submit',e=>{
    const form=e.target.closest('form[data-exercise]');if(!form)return;e.preventDefault();
    const input=form.elements.amount;const value=Math.floor(Number(input.value));if(!Number.isFinite(value)||value<1)return;
    const id=form.dataset.exercise;const day=dayRecord();if(!Array.isArray(day[id]))day[id]=[];day[id].push(value);save('Set logged');renderToday();
    const next=document.querySelector(`[data-exercise="${CSS.escape(id)}"] .set-input`);next?.focus();
  });
  $('#exercise-list').addEventListener('change',e=>{
    const input=e.target.closest('[data-warmup]');if(!input)return;
    const day=dayRecord();if(input.checked)day[input.dataset.warmup]=true;else delete day[input.dataset.warmup];save(input.checked?'Warm up checked off':'Updated');
  });
  $('#exercise-list').addEventListener('click',e=>{
    const chip=e.target.closest('[data-remove]');if(!chip)return;
    const sets=dayRecord()[chip.dataset.remove];if(!Array.isArray(sets))return;sets.splice(Number(chip.dataset.index),1);save('Set removed');renderToday();
  });
  document.querySelectorAll('.tab').forEach(button=>button.addEventListener('click',()=>switchView(button.dataset.view)));
  $('#exercise-select').addEventListener('change',renderExerciseChart);
  $('#add-exercise').addEventListener('click',()=>$('#exercise-dialog').showModal());
  $('#exercise-form').addEventListener('submit',e=>{
    e.preventDefault();const name=$('#new-name').value.trim();if(!name)return;
    const id=`custom-${Date.now().toString(36)}`;state.exercises.push({id,name,unit:$('#new-unit').value});save('Exercise added');$('#exercise-form').reset();$('#exercise-dialog').close();renderToday();
  });
  $('#backup-button').addEventListener('click',()=>download(`anywhere-workout-backup-${todayISO()}.json`,JSON.stringify({format:'anywhere-workout-v1',...state},null,2),'application/json'));
  $('#restore-button').addEventListener('click',()=>$('#restore-input').click());
  $('#restore-input').addEventListener('change',async e=>{
    const file=e.target.files?.[0];if(!file)return;
    try{const data=parse(await file.text());if(!data||!Array.isArray(data.exercises)||!data.days||typeof data.days!=='object')throw new Error('Invalid backup');if(!confirm('Replace this device’s current exercise list and history with the selected backup?'))return;state={exercises:data.exercises,days:data.days};save('Backup restored');renderToday();renderTrends();toast('Backup restored');}
    catch{toast('That file does not look like an Anywhere Workout backup.');}
    finally{e.target.value='';}
  });
  $('#csv-button').addEventListener('click',()=>{
    const rows=[['Date','Exercise','Unit','Set number','Amount']];
    for(const date of Object.keys(state.days).sort())for(const ex of state.exercises){const val=state.days[date][ex.id];if(ex.unit==='check'){if(val)rows.push([date,ex.name,'check',1,'done']);continue;}if(Array.isArray(val))val.forEach((n,i)=>rows.push([date,ex.name,ex.unit,i+1,n]));}
    download(`anywhere-workout-log-${todayISO()}.csv`,rows.map(row=>row.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
  });
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('#install-button').hidden=false;});
  $('#install-button').addEventListener('click',async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$('#install-button').hidden=true;});
  renderToday();
  if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
