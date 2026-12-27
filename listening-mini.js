/* Explicit detached pocket playback, with private generic labels. */
(function(root){
'use strict';
const audio=root.StewardReaderAudio,doc=root.document,$=id=>doc.getElementById(id),panel=$('listening-mini');
if(!audio||!panel)return;
function render(s=audio.snapshot()){
 const visible=s.detached&&!s.preview&&!!s.owner&&['playing','paused','buffering','ended','error'].includes(s.state)&&$('public-family-view')?.hidden;
 panel.hidden=!visible;
 if(!visible)return;
 $('mini-progress').textContent=s.state==='ended'?'Finished':s.state==='error'?'Playback interrupted':Math.round(s.percent||0)+'%';
 $('mini-play').textContent=s.state==='playing'||s.state==='buffering'?'Pause':'Resume';
 $('mini-play').disabled=['ended','error'].includes(s.state);
 $('mini-back').disabled=['ended','error'].includes(s.state);$('mini-forward').disabled=$('mini-back').disabled;
}
$('mini-back').onclick=()=>audio.skip(-10);$('mini-forward').onclick=()=>audio.skip(10);
$('mini-play').onclick=()=>['playing','buffering'].includes(audio.snapshot().state)?audio.pause():audio.resume();
$('mini-stop').onclick=()=>audio.stop();
audio.subscribe(render);render();
})(window);
