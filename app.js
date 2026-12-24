import {calculateSpeed,angle,nearest,crossing,samplePixel,locateBall} from './core.mjs';
const $=id=>document.getElementById(id),video=$('video'),overlay=$('overlay'),ctx=overlay.getContext('2d');
const scratch=document.createElement('canvas'),sc=scratch.getContext('2d',{willReadFrequently:true});
const S={url:null,loaded:false,busy:false,cancel:false,release:null,arrival:null,bounce:null,contact:null,ball:null,target:null,trail:[],proposal:null,poses:[],picking:null,observations:[]};
let history=[];try{history=JSON.parse(localStorage.getItem('bowliq-history-v1')||'[]');if(!Array.isArray(history))history=[];}catch{}
const f=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
const fps=()=>Number($('fps').value),factor=()=>Number($('factor').value),step=()=>factor()/fps();
const eventIds=['release','arrival','bounce','contact'];
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error)}
function sync(){
  for(const id of ['reset','release','arrival','bounce','contact','prev','next','play','pose'])$(id).disabled=!S.loaded||S.busy;
  $('file').disabled=S.busy;$('seek').disabled=S.busy;
  for(const id of ['fps','factor','style','arm','distance','endpoint'])$(id).disabled=S.busy;
  $('seed').disabled=!S.loaded||S.release===null||S.busy;
  $('target').disabled=!S.loaded||S.busy;
  $('track').disabled=!S.loaded||S.busy||!S.ball||S.target===null||S.release===null;
  $('cancel').hidden=!S.busy;$('accept').hidden=S.proposal===null;$('accept').disabled=S.busy;
  $('save').disabled=!S.loaded||S.busy||!measurement();$('export').disabled=!history.length&&!measurement();
  for(const id of eventIds)$(id+'Label').textContent=S[id]===null?'Not marked':f(S[id],3)+' s (video)';
  updateSpeed();
}
function measurement(){return calculateSpeed(Number($('distance').value),S.release,S.arrival,fps(),factor());}
function updateSpeed(){
  const m=measurement();
  $('speed').textContent=m?f(m.kmh)+' km/h':'— km/h';$('mph').textContent=m?f(m.mph)+' mph':'— mph';
  $('elapsed').textContent=m?f(m.time,4)+' s':'—';$('frameCount').textContent=m?f(m.frameIntervals,1):'—';
  $('range').textContent=m?f(m.low)+'–'+(m.high===null?'?':f(m.high))+' km/h':'—';
  $('resultNote').textContent=m?'Average horizontal speed. Range shows timing sensitivity only, not distance or tracking uncertainty.':S.release!==null&&S.arrival!==null?'Arrival must follow release; enter a positive distance.':'Confirm release and arrival timestamps. Not radar-equivalent release speed.';
  $('save').disabled=!S.loaded||S.busy||!m;$('export').disabled=!m&&!history.length;
}
function clearClip(){
  video.pause();video.removeAttribute('src');video.load();if(S.url)URL.revokeObjectURL(S.url);
  Object.assign(S,{url:null,loaded:false,busy:false,cancel:false,release:null,arrival:null,bounce:null,contact:null,ball:null,target:null,trail:[],proposal:null,poses:[],picking:null,observations:[]});
  $('workspace').hidden=true;$('drop').hidden=false;$('file').value='';$('poseStatus').textContent='Upload a video to begin. The pose model downloads on first use; video remains local.';
  $('trackStatus').textContent='Waiting for release, ball and target.';overlay.classList.remove('picking');
  renderObservations();sync();
}
async function load(file){
  if(!file||S.busy)return;clearClip();
  if(file.size>500*1024*1024){status('Clip exceeds the 500 MB limit.',true);return;}
  if(!file.type.startsWith('video/')&&!/\.(mp4|mov|webm)$/i.test(file.name)){status('Choose a supported video file.',true);return;}
  S.url=URL.createObjectURL(file);video.src=S.url;status('Reading video metadata…');
  try{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish(new Error('Video metadata timed out.')),12000);
      const finish=err=>{clearTimeout(timer);video.removeEventListener('loadedmetadata',ok);video.removeEventListener('error',bad);err?reject(err):resolve()};
      const ok=()=>finish(),bad=()=>finish(new Error('This browser could not decode the video. Try exporting H.264 MP4.'));
      video.addEventListener('loadedmetadata',ok,{once:true});video.addEventListener('error',bad,{once:true});
      if(video.readyState>=1)ok();
    });
    if(!Number.isFinite(video.duration)||video.duration<=0||video.duration>60.001)throw new Error('Clips must be 60 seconds or shorter. Trim the video and try again.');
    S.loaded=true;$('drop').hidden=true;$('workspace').hidden=false;$('seek').max=video.duration;
    overlay.width=video.videoWidth;overlay.height=video.videoHeight;
    $('clipInfo').textContent=video.videoWidth+' × '+video.videoHeight+' · '+f(video.duration,2)+' seconds · Set capture FPS below';
    status('Scrub to the instant the ball leaves the hand, then mark release.');sync();draw();
  }catch(e){clearClip();status(e.message,true)}
}
$('file').addEventListener('change',e=>load(e.target.files[0]));
for(const ev of ['dragover','dragleave','drop'])$('drop').addEventListener(ev,e=>{e.preventDefault();$('drop').classList.toggle('drag',ev==='dragover');if(ev==='drop')load(e.dataTransfer.files[0]);});
$('reset').onclick=()=>{clearClip();status('Choose another bowling video.');};
function seek(t){
  const end=Math.max(0,video.duration-.001),target=Math.max(0,Math.min(end,t));
  if(Math.abs(video.currentTime-target)<.0001&&!video.seeking&&video.readyState>=2)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(new Error('Video seek timed out.')),4000);
    const finish=error=>{clearTimeout(timer);video.removeEventListener('seeked',ok);video.removeEventListener('error',bad);error?reject(error):resolve()};
    const ok=()=>finish(),bad=()=>finish(new Error('Video decode failed.'));
    video.addEventListener('seeked',ok,{once:true});video.addEventListener('error',bad,{once:true});video.currentTime=target;
  });
}
$('seek').addEventListener('input',()=>{if(!S.busy){video.pause();video.currentTime=Number($('seek').value)}});
$('prev').onclick=()=>{video.pause();seek(video.currentTime-step()).catch(e=>status(e.message,true));};
$('next').onclick=()=>{video.pause();seek(video.currentTime+step()).catch(e=>status(e.message,true));};
$('play').onclick=()=>{if(S.busy)return;video.paused?video.play().catch(e=>status(e.message,true)):video.pause()};
video.addEventListener('play',()=>{$('play').textContent='Pause';tick()});video.addEventListener('pause',()=>{$('play').textContent='Play';draw()});
video.addEventListener('seeked',draw);video.addEventListener('loadeddata',draw);video.addEventListener('timeupdate',draw);
function tick(){draw();if(!video.paused)requestAnimationFrame(tick)}
function invalidateTrack(){S.ball=null;S.trail=[];S.proposal=null;$('trackStatus').textContent='Pick the ball at release and arrival line again.'}
for(const id of eventIds)$(id).onclick=()=>{if(!S.loaded||S.busy)return;video.pause();S[id]=video.currentTime;if(id==='release')invalidateTrack();if(id==='arrival')S.proposal=null;sync();renderPoseMetrics();draw()};
for(const id of ['fps','factor','style','arm','distance','endpoint'])$(id).addEventListener('change',()=>{if(['fps','factor'].includes(id))invalidateTrack();sync();renderPoseMetrics();draw()});
$('distance').addEventListener('input',updateSpeed);
$('showPose').onchange=draw;$('showTrack').onchange=draw;
const connections=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[29,31],[28,30],[30,32],[0,7],[0,8]];
function draw(){
  if(!S.loaded)return;
  $('timestamp').textContent=f(video.currentTime,3)+' s';$('seek').value=video.currentTime;
  ctx.clearRect(0,0,overlay.width,overlay.height);const w=overlay.width,h=overlay.height;
  ctx.lineWidth=Math.max(2,w/350);ctx.lineCap='round';
  if(S.target!==null){ctx.strokeStyle='#e8d48b';ctx.setLineDash([10,8]);ctx.beginPath();ctx.moveTo(S.target*w,0);ctx.lineTo(S.target*w,h);ctx.stroke();ctx.setLineDash([])}
  if($('showTrack').checked){
    const trail=S.trail.filter(p=>p.t<=video.currentTime+step()/2);
    ctx.strokeStyle='#e9c777';ctx.fillStyle='#e9c777';ctx.beginPath();trail.forEach((p,i)=>i?ctx.lineTo(p.x*w,p.y*h):ctx.moveTo(p.x*w,p.y*h));ctx.stroke();
    const latest=trail.at(-1);if(latest){ctx.beginPath();ctx.arc(latest.x*w,latest.y*h,Math.max(5,w/140),0,Math.PI*2);ctx.stroke()}
    if(S.ball){ctx.beginPath();ctx.arc(S.ball.x*w,S.ball.y*h,Math.max(5,w/160),0,Math.PI*2);ctx.stroke()}
  }
  if($('showPose').checked){
    const pose=nearest(S.poses,video.currentTime,.18*factor());
    if(pose){ctx.strokeStyle='#b6ec83';ctx.fillStyle='#b6ec83';for(const [a,b] of connections){const A=pose.points[a],B=pose.points[b];if(!visible(A)||!visible(B))continue;ctx.beginPath();ctx.moveTo(A.x*w,A.y*h);ctx.lineTo(B.x*w,B.y*h);ctx.stroke()}
      for(const p of pose.points){if(!visible(p))continue;ctx.beginPath();ctx.arc(p.x*w,p.y*h,Math.max(2,w/350),0,Math.PI*2);ctx.fill()}}
  }
}
function pick(mode){video.pause();S.picking=mode;overlay.classList.add('picking');status(mode==='ball'?'Click the center of the cricket ball on the release frame.':'Click the target plane in a side-on view.')}
$('seed').onclick=async()=>{try{video.pause();await seek(S.release);pick('ball')}catch(e){status(e.message,true)}};
$('target').onclick=()=>pick('target');
overlay.addEventListener('click',e=>{
  if(!S.picking||S.busy)return;const r=overlay.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  if(S.picking==='ball')S.ball={x,y};else S.target=x;
  S.trail=[];S.proposal=null;S.picking=null;overlay.classList.remove('picking');status('Marker saved.');sync();draw();
});
function frame(){const scale=Math.min(1,900/video.videoWidth);scratch.width=Math.round(video.videoWidth*scale);scratch.height=Math.round(video.videoHeight*scale);sc.drawImage(video,0,0,scratch.width,scratch.height);return sc.getImageData(0,0,scratch.width,scratch.height)}
function busy(value){S.busy=value;S.cancel=false;if(value){video.pause();S.picking=null;overlay.classList.remove('picking')}sync()}
$('cancel').onclick=()=>{S.cancel=true;status('Stopping after the current frame…')};
$('track').onclick=async()=>{
  if(S.busy||!S.ball||S.target===null||S.release===null)return;
  busy(true);const oldTime=video.currentTime;S.trail=[];S.proposal=null;
  const target=S.target,start=S.release;
  try{
    if(Math.abs(S.ball.x-target)<.03)throw new Error('Ball and arrival line are too close in the image. Use a wide side-on recording.');
    await seek(start);let prior=frame(),w=prior.width,h=prior.height,p={x:S.ball.x*w,y:S.ball.y*h,t:start},velocity=null;
    const reference=samplePixel(prior.data,w,h,p.x,p.y),dir=Math.sign(target*w-p.x);
    S.trail.push({x:p.x/w,y:p.y/h,t:p.t});
    const dt=step(),end=Math.min(video.duration-.002,start+2.5*factor());
    for(let t=start+dt;t<=end&&!S.cancel;t+=dt){
      await seek(t);const image=frame(), radius=Math.min(w*.18,Math.max(18,w*.08,velocity?Math.hypot(velocity.x,velocity.y)*1.8:0));
      const predicted={x:p.x+(velocity?.x??dir*radius*.4),y:p.y+(velocity?.y??0)};
      const candidate=locateBall(image.data,prior.data,w,h,predicted,reference,radius);
      if(!candidate||dir*(candidate.x-p.x)<-3)break;
      const next={x:candidate.x,y:candidate.y,t:video.currentTime};
      velocity={x:next.x-p.x,y:next.y-p.y};S.trail.push({x:next.x/w,y:next.y/h,t:next.t});
      const cross=crossing(p,next,target*w);
      if(cross!==null&&S.trail.length>=4){S.proposal=cross;break}
      p=next;prior=image;$('trackStatus').textContent='Tracking '+S.trail.length+' candidate points…';draw();
    }
    $('trackStatus').textContent=S.cancel?'Tracking cancelled.':S.proposal!==null?'Candidate arrival '+f(S.proposal,3)+' s. Review the trail and confirm manually.':'Track lost or no reliable crossing. Use manual arrival marking; no speed inferred.';
    await seek(S.proposal??oldTime);
  }catch(e){$('trackStatus').textContent=e.message;S.proposal=null}
  finally{busy(false);draw()}
};
$('accept').onclick=()=>{if(S.proposal===null)return;S.arrival=S.proposal;S.proposal=null;$('trackStatus').textContent='Candidate accepted. Review result and distance.';sync();renderPoseMetrics();draw()};
let makePose=null;
async function createPose(){
  const version='0.10.21';
  if(!makePose)makePose=import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@'+version+'/+esm');
  const {FilesetResolver,PoseLandmarker}=await makePose;
  const files=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@'+version+'/wasm');
  const options={baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',delegate:'CPU'},runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:.6,minPosePresenceConfidence:.6,minTrackingConfidence:.6};
  return PoseLandmarker.createFromOptions(files,options);
}
$('pose').onclick=async()=>{
  if(S.busy||!S.loaded)return;busy(true);S.poses=[];renderObservations();let detector;const oldTime=video.currentTime;
  $('poseStatus').textContent='Loading pose model (first use requires internet)…';
  try{
    detector=await createPose();
    const start=S.release===null?0:Math.max(0,S.release-4*factor());
    const end=S.release===null?Math.min(video.duration,8*factor()):Math.min(video.duration,S.release+2*factor());
    // Limit work while sampling at up to 15 captured frames/s.
    const dt=Math.max(factor()/15,(end-start)/240),total=Math.ceil((end-start)/dt);
    for(let i=0,t=start;t<end-.002&&!S.cancel;i++,t=start+i*dt){
      await seek(t);const result=detector.detectForVideo(video,i*dt*1000+1);
      if(result.landmarks?.[0])S.poses.push({t:video.currentTime,points:result.landmarks[0].map(p=>({x:p.x,y:p.y,visibility:p.visibility}))});
      $('poseStatus').textContent='Analyzing '+Math.min(total,i+1)+' / '+total+' sampled frames…';draw();await new Promise(r=>setTimeout(r,0));
    }
    $('poseStatus').textContent=S.cancel?'Analysis cancelled; partial samples retained.':S.poses.length?'Pose landmarks found in '+S.poses.length+' sampled frames. Metrics are camera-view estimates.':'No reliable pose found. Use a clearer closer view.';
    renderPoseMetrics();await seek(oldTime);
  }catch(e){$('poseStatus').textContent='Pose analysis unavailable: '+e.message+'. Manual timing still works.';renderPoseMetrics()}
  finally{detector?.close();busy(false);draw()}
};
function visible(p){return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.visibility??0)>=.65}
function point(pose,index){const p=pose?.points[index];return visible(p)?{x:p.x*video.videoWidth,y:p.y*video.videoHeight}:null}
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
function metric(label,value,detail){return {label,value,detail}}
function renderPoseMetrics(){
  const samples=S.poses, out=[];if(!samples.length){S.observations=[];renderObservations();return}
  const left=$('arm').value==='Left',shoulder=left?11:12,elbow=left?13:14,wrist=left?15:16,otherWrist=left?16:15;
  const release=S.release===null?null:nearest(samples,S.release,.14*factor());
  const phase=S.release===null?samples:samples.filter(p=>p.t<=S.release&&p.t>=S.release-2*factor());
  const headOffsets=[],hipX=[],headTilts=[];
  for(const sample of phase){
    const nose=point(sample,0),a=point(sample,11),b=point(sample,12),l=point(sample,23),r=point(sample,24),earL=point(sample,7),earR=point(sample,8);
    if(a&&b&&l&&r){const mid=(a.x+b.x)/2,hip=(l.x+r.x)/2,torso=Math.hypot(mid-hip,(a.y+b.y-l.y-r.y)/2);if(torso>8){hipX.push(hip);if(nose)headOffsets.push((nose.x-mid)/torso)}}
    if(earL&&earR&&Math.abs(earR.x-earL.x)>5)headTilts.push(Math.abs(Math.atan2(earR.y-earL.y,Math.abs(earR.x-earL.x))*180/Math.PI));
  }
  if(headOffsets.length>=4){const avg=mean(headOffsets),sd=Math.sqrt(mean(headOffsets.map(x=>(x-avg)**2)));out.push(metric('Head movement (2D)',f(sd*100)+'%', 'Variation in horizontal head position relative to torso length. Review head stability across the run-up; compare clips from the same angle.'))}
  if(hipX.length>=4){out.push(metric('Hip travel in image',f((Math.max(...hipX)-Math.min(...hipX))/video.videoWidth*100)+'%','Horizontal image motion, not physical running speed. Review rhythm using the video timeline.'))}
  if(headTilts.length>=4)out.push(metric('Head tilt in image',f(mean(headTilts))+'°','Mean absolute visible ear-line tilt. Camera angle and occlusion can affect this.'));
  if(release){
    const a=point(release,shoulder),b=point(release,elbow),c=point(release,wrist),d=point(release,otherWrist);
    if(a&&b&&c){out.push(metric('Bowling elbow at release',f(angle(a,b,c))+'°','Approximate projected elbow angle at the marked release. Not a throwing-legality assessment.'));out.push(metric('Release wrist position',f(c.y/video.videoHeight*100)+'%','Wrist vertical location in the image, measured from the top. Not release height in meters.'))}
    if(a&&d)out.push(metric('Non-bowling wrist',f(d.y/video.videoHeight*100)+'%','Projected wrist height at release. Scrub the overlay to review timing with a coach.'));
    const l=point(release,23),r=point(release,24),sl=point(release,11),sr=point(release,12);
    if(l&&r&&sl&&sr){const dX=(sl.x+sr.x-l.x-r.x)/2,dY=(sl.y+sr.y-l.y-r.y)/2;out.push(metric('Torso lean (2D)',f(Math.atan2(dX,-dY)*180/Math.PI)+'°','Signed image-plane lean, not three-dimensional rotation.'))}
    // Both knees are reported; the view alone cannot always identify the landing foot.
    for(const [side,indices] of [['Left',[23,25,27]],['Right',[24,26,28]]]){const q=indices.map(i=>point(release,i));if(q.every(Boolean))out.push(metric(side+' knee at release',f(angle(...q))+'°','Projected knee angle, not a measure of foot loading or injury risk. Inspect foot contact in slow motion.'))}
  }
  const contact=S.contact===null?null:nearest(samples,S.contact,.14*factor());
  if(contact){
    const lead=left?[24,26,28,30,32]:[23,25,27,29,31];
    const [hip,knee,ankle,heel,toe]=lead.map(i=>point(contact,i));
    if(hip&&knee&&ankle)out.push(metric('Front knee at contact',f(angle(hip,knee,ankle))+'°','Projected angle of the opposite-side leg at the marked contact. Confirm the actual lead leg in the video.'));
    if(heel&&toe)out.push(metric('Foot orientation at contact',f(Math.atan2(toe.y-heel.y,Math.abs(toe.x-heel.x))*180/Math.PI)+'°','Heel-to-toe image angle, sensitive to perspective. Compare with the video rather than inferring contact pressure.'));
  }else if(S.contact===null)out.push(metric('Front-foot contact','—','Mark the front-foot contact frame to examine the lead leg and foot orientation.'));
  if(S.release===null)out.push(metric('Release not marked','—','Mark the release event to measure elbow, wrist, torso and knee positions at that instant.'));
  if(!out.length)out.push(metric('Insufficient visible landmarks','—','No confident metrics from these samples. Try a closer clip with the full action visible.'));
  S.observations=out;renderObservations();
}
function renderObservations(){
  const container=$('observations');container.replaceChildren();
  if(!S.observations.length){const el=document.createElement('div');el.className='empty';el.textContent='Measured observations will appear here. Confirm delivery events to add context.';container.append(el);return}
  for(const m of S.observations){const el=document.createElement('div');el.className='observation';for(const [tag,text] of [['span',m.label],['strong',m.value],['p',m.detail]]){const child=document.createElement(tag);child.textContent=text;el.append(child)}container.append(el)}
}
function summary(){const m=measurement();if(!m)return null;return {date:new Date().toISOString(),style:$('style').value,arm:$('arm').value,distanceMeters:Number($('distance').value),captureFps:fps(),slowdown:factor(),endpoint:$('endpoint').value,releaseVideoSeconds:S.release,arrivalVideoSeconds:S.arrival,bounceVideoSeconds:S.bounce,frontFootContactVideoSeconds:S.contact,metrics:m,observations:S.observations}}
function renderHistory(){const el=$('history');el.replaceChildren();if(!history.length){el.textContent='No saved deliveries yet.';return}for(const s of history){const row=document.createElement('div');row.className='historyItem';for(const [tag,t]of[['b',f(s.metrics?.kmh)+' km/h'],['span',s.style+' · '+s.arm+' arm'],['span',new Date(s.date).toLocaleString()]]){const item=document.createElement(tag);item.textContent=t;row.append(item)}el.append(row)}}
function persist(){try{localStorage.setItem('bowliq-history-v1',JSON.stringify(history))}catch{status('Browser storage unavailable; use JSON export instead.',true)}renderHistory();sync()}
$('save').onclick=()=>{const report=summary();if(report){history.unshift(report);history=history.slice(0,100);persist();status('Delivery saved on this device.')}};
$('clearHistory').onclick=()=>{if(history.length&&confirm('Clear locally saved delivery summaries?')){history=[];persist()}};
$('export').onclick=()=>{const report={version:1,history,current:summary()};const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='bowliq-analysis.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
renderHistory();sync();
