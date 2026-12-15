/* Indexed, non-text EPUB reading units for one-time AI session planning.
   Descriptive chapter headings and approximate word counts only. */
(function(){
  "use strict";
  const MAX_UNITS=700;
  const labelOf=(spine,part,title)=>{
    const heading=String(title||"").trim().replace(/\s+/g," ").slice(0,90);
    return heading||"EPUB section "+spine+(part>1?", part "+part:"");
  };
  function fingerprint(parts){
    let h=2166136261;
    for(const char of parts){h^=char.charCodeAt(0);h=Math.imul(h,16777619);}
    return "outline-v1-"+(h>>>0).toString(16).padStart(8,"0");
  }
  function build(chapters,{title="",author="",fileSize=0}={}){
    if(!Array.isArray(chapters)||!chapters.length)throw Error("The EPUB has no readable chapters.");
    const totalWords=chapters.reduce((n,c)=>n+(c.blocks||[]).reduce((s,b)=>s+(b.words||0),0),0);
    if(totalWords<30)throw Error("This EPUB has too little readable text to plan automatically.");
    const target=Math.max(1000,Math.ceil(totalWords/480));
    const units=[];
    for(const chapter of chapters){
      const spine=chapter.spineIndex,blocks=chapter.blocks||[];
      if(!blocks.length)continue;
      let first=1,words=0,part=1,heading="";
      const push=end=>{
        if(end<first)return;
        const title=heading||chapter.heading||"";
        units.push({index:units.length+1,spineIndex:spine,
          fromBlock:first,toBlock:end,words,label:labelOf(spine,part,title)});
        if(units.length>MAX_UNITS)throw Error("The EPUB has too many separate reading units for automatic planning.");
        first=end+1;words=0;part++;heading="";
      };
      for(let i=0;i<blocks.length;i++){
        const b=blocks[i];
        if(b.heading&&words>=350)push(i);
        if(!heading&&b.heading)heading=b.heading;
        words+=Math.max(0,Number(b.words)||0);
        if(words>=target&&i<blocks.length-1)push(i+1);
      }
      push(blocks.length);
    }
    if(!units.length)throw Error("No readable EPUB passages found.");
    const structure=JSON.stringify({fileSize,title,author,
      chapters:chapters.map(c=>({spine:c.spineIndex,path:c.path,blocks:c.blocks.length})),
      units:units.map(u=>[u.spineIndex,u.fromBlock,u.toBlock,u.words,u.label])});
    return {version:1,id:fingerprint(structure),title:String(title).slice(0,180),
      author:String(author).slice(0,150),wordCount:totalWords,units};
  }
  function validateSegments(sessions,outline){
    if(!outline||!Array.isArray(outline.units)||!outline.units.length)
      throw Error("Upload and analyze this EPUB on this device before importing its AI plan.");
    let previous=0,covered=0;
    const normalized=sessions.map((session,i)=>{
      const start=Number(session.unitStart),end=Number(session.unitEnd);
      if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||
        end>outline.units.length)
        throw Error("Session "+(i+1)+" needs valid unitStart and unitEnd between 1 and "+
          outline.units.length+". Ask Claude to use the supplied outline numbers.");
      if(start<=previous)throw Error("Session "+(i+1)+" overlaps or goes backward. Ask Claude for ordered, nonoverlapping unit ranges.");
      previous=end;covered+=end-start+1;
      return {unitStart:start,unitEnd:end};
    });
    return {normalized,covered,omitted:outline.units.length-covered};
  }
  window.StewardEpubOutline=Object.freeze({build,validateSegments,MAX_UNITS});
})();
