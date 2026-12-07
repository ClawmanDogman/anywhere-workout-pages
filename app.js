(() => {
  const STORE = 'anywhere-workout-v1'; // Keep the V1 key so existing device data carries forward.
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
  const todayISO = () => toISO(new Date());
  const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const parse = (value) => { try { return JSON.parse(value); } catch { return null; } };
  const dateObj = (iso) => { const [y,m,d]=iso.split('-').map(Number); return new Date(y,m-1,d,12); };
  const addDays = (iso,n) => { const d=dateObj(iso);d.setDate(d.getDate()+n);return toISO(d); };
  const dayDiff = (a,b) => Math.round((dateObj(b)-dateObj(a))/86400000);
  const state = parse(localStorage.getItem(STORE)) || { exercises: defaults, days: {}, sessions: [], settings: { sound: true, haptics: true } };
  if (!Array.isArray(state.exercises) || !state.days || typeof state.days !== 'object') { state.exercises=defaults;state.days={}; }
  if (!Array.isArray(state.sessions)) state.sessions=[];
  if (!state.settings || typeof state.settings!=='object') state.settings={};
  if (typeof state.settings.sound!=='boolean') state.settings.sound=true;
  if (typeof state.settings.haptics!=='boolean') state.settings.haptics=true;
  let selectedDate=todayISO(), selectedSessionDate=todayISO(), deferredInstall=null, toastTimer=null;
  let timerMode='idle', timerInterval=null, timerDeadline=0, countdownValue=0, wakeLock=null;

  function save(message='Saved') {
    localStorage.setItem(STORE,JSON.stringify(state));
    const status=$('#save-status');status.textContent=message;
    window.clearTimeout(save.statusTimer);save.statusTimer=window.setTimeout(()=>status.textContent='Ready when you are',1800);
  }
  function dayRecord(date=selectedDate) { if(!state.days[date])state.days[date]={};return state.days[date]; }
  function esc(text) { return String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function shortDate(iso) { return dateObj(iso).toLocaleDateString(undefined,{month:'short',day:'numeric'}); }
  function headingDate(iso) { if(iso===todayISO())return 'Today';return dateObj(iso).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'}); }
  function activeDay(date) {
    const d=state.days[date]||{};
    return state.exercises.some(ex=>ex.unit==='check'?Boolean(d[ex.id]):Array.isArray(d[ex.id])&&d[ex.id].some(n=>Number(n)>0));
  }
  function streakStats() {
    const active=Object.keys(state.days).filter(activeDay).sort();
    let best=0,run=0,previous=null;
    for(const date of active){run=previous&&dayDiff(previous,date)===1?run+1:1;best=Math.max(best,run);previous=date;}
    let current=0;const today=todayISO();let cursor=active.includes(today)?today:addDays(today,-1);
    while(active.includes(cursor)){current++;cursor=addDays(cursor,-1);}
    return {current,best,loggedToday:active.includes(today)};
  }
  function renderToday() {
    $('#log-date').value=selectedDate;$('#day-heading').textContent=headingDate(selectedDate);
    const day=dayRecord();let reps=0,seconds=0;
    for(const ex of state.exercises){if(ex.unit==='check')continue;const sets=Array.isArray(day[ex.id])?day[ex.id]:[];const sum=sets.reduce((a,n)=>a+(Number(n)||0),0);if(ex.unit==='seconds')seconds+=sum;else reps+=sum;}
    $('#score-total').textContent=(reps+seconds).toLocaleString();$('#rep-total').textContent=reps.toLocaleString();$('#second-total').textContent=seconds.toLocaleString();
    const streak=streakStats();$('#current-streak').textContent=streak.current;$('#streak-caption').textContent=streak.loggedToday?'You showed up today. Keep it easy and keep it going.':streak.current?'Your streak is alive. Any baseline activity counts today.':'Log any baseline activity to begin.';
    $('#exercise-list').innerHTML=state.exercises.map(ex=>{
      if(ex.unit==='check'){const checked=Boolean(day[ex.id]);return `<article class="exercise-card warmup-card"><div><h3 class="exercise-name">${esc(ex.name)}</h3><div class="unit-label">A little movement to get started</div></div><input class="warmup-check" data-warmup="${esc(ex.id)}" type="checkbox" aria-label="Mark ${esc(ex.name)} complete" ${checked?'checked':''}></article>`;}
      const sets=Array.isArray(day[ex.id])?day[ex.id]:[];const unitLabel=ex.unit==='seconds'?'Seconds held':'Reps';
      const chips=sets.length?sets.map((n,i)=>`<button class="set-chip" data-remove="${esc(ex.id)}" data-index="${i}" type="button" aria-label="Remove set ${i+1}: ${n} ${unitLabel.toLowerCase()}">${n}</button>`).join(''):'<span class="empty-sets">No sets yet</span>';
      const hint=ex.unit==='seconds'?'e.g. 30 sec':'e.g. 10 reps';
      return `<article class="exercise-card"><div class="exercise-top"><div><h3 class="exercise-name">${esc(ex.name)}</h3><div class="unit-label">${unitLabel}</div></div></div><div class="sets" aria-label="Logged sets for ${esc(ex.name)}">${chips}</div><form class="entry-row" data-exercise="${esc(ex.id)}"><input class="set-input" name="amount" type="number" min="1" step="1" inputmode="numeric" placeholder="${hint}" aria-label="${unitLabel} for ${esc(ex.name)}" required><button class="add-set" type="submit">+ Log set</button></form></article>`;
    }).join('');
    renderTimer();
  }
  function totalFor(date,exerciseId=null) {
    const day=state.days[date]||{};if(exerciseId)return (day[exerciseId]||[]).reduce((a,n)=>a+(Number(n)||0),0);
    return state.exercises.reduce((sum,ex)=>sum+(ex.unit==='check'?0:(day[ex.id]||[]).reduce((a,n)=>a+(Number(n)||0),0)),0);
  }
  function lastDates(n=14) { const result=[];for(let i=n-1;i>=0;i--)result.push(addDays(todayISO(),-i));return result; }
  function chartSvg(values,color='var(--blue)') {
    const W=360,H=155,L=28,R=5,T=10,B=27,iw=W-L-R,ih=H-T-B,max=Math.max(5,...values.map(v=>v.value));
    const points=values.map((v,i)=>({x:L+(values.length===1?iw/2:i*iw/(values.length-1)),y:T+ih-(v.value/max)*ih}));
    const guides=[0,.5,1].map(t=>{const y=T+ih*(1-t);return `<line x1="${L}" y1="${y}" x2="${W-R}" y2="${y}" stroke="#414b50" stroke-width="1"/><text x="${L-6}" y="${y+4}" fill="#899499" font-size="10" text-anchor="end">${Math.round(max*t)}</text>`}).join('');
    const line=points.map(p=>`${p.x},${p.y}`).join(' ');const path=points.length>1?`<polyline points="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`:'';
    const dots=points.map((p,i)=>`<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${color}"><title>${shortDate(values[i].date)}: ${values[i].value}</title></circle>`).join('');
    const labels=values.map((v,i)=>i%3===0||i===values.length-1?`<text x="${points[i].x}" y="${H-5}" fill="#899499" font-size="9" text-anchor="middle">${shortDate(v.date)}</text>`:'').join('');
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${guides}${path}${dots}${labels}</svg>`;
  }
  function renderTrends() {
    const dates=lastDates(),daily=dates.map(date=>({date,value:totalFor(date)}));$('#daily-chart').innerHTML=chartSvg(daily);
    const sum=daily.reduce((a,d)=>a+d.value,0),active=daily.filter(d=>activeDay(d.date)).length;$('#trend-total').textContent=`${sum.toLocaleString()} points in 14 days`;$('#active-days').textContent=`${active} active ${active===1?'day':'days'}`;
    const selector=$('#exercise-select'),previous=selector.value,options=state.exercises.filter(x=>x.unit!=='check');selector.innerHTML=options.map(ex=>`<option value="${esc(ex.id)}">${esc(ex.name)}</option>`).join('');if(options.some(x=>x.id===previous))selector.value=previous;renderExerciseChart();
    $('#best-streak').textContent=streakStats().best;renderSessionHistory();
  }
  function renderExerciseChart() {
    const id=$('#exercise-select').value,ex=state.exercises.find(x=>x.id===id),values=lastDates().map(date=>({date,value:totalFor(date,id)}));$('#exercise-chart').innerHTML=chartSvg(values);
    const sum=values.reduce((a,d)=>a+d.value,0),best=Math.max(0,...values.map(d=>d.value)),unit=ex?.unit==='seconds'?'sec':'reps';$('#exercise-total').textContent=`${sum.toLocaleString()} ${unit} in 14 days`;$('#exercise-best').textContent=`Best day: ${best?`${best} ${unit}`:'-'}`;$('#exercise-chart').setAttribute('aria-label',`${ex?.name||'Exercise'} volume for the last 14 days`);
  }
  function cycleFor(category,asOf=todayISO()) {
    const logs=state.sessions.filter(s=>s.category===category&&s.date<=asOf).sort((a,b)=>a.date.localeCompare(b.date)||String(a.id).localeCompare(String(b.id)));
    const c={level:1,progress:0,lastWorkout:null,windowStart:null,windowEnd:null};
    for(const log of logs){
      const date=log.date;
      if(!c.lastWorkout){c.lastWorkout=date;c.progress=1;c.windowStart=addDays(date,2);c.windowEnd=addDays(c.windowStart,2);continue;}
      if(date< c.windowStart){ // An extra session during recovery restarts the two-sleep recovery.
        c.lastWorkout=date;c.windowStart=addDays(date,2);c.windowEnd=addDays(c.windowStart,2);continue;
      }
      while(date>c.windowEnd){c.level=Math.max(1,c.level-1);c.progress=0;c.windowStart=addDays(c.windowEnd,1);c.windowEnd=addDays(c.windowStart,2);}
      c.progress+=1;
      if(c.progress>=2){if(c.level<4)c.level+=1;c.progress=0;}
      c.lastWorkout=date;c.windowStart=addDays(date,2);c.windowEnd=addDays(c.windowStart,2);
    }
    if(!c.lastWorkout)return {...c,phase:'new'};
    if(asOf<c.windowStart)return {...c,phase:'recovery',days:c.windowStart?dayDiff(asOf,c.windowStart):0};
    while(asOf>c.windowEnd){c.level=Math.max(1,c.level-1);c.progress=0;c.windowStart=addDays(c.windowEnd,1);c.windowEnd=addDays(c.windowStart,2);}
    return {...c,phase:'window',days:dayDiff(asOf,c.windowEnd)+1};
  }
  function workoutCard(category,title,color) {
    const cycle=cycleFor(category),logs=state.sessions.filter(s=>s.category===category).sort((a,b)=>b.date.localeCompare(a.date)||String(b.id).localeCompare(String(a.id))).slice(0,4);
    let phaseText,phaseDetail;
    if(cycle.phase==='new'){phaseText='Ready when you are';phaseDetail='Log a session to begin your recovery cycle.';}
    else if(cycle.phase==='recovery'){phaseText='Rest and recover';phaseDetail=`Workout window opens ${cycle.days===1?'tomorrow':`in ${cycle.days} days`}.`}
    else {phaseText='Workout window open';phaseDetail=cycle.days===1?'Window closes today.':`${cycle.days} days remaining in this window.`}
    const progressText=cycle.level===4?'Top level reached':cycle.progress===1?'One workout toward the next level':'Build momentum with two on-time workouts';
    const entries=logs.length?logs.map(s=>`<div class="session-entry"><span><strong>${shortDate(s.date)}</strong>${s.note?`<small>${esc(s.note)}</small>`:''}</span><button type="button" class="remove-session" data-session-delete="${esc(s.id)}" aria-label="Delete ${title} session from ${shortDate(s.date)}">×</button></div>`).join(''):'<p class="empty-history">No sessions logged yet.</p>';
    return `<article class="training-card ${category}" style="--accent:${color}"><div class="training-top"><div><p class="eyebrow">${title.toUpperCase()} WORKOUT</p><h3>Level ${cycle.level}<span> / 4</span></h3></div><div class="level-ring" aria-label="Level ${cycle.level} of 4"><span>${cycle.level}</span></div></div><div class="phase-box"><div class="phase-icon" aria-hidden="true">${cycle.phase==='recovery'?'◷':cycle.phase==='window'?'⌛':'✦'}</div><div><strong>${phaseText}</strong><span>${phaseDetail}</span></div></div><div class="momentum-row"><span>${progressText}</span><span class="level-dots">${[1,2,3,4].map(i=>`<i class="${i<=cycle.level?'filled':''}"></i>`).join('')}</span></div><form class="session-form" data-session="${category}"><label class="sr-only" for="note-${category}">${title} workout notes</label><input id="note-${category}" name="note" class="text-input" maxlength="100" placeholder="Workout notes (optional)"><button class="log-workout-button" type="submit">+ Log ${title.toLowerCase()} workout</button></form><div class="session-log"><p class="eyebrow">RECENT SESSIONS</p>${entries}</div></article>`;
  }
  function renderWorkouts() {
    $('#session-date').value=selectedSessionDate;
    $('#training-cards').innerHTML=workoutCard('strength','Strength','#f28a62')+workoutCard('cardio','Cardio','#78d5a2');
  }
  function renderSessionHistory() {
    const sessions=[...state.sessions].sort((a,b)=>b.date.localeCompare(a.date)||String(b.id).localeCompare(String(a.id))).slice(0,10);
    $('#session-history').innerHTML=sessions.length?sessions.map(s=>`<div class="history-line ${esc(s.category)}"><i></i><span><strong>${s.category==='strength'?'Strength':'Cardio'}</strong><small>${shortDate(s.date)}${s.note?` · ${esc(s.note)}`:''}</small></span></div>`).join(''):'<p class="empty-history">Dedicated workouts will appear here.</p>';
  }
  function switchView(name) {
    document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.view===name));document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==`${name}-view`);
    if(name==='trends')renderTrends();if(name==='workouts')renderWorkouts();
  }
  function toast(message) { const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2300); }
  function download(name,content,type) { const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000); }
  function csvCell(value) { return `"${String(value).replaceAll('"','""')}"`; }
  function vibrate(pattern=18) { if(state.settings.haptics&&navigator.vibrate)navigator.vibrate(pattern); }
  function sound(kind='ding') {
    if(!state.settings.sound)return;
    try{
      const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)return;const ctx=new AudioCtx();if(ctx.state==='suspended')ctx.resume();
      const now=ctx.currentTime;
      const partials=kind==='bell'?[[520,.5,2.5],[660,.32,2.1],[790,.2,1.8],[1040,.1,1.3]]:[[880,.24,.28],[1320,.12,.22]];
      partials.forEach(([freq,gain,decay],i)=>{const osc=ctx.createOscillator(),amp=ctx.createGain(),filter=ctx.createBiquadFilter();osc.type='sine';osc.frequency.value=freq*(i===0?1:1+(i*.002));filter.type='lowpass';filter.frequency.value=kind==='bell'?2400:3200;amp.gain.setValueAtTime(.0001,now);amp.gain.exponentialRampToValueAtTime(gain,now+.012);amp.gain.exponentialRampToValueAtTime(.0001,now+decay);osc.connect(filter);filter.connect(amp);amp.connect(ctx.destination);osc.start(now);osc.stop(now+decay+.03);});
      setTimeout(()=>ctx.close().catch(()=>{}),kind==='bell'?2800:500);
    }catch{}
  }
  function renderTimer() {
    const display=$('#timer-display'),button=$('#timer-button'),caption=$('#timer-caption');
    if(timerMode==='idle'){display.textContent='5:00';button.textContent='Start timer';button.disabled=false;caption.textContent='A little movement to get started.';return;}
    if(timerMode==='countdown'){display.textContent=`0:0${countdownValue}`;button.textContent='Cancel';button.disabled=false;caption.textContent='Get ready…';return;}
    if(timerMode==='running'){const remaining=Math.max(0,Math.ceil((timerDeadline-Date.now())/1000));display.textContent=`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`;button.textContent='End timer';button.disabled=false;caption.textContent='Nice and easy. Keep moving.';return;}
    display.textContent='5:00';button.textContent='Start timer';button.disabled=false;caption.textContent='Warm-up complete. You’re ready to go.';
  }
  async function requestWakeLock() { try{if('wakeLock'in navigator)wakeLock=await navigator.wakeLock.request('screen');}catch{wakeLock=null;} }
  async function releaseWakeLock() { try{await wakeLock?.release();}catch{}wakeLock=null; }
  function finishTimer() {
    clearInterval(timerInterval);timerInterval=null;timerMode='done';sound('bell');vibrate([25,50,35]);
    const day=dayRecord(todayISO()),warm=state.exercises.find(e=>e.unit==='check'&&e.warmup);if(warm)day[warm.id]=true;save('Warm-up complete');renderToday();toast('Warm-up complete — great work!');releaseWakeLock();
  }
  function timerTick() {
    if(timerMode==='countdown'){countdownValue--;if(countdownValue<=0){timerMode='running';timerDeadline=Date.now()+5*60*1000;sound('bell');vibrate(24);requestWakeLock();}renderTimer();return;}
    if(timerMode==='running'){if(Date.now()>=timerDeadline){finishTimer();return;}renderTimer();}
  }
  function startTimer() {
    if(timerMode==='countdown'||timerMode==='running'){timerMode='idle';clearInterval(timerInterval);timerInterval=null;releaseWakeLock();renderTimer();toast('Warm-up timer stopped.');return;}
    selectedDate=todayISO();timerMode='countdown';countdownValue=5;sound('ding');renderToday();timerInterval=setInterval(timerTick,1000);
  }

  $('#log-date').value=selectedDate;$('#session-date').value=selectedSessionDate;$('#sound-setting').checked=state.settings.sound;$('#haptic-setting').checked=state.settings.haptics;
  $('#log-date').addEventListener('change',e=>{if(e.target.value){selectedDate=e.target.value;renderToday();}});
  $('#session-date').addEventListener('change',e=>{if(e.target.value&&e.target.value<=todayISO()){selectedSessionDate=e.target.value;renderWorkouts();}else{e.target.value=selectedSessionDate;toast('Choose today or an earlier date.');}});
  $('#exercise-list').addEventListener('submit',e=>{const form=e.target.closest('form[data-exercise]');if(!form)return;e.preventDefault();const input=form.elements.amount,value=Math.floor(Number(input.value));if(!Number.isFinite(value)||value<1)return;const id=form.dataset.exercise,day=dayRecord();if(!Array.isArray(day[id]))day[id]=[];day[id].push(value);save('Set logged');sound();vibrate();renderToday();document.querySelector(`[data-exercise="${CSS.escape(id)}"] .set-input`)?.focus();});
  $('#exercise-list').addEventListener('change',e=>{const input=e.target.closest('[data-warmup]');if(!input)return;const day=dayRecord();if(input.checked){day[input.dataset.warmup]=true;sound();vibrate();}else delete day[input.dataset.warmup];save(input.checked?'Warm up checked off':'Updated');renderToday();});
  $('#exercise-list').addEventListener('click',e=>{const chip=e.target.closest('[data-remove]');if(!chip)return;const sets=dayRecord()[chip.dataset.remove];if(!Array.isArray(sets))return;sets.splice(Number(chip.dataset.index),1);save('Set removed');renderToday();});
  $('#training-cards').addEventListener('submit',e=>{const form=e.target.closest('form[data-session]');if(!form)return;e.preventDefault();if(selectedSessionDate>todayISO()){toast('Choose today or an earlier date.');return;}const category=form.dataset.session,note=form.elements.note.value.trim();state.sessions.push({id:`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`,category,date:selectedSessionDate,note});save(`${category==='strength'?'Strength':'Cardio'} workout logged`);sound();vibrate();renderWorkouts();toast('Great work! Time to rest up and recover.');});
  $('#training-cards').addEventListener('click',e=>{const btn=e.target.closest('[data-session-delete]');if(!btn)return;state.sessions=state.sessions.filter(s=>s.id!==btn.dataset.sessionDelete);save('Session removed');renderWorkouts();});
  $('#timer-button').addEventListener('click',startTimer);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&timerMode==='running'){requestWakeLock();timerTick();}});
  document.querySelectorAll('.tab').forEach(button=>button.addEventListener('click',()=>switchView(button.dataset.view)));$('#exercise-select').addEventListener('change',renderExerciseChart);
  $('#add-exercise').addEventListener('click',()=>$('#exercise-dialog').showModal());
  $('#exercise-form').addEventListener('submit',e=>{e.preventDefault();const name=$('#new-name').value.trim();if(!name)return;const id=`custom-${Date.now().toString(36)}`;state.exercises.push({id,name,unit:$('#new-unit').value});save('Exercise added');$('#exercise-form').reset();$('#exercise-dialog').close();renderToday();});
  $('#sound-setting').addEventListener('change',e=>{state.settings.sound=e.target.checked;save('Sound preference saved');if(e.target.checked)sound();});$('#haptic-setting').addEventListener('change',e=>{state.settings.haptics=e.target.checked;save('Haptic preference saved');vibrate();});
  $('#backup-button').addEventListener('click',()=>download(`anywhere-workout-backup-${todayISO()}.json`,JSON.stringify({format:'anywhere-workout-v2',...state},null,2),'application/json'));
  $('#restore-button').addEventListener('click',()=>$('#restore-input').click());
  $('#restore-input').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const data=parse(await file.text());if(!data||!Array.isArray(data.exercises)||!data.days||typeof data.days!=='object')throw new Error('Invalid backup');if(!confirm('Replace this device’s current exercise list, workout history, and preferences with the selected backup?'))return;state.exercises=data.exercises;state.days=data.days;state.sessions=Array.isArray(data.sessions)?data.sessions:[];state.settings={sound:data.settings?.sound!==false,haptics:data.settings?.haptics!==false};save('Backup restored');$('#sound-setting').checked=state.settings.sound;$('#haptic-setting').checked=state.settings.haptics;renderToday();renderWorkouts();renderTrends();toast('Backup restored');}catch{toast('That file does not look like an Anywhere Workout backup.');}finally{e.target.value='';}});
  $('#csv-button').addEventListener('click',()=>{const rows=[['Date','Log type','Exercise or category','Unit','Set number','Amount','Notes']];for(const date of Object.keys(state.days).sort())for(const ex of state.exercises){const val=state.days[date][ex.id];if(ex.unit==='check'){if(val)rows.push([date,'Anywhere workout',ex.name,'check',1,'done','']);continue;}if(Array.isArray(val))val.forEach((n,i)=>rows.push([date,'Anywhere workout',ex.name,ex.unit,i+1,n,'']));}for(const s of [...state.sessions].sort((a,b)=>a.date.localeCompare(b.date)))rows.push([s.date,'Dedicated session',s.category==='strength'?'Strength':'Cardio','workout',1,'done',s.note||'']);download(`anywhere-workout-log-${todayISO()}.csv`,rows.map(row=>row.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');});
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('#install-button').hidden=false;});$('#install-button').addEventListener('click',async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$('#install-button').hidden=true;});
  renderToday();renderWorkouts();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
