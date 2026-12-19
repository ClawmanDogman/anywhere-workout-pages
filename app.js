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
  let timerMode='idle', timerInterval=null, timerDeadline=0, wakeLock=null;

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

  function scoreBreakdown(date) {
    let reps=0,seconds=0;
    for(const ex of state.exercises){
      if(ex.unit==='seconds')seconds+=totalFor(date,ex.id);
      if(ex.unit==='reps')reps+=totalFor(date,ex.id);
    }
    return {reps,seconds};
  }

  function renderSummary() {
    const {reps,seconds}=scoreBreakdown(todayISO());
    $('#score-total').textContent=(reps+seconds).toLocaleString();
    $('#rep-total').textContent=reps.toLocaleString();
    $('#second-total').textContent=seconds.toLocaleString();
    const {current,loggedToday}=streakStats();
    $('#current-streak').textContent=current;
    $('#streak-unit').textContent=current===1?'day':'days';
    $('#streak-caption').textContent=loggedToday?'✓ Logged today':current?'Keep it going today':'Start with a warm-up';
  }

  function renderToday() {
    $('#log-date').value=selectedDate;
    $('#day-heading').textContent=headingDate(selectedDate);
    const day=state.days[selectedDate]||{};
    renderSummary();
    const past=$('#past-score');
    past.hidden=selectedDate===todayISO();
    if(!past.hidden){
      const {reps,seconds}=scoreBreakdown(selectedDate);
      past.textContent=`${(reps+seconds).toLocaleString()} points · ${reps} reps · ${seconds} sec`;
    }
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

  let range='30';
  const periods={'10':'Last 10 days','30':'Last 30 days','90':'Last 90 days','6m':'Last 6 months','12m':'Last 12 months',all:'All time'};

  function trendDates(period) {
    const end=todayISO();
    let start;
    if(period==='all'){
      start=Object.keys(state.days).filter(date=>date<=end&&activeDay(date)).sort()[0]||end;
    }else if(period.endsWith('m')){
      // Subtract whole calendar months, clamping to the last valid day.
      const d=dateObj(end),day=d.getDate();
      d.setMonth(d.getMonth()-parseInt(period,10),1);
      d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));
      start=addDays(toISO(d),1);
    }else start=addDays(end,1-Number(period));
    return Array.from({length:dayDiff(start,end)+1},(_,i)=>addDays(start,i));
  }

  function chartSvg(dates,values,average) {
    const peak=values.reduce((n,v)=>Math.max(n,v),Math.max(2,average));
    const step=10**Math.floor(Math.log10(peak/2));
    const max=2*Math.ceil(peak/(2*step))*step;
    const left=Math.max(30,String(max).length*7+6),right=348,top=10,bottom=132;
    const x=i=>values.length===1?(left+right)/2:left+i*(right-left)/(values.length-1);
    const y=n=>bottom-(bottom-top)*n/max;
    const guides=[0,max/2,max].map(n=>`
      <line x1="${left}" x2="${right}" y1="${y(n)}" y2="${y(n)}" stroke="#465055"/>
      <text x="${left-7}" y="${y(n)+4}" text-anchor="end">${n}</text>`).join('');
    const points=values.map((v,i)=>`${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
    const dots=values.length>31?'':values.map((v,i)=>`
      <circle cx="${x(i)}" cy="${y(v)}" r="${values.length<=10?3.7:2.4}" fill="var(--blue)">
        <title>${shortDate(dates[i])} · ${v}</title>
      </circle>`).join('');
    const count=Math.min(dates.length>365?4:5,dates.length);
    const labels=Array.from({length:count},(_,j)=>{
      const i=count===1?0:Math.round(j*(dates.length-1)/(count-1));
      const date=dateObj(dates[i]);
      const label=dates.length>365?date.toLocaleDateString(undefined,{month:'short',year:'2-digit'}):shortDate(dates[i]);
      const anchor=count===1?'middle':j===0?'start':j===count-1?'end':'middle';
      return `<text x="${x(i)}" y="154" text-anchor="${anchor}">${esc(label)}</text>`;
    }).join('');
    return `<svg viewBox="0 0 360 160" aria-hidden="true">
      <g fill="#b3bdc1" font-size="11">${guides}${labels}</g>
      <polyline points="${points}" fill="none" stroke="var(--blue)" stroke-width="${values.length>90?1.4:2.4}" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="${left}" x2="${right}" y1="${y(average)}" y2="${y(average)}" stroke="var(--avg)" stroke-width="1.8" stroke-dasharray="5 4"/>
      ${dots}</svg>`;
  }

  function drawTrend(key,dates,id,unit,title){
    const values=dates.map(date=>totalFor(date,id));
    const average=trendDates('30').reduce((sum,date)=>sum+totalFor(date,id),0)/30;
    const label=average.toLocaleString(undefined,{maximumFractionDigits:average>0&&average<0.1?2:1});
    const chart=$(`#${key}-chart`);
    chart.innerHTML=chartSvg(dates,values,average);
    chart.setAttribute('aria-label',`${title}, ${periods[range]}, 30-day average ${label} ${unit}`);
    $(`#${key}-average`).textContent=`30d avg · ${label} ${unit}`;
    return {sum:values.reduce((a,b)=>a+b,0),best:values.reduce((a,b)=>Math.max(a,b),0)};
  }

  function renderTrends() {
    const dates=trendDates(range);
    $('#range-title').textContent=periods[range];
    document.querySelectorAll('[data-range]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.range===range));
    const {sum}=drawTrend('daily',dates,null,'pts','Daily score');
    const active=dates.filter(activeDay).length;
    $('#trend-total').textContent=`${sum.toLocaleString()} points`;
    $('#active-days').textContent=`${active} active ${active===1?'day':'days'}`;
    const selector=$('#exercise-select'),previous=selector.value;
    const options=state.exercises.filter(ex=>ex.unit!=='check');
    selector.innerHTML=options.map(ex=>`<option value="${esc(ex.id)}">${esc(ex.name)}</option>`).join('');
    if(options.some(ex=>ex.id===previous))selector.value=previous;
    renderExerciseChart();
    $('#best-streak').textContent=streakStats().best;
    renderSessionHistory();
  }

  function renderExerciseChart() {
    const id=$('#exercise-select').value,ex=state.exercises.find(x=>x.id===id);
    const unit=ex?.unit==='seconds'?'sec':'reps';
    const {sum,best}=drawTrend('exercise',trendDates(range),id,unit,ex?.name||'Exercise');
    $('#exercise-total').textContent=`${sum.toLocaleString()} ${unit}`;
    $('#exercise-best').textContent=`Best day: ${best.toLocaleString()} ${unit}`;
  }

  $('.ranges').addEventListener('click',event=>{
    const button=event.target.closest('[data-range]');
    if(!button)return;
    range=button.dataset.range;
    renderTrends();
  });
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

  const categories=['strength','cardio'];
  const midnight=iso=>dateObj(iso).setHours(0,0,0,0);
  function phaseInfo(cycle,now) {
    if(cycle.phase==='new')return {
      summary:'Ready for your first session',title:'Ready when you are',
      detail:'Log a session to start your cycle.'
    };
    const resting=cycle.phase==='recovery';
    const from=midnight(resting?cycle.lastWorkout:cycle.windowStart);
    const until=midnight(resting?cycle.windowStart:addDays(cycle.windowEnd,1));
    const total=until-from,left=Math.max(0,until-now);
    const hours=left/3600000;
    const remaining=hours<1?`${Math.max(1,Math.ceil(left/60000))} min`:`${Math.ceil(hours)}h`;
    const opens=cycle.days===1?'tomorrow':`on ${shortDate(cycle.windowStart)}`;
    return {
      summary:resting?'Complete · Rest and recover':`${cycle.days===1?'Closes today':'Window open'} · ${remaining} left`,
      title:resting?'Rest and recover':'Workout window open',
      detail:resting?`Opens ${opens}`:cycle.days===1?'Closes tonight':`Through ${shortDate(cycle.windowEnd)}`,
      ratio:Math.min(1,left/total),
      time:`${remaining} / ${total/3600000}h left`
    };
  }

  function updateCycles() {
    const now=new Date();
    for(const category of categories){
      const cycle=cycleFor(category,toISO(now));
      const info=phaseInfo(cycle,now.getTime());
      $(`#${category}-status`).textContent=info.summary;
      const status=$(`#${category}-phase`);
      if(!status)continue;
      status.dataset.phase=cycle.phase;
      status.innerHTML=`<strong>${info.title}</strong>
        <div class="time-row"><span>${info.detail}</span>${info.time?`<b>${info.time}</b>`:''}</div>
        ${info.time?`<progress max="1" value="${info.ratio}" aria-label="${category} ${info.title}" aria-valuetext="${info.time}"></progress>`:''}`;
    }
  }

  function workoutCard(category,title) {
    const cycle=cycleFor(category);
    const logs=state.sessions.filter(s=>s.category===category)
      .sort((a,b)=>b.date.localeCompare(a.date)||String(b.id).localeCompare(String(a.id))).slice(0,4);
    const progressText=cycle.level===4?'Top level reached':cycle.progress===1?'One more on-time workout to level up':'Two on-time workouts to level up';
    const entries=logs.length?logs.map(s=>`<div class="session-entry">
      <span><strong>${shortDate(s.date)}</strong>${s.note?`<small>${esc(s.note)}</small>`:''}</span>
      <button type="button" class="remove-session" data-session-delete="${esc(s.id)}" aria-label="Delete ${title} session from ${shortDate(s.date)}">×</button>
    </div>`).join(''):'<p class="empty-history">No sessions logged yet.</p>';
    return `<article class="training-card ${category}" id="card-${category}" tabindex="-1">
      <div class="training-top">
        <div><p class="eyebrow">${title.toUpperCase()} WORKOUT</p>
          <h3>Level ${cycle.level}<span> / 4</span></h3>
          <div class="momentum-row">${progressText}</div>
        </div>
        <div class="level-ring" aria-hidden="true" style="--fill:${cycle.level*25}%"><span>${cycle.level}</span></div>
      </div>
      <div class="phase-box" id="${category}-phase"></div>
      <form class="session-form" data-session="${category}">
        <label class="sr-only" for="note-${category}">${title} workout notes</label>
        <input id="note-${category}" name="note" class="text-input" maxlength="100" placeholder="Workout notes (optional)">
        <button class="log-workout-button" type="submit">+ Log ${title.toLowerCase()} workout</button>
      </form>
      <div class="session-log"><p class="eyebrow">RECENT SESSIONS</p>${entries}</div>
    </article>`;
  }

  function renderWorkouts(clearNote) {
    const drafts=categories.map(key=>key===clearNote?'':$(`#note-${key}`)?.value||'');
    $('#session-date').value=selectedSessionDate;
    $('#training-cards').innerHTML=workoutCard('strength','Strength')+workoutCard('cardio','Cardio');
    categories.forEach((key,i)=>{$(`#note-${key}`).value=drafts[i];});
    updateCycles();
  }

  document.querySelectorAll('[data-cycle]').forEach(button=>button.addEventListener('click',()=>{
    switchView('workouts');
    const card=$(`#card-${button.dataset.cycle}`);
    card.focus({preventScroll:true});
    card.scrollIntoView({block:'nearest'});
  }));

  let calendarDate=todayISO();
  function refreshClock(){
    const today=todayISO();
    if(calendarDate===today){updateCycles();return;}
    if(selectedDate===calendarDate)selectedDate=today;
    if(selectedSessionDate===calendarDate)selectedSessionDate=today;
    calendarDate=today;
    renderToday();
    renderWorkouts();
    if(!$('#trends-view').hidden)renderTrends();
  }
  setInterval(refreshClock,30000);
  window.addEventListener('pageshow',refreshClock);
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

  // Use one context unlocked by the user's tap. Schedule each short sequence
  // on the audio clock so the spacing doesn't depend on UI refreshes.
  let audioContext;
  const timerVoices=new Set();
  const fallbackDing=[[1318.51,.17,1.05],[2639,.077,.70],[3978,.037,.35],[5520,.018,.16]];
  const boop=[[440,.12,.18],[880,.016,.10]];
  let cueGeneration=0;
  // Decode once in advance, including when the file comes from the offline cache.
  const dingSample=fetch('./ding.wav').then(async response=>{
    if(!response.ok)throw new Error('Sound unavailable');
    const decoder=new OfflineAudioContext(2,1,44100);
    return decoder.decodeAudioData(await response.arrayBuffer());
  }).catch(()=>null);
  function audioClock(){
    if(!state.settings.sound)return;
    try{
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)return;
      if(!audioContext||audioContext.state==='closed')audioContext=new Context();
      if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});
      return audioContext;
    }catch{return;}
  }
  function playTone(ctx,partials,at,timed=false){
    if(!ctx)return;
    for(const [hz,volume,decay] of partials){
      const voice=ctx.createOscillator(),gain=ctx.createGain();
      voice.frequency.value=hz;
      const attack=partials===fallbackDing ? .003 : .014;
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(volume,at+attack);
      gain.gain.exponentialRampToValueAtTime(.0001,at+decay);
      voice.connect(gain).connect(ctx.destination);
      if(timed)timerVoices.add(voice);
      voice.onended=()=>{timerVoices.delete(voice);voice.disconnect();gain.disconnect();};
      voice.start(at);
      voice.stop(at+decay+.01);
    }
  }
  async function playDing(ctx,at,timed=false){
    const generation=cueGeneration;
    const sample=await dingSample;
    if(!state.settings.sound||(timed&&generation!==cueGeneration))return;
    if(timed&&at<ctx.currentTime-.09)return;
    const start=Math.max(at,ctx.currentTime);
    if(!sample){
      playTone(ctx,fallbackDing,start,timed);
      return;
    }
    const voice=ctx.createBufferSource(),gain=ctx.createGain();
    voice.buffer=sample;
    // Leave room for the three overlapping bell tails at each timer boundary.
    gain.gain.value=timed ? .48 : .78;
    voice.connect(gain).connect(ctx.destination);
    if(timed)timerVoices.add(voice);
    voice.onended=()=>{timerVoices.delete(voice);voice.disconnect();gain.disconnect();};
    voice.start(start);
  }
  function sound(){
    const ctx=audioClock();
    if(ctx)playDing(ctx,ctx.currentTime);
  }
  function clearCues(){
    cueGeneration++;
    for(const voice of timerVoices)voice.stop();
    timerVoices.clear();
  }
  function scheduleCues(){
    clearCues();
    if(!timerInterval)return;
    const ctx=audioClock();
    if(!ctx)return;
    const now=Date.now(),base=ctx.currentTime;
    for(const boundary of [timerDeadline-300000,timerDeadline]){
      for(const offset of [-3000,-2000,-1000,0,165,330]){
        const delay=boundary+offset-now;
        if(delay < -90)continue;
        const at=base+Math.max(0,delay)/1000;
        if(offset<0)playTone(ctx,boop,at,true);
        else playDing(ctx,at,true);
      }
    }
  }

  function renderTimer() {
    const display=$('#timer-display'),button=$('#timer-button'),caption=$('#timer-caption');
    const ready=timerMode==='countdown',running=timerMode==='running';
    const end=ready?timerDeadline-300000:timerDeadline;
    const seconds=running||ready?Math.max(0,Math.ceil((end-Date.now())/1000)):300;
    display.textContent=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
    button.textContent=ready?'Cancel':running?'End timer':'Start timer';
    caption.textContent=ready?'Get ready…':running?'Nice and easy. Keep moving.':
      timerMode==='done'?'Warm-up complete. You’re ready to go.':'A little movement to get started.';
  }
  async function requestWakeLock() {
    if(!navigator.wakeLock||wakeLock&&!wakeLock.released)return;
    try{
      const lock=await navigator.wakeLock.request('screen');
      if(!timerInterval)await lock.release();
      else wakeLock=lock;
    }catch{}
  }
  function releaseWakeLock() {
    wakeLock?.release().catch(()=>{});
    wakeLock=null;
  }
  function timerTick() {
    if(!timerInterval)return;
    if(Date.now()>=timerDeadline){
      clearInterval(timerInterval);
      timerInterval=null;
      timerMode='done';
      vibrate([25,50,35]);
      const day=dayRecord(toISO(new Date(timerDeadline)));
      const warm=state.exercises.find(e=>e.unit==='check'&&e.warmup);
      if(warm)day[warm.id]=true;
      save('Warm-up complete');
      renderToday();
      if(!$('#trends-view').hidden)renderTrends();
      toast('Warm-up complete — great work!');
      releaseWakeLock();
      return;
    }
    if(timerMode==='countdown'&&Date.now()>=timerDeadline-300000){
      timerMode='running';
      vibrate(24);
    }
    renderTimer();
  }
  function startTimer() {
    if(timerInterval){
      clearInterval(timerInterval);
      timerInterval=null;
      timerMode='idle';
      clearCues();
      releaseWakeLock();
      renderTimer();
      toast('Warm-up timer stopped.');
      return;
    }
    selectedDate=todayISO();
    timerMode='countdown';
    audioClock();
    timerDeadline=Date.now()+303000;
    timerInterval=setInterval(timerTick,125);
    scheduleCues();
    requestWakeLock();
    renderToday();
  }

  $('#timer-button').addEventListener('click',startTimer);
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState!=='visible')return;
    refreshClock();
    if(timerInterval){
      scheduleCues();
      timerTick();
      if(timerInterval)requestWakeLock();
    }
  });
  $('#log-date').value=selectedDate;$('#session-date').value=selectedSessionDate;$('#sound-setting').checked=state.settings.sound;$('#haptic-setting').checked=state.settings.haptics;
  $('#log-date').addEventListener('change',e=>{if(e.target.value){selectedDate=e.target.value;renderToday();}});
  $('#session-date').addEventListener('change',e=>{if(e.target.value&&e.target.value<=todayISO()){selectedSessionDate=e.target.value;renderWorkouts();}else{e.target.value=selectedSessionDate;toast('Choose today or an earlier date.');}});
  $('#exercise-list').addEventListener('submit',e=>{const form=e.target.closest('form[data-exercise]');if(!form)return;e.preventDefault();const input=form.elements.amount,value=Math.floor(Number(input.value));if(!Number.isFinite(value)||value<1)return;const id=form.dataset.exercise,day=dayRecord();if(!Array.isArray(day[id]))day[id]=[];day[id].push(value);save('Set logged');sound();vibrate();renderToday();document.querySelector(`[data-exercise="${CSS.escape(id)}"] .set-input`)?.focus();});
  $('#exercise-list').addEventListener('change',e=>{const input=e.target.closest('[data-warmup]');if(!input)return;const day=dayRecord();if(input.checked){day[input.dataset.warmup]=true;sound();vibrate();}else delete day[input.dataset.warmup];save(input.checked?'Warm up checked off':'Updated');renderToday();});
  $('#exercise-list').addEventListener('click',e=>{const chip=e.target.closest('[data-remove]');if(!chip)return;const sets=dayRecord()[chip.dataset.remove];if(!Array.isArray(sets))return;sets.splice(Number(chip.dataset.index),1);save('Set removed');renderToday();});
  $('#training-cards').addEventListener('submit',e=>{const form=e.target.closest('form[data-session]');if(!form)return;e.preventDefault();if(selectedSessionDate>todayISO()){toast('Choose today or an earlier date.');return;}const category=form.dataset.session,note=form.elements.note.value.trim();state.sessions.push({id:`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`,category,date:selectedSessionDate,note});save(`${category==='strength'?'Strength':'Cardio'} workout logged`);sound();vibrate();renderWorkouts(category);toast(selectedSessionDate===todayISO()?'Great work! Time to rest up and recover.':'Session saved · Cycle updated');});
  $('#training-cards').addEventListener('click',e=>{const btn=e.target.closest('[data-session-delete]');if(!btn)return;state.sessions=state.sessions.filter(s=>s.id!==btn.dataset.sessionDelete);save('Session removed');renderWorkouts();});
  document.querySelectorAll('.tab').forEach(button=>button.addEventListener('click',()=>switchView(button.dataset.view)));$('#exercise-select').addEventListener('change',renderExerciseChart);
  $('#add-exercise').addEventListener('click',()=>$('#exercise-dialog').showModal());
  $('#exercise-form').addEventListener('submit',e=>{e.preventDefault();const name=$('#new-name').value.trim();if(!name)return;const id=`custom-${Date.now().toString(36)}`;state.exercises.push({id,name,unit:$('#new-unit').value});save('Exercise added');$('#exercise-form').reset();$('#exercise-dialog').close();renderToday();});
  $('#sound-setting').addEventListener('change',e=>{state.settings.sound=e.target.checked;save('Sound preference saved');scheduleCues();if(e.target.checked&&!timerInterval)sound();});$('#haptic-setting').addEventListener('change',e=>{state.settings.haptics=e.target.checked;save('Haptic preference saved');vibrate();});
  $('#backup-button').addEventListener('click',()=>download(`anywhere-workout-backup-${todayISO()}.json`,JSON.stringify({format:'anywhere-workout-v2',...state},null,2),'application/json'));
  $('#restore-button').addEventListener('click',()=>$('#restore-input').click());
  $('#restore-input').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const data=parse(await file.text());if(!data||!Array.isArray(data.exercises)||!data.days||typeof data.days!=='object')throw new Error('Invalid backup');if(!confirm('Replace this device’s current exercise list, workout history, and preferences with the selected backup?'))return;state.exercises=data.exercises;state.days=data.days;state.sessions=Array.isArray(data.sessions)?data.sessions:[];state.settings={sound:data.settings?.sound!==false,haptics:data.settings?.haptics!==false};save('Backup restored');scheduleCues();$('#sound-setting').checked=state.settings.sound;$('#haptic-setting').checked=state.settings.haptics;renderToday();renderWorkouts();renderTrends();toast('Backup restored');}catch{toast('That file does not look like an Anywhere Workout backup.');}finally{e.target.value='';}});
  $('#csv-button').addEventListener('click',()=>{const rows=[['Date','Log type','Exercise or category','Unit','Set number','Amount','Notes']];for(const date of Object.keys(state.days).sort())for(const ex of state.exercises){const val=state.days[date][ex.id];if(ex.unit==='check'){if(val)rows.push([date,'Anywhere workout',ex.name,'check',1,'done','']);continue;}if(Array.isArray(val))val.forEach((n,i)=>rows.push([date,'Anywhere workout',ex.name,ex.unit,i+1,n,'']));}for(const s of [...state.sessions].sort((a,b)=>a.date.localeCompare(b.date)))rows.push([s.date,'Dedicated session',s.category==='strength'?'Strength':'Cardio','workout',1,'done',s.note||'']);download(`anywhere-workout-log-${todayISO()}.csv`,rows.map(row=>row.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');});
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('#install-button').hidden=false;});$('#install-button').addEventListener('click',async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$('#install-button').hidden=true;});
  renderToday();renderWorkouts();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
