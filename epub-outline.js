/* Indexed, non-text EPUB reading units for one-time AI session planning.
   Descriptive chapter headings and approximate word counts only. */
(function(){
  "use strict";
  const MAX_UNITS=700;
  const labelOf=(spine,part,title)=>{
    const heading=String(title||"").trim().replace(/\s+/g," ").slice(0,90);
    return heading||"EPUB section "+spine+(part>1?", part "+part:"");
  };
  // EPUB spine paths, navigation labels and headings are metadata, not passages.
  // Skip only clearly labelled front/back matter. Unlabelled sections stay included.
  function sectionRole(path="",heading="",tocTitle=""){
    const name=String(path).split("/").pop().toLowerCase().replace(/\.x?html?$/,"")
      .replace(/^\d+[-_]/,"").replace(/_/g,"-");
    const title=String(tocTitle||heading).trim().toLowerCase().replace(/\s+/g," ");
    if(/^(?:cover|title(?:-page)?|copyright|dedication|contents|table-of-contents|toc|nav|about-the-author|about-author|also-by(?:-.+)?|other-books|colophon|index)(?:-\d+)?$/.test(name)||
      /^(?:cover|title page|copyright|dedication|contents|table of contents|about the author|also by(?: .+)?|other books|index)$/.test(title))
      return "omit";
    if(/^part-\d+$/.test(name)||/^part-[ivxlcdm]+$/.test(name)||
      /^part\s+(?:\d+|[ivxlcdm]+)\b/i.test(title))return "part";
    return "reading";
  }
  function automaticPlan(outline,{targetWords=1750,minWords=800,maxWords=2500}={}){
    if(!outline?.units?.length||!Array.isArray(outline.sections)||!outline.sections.length)
      throw Error("Reanalyze the EPUB on this device before building a local plan.");
    if(outline.sections.filter(s=>s.role==="reading"&&
      (String(s.heading||"").trim()||String(s.tocTitle||"").trim())).length===0)
      throw Error("This EPUB has no reliable chapter headings. Use the optional AI prompt.");
    const options={targetWords,minWords,maxWords};
    if(!Number.isFinite(targetWords)||!Number.isFinite(minWords)||!Number.isFinite(maxWords)||
      !(minWords>0&&minWords<=targetWords&&targetWords<=maxWords))
      throw Error("Invalid automatic-plan reading length.");
    const bySpine=new Map(outline.sections.map(s=>[s.spineIndex,s]));
    const sections=[],skipped=[];
    for(const u of outline.units){
      if(!Number.isInteger(u.index)||!Number.isInteger(u.spineIndex)||!(u.words>=0))
        throw Error("EPUB outline contains invalid unit metadata.");
      const last=sections[sections.length-1];
      if(last?.spineIndex===u.spineIndex){
        last.unitEnd=u.index;last.words+=u.words;
      }else{
        sections.push({spineIndex:u.spineIndex,unitStart:u.index,unitEnd:u.index,
          words:u.words,meta:bySpine.get(u.spineIndex)||{}});
      }
    }
    const atoms=[];let prefix=null;
    const labelFor=s=>String(s.meta.heading||s.meta.tocTitle||
      outline.units.find(u=>u.index===s.unitStart)?.label||"").trim().slice(0,90);
    for(const section of sections){
      const role=section.meta.role||"reading";
      if(role==="omit"){
        skipped.push(section);
        if(prefix){atoms.push(prefix);prefix=null;} // Never silently lose a meaningful part heading.
        continue;
      }
      if(role==="part"&&section.words<200){
        if(prefix&&prefix.unitEnd+1===section.unitStart){
          prefix.unitEnd=section.unitEnd;prefix.words+=section.words;
        }else{
          if(prefix)atoms.push(prefix);
          prefix={...section,title:labelFor(section),titles:[labelFor(section)]};
        }
        continue;
      }
      const atom={...section,title:labelFor(section),titles:[labelFor(section)]};
      if(prefix){
        if(prefix.unitEnd+1===atom.unitStart){
          atom.unitStart=prefix.unitStart;atom.words+=prefix.words;
        }else atoms.push(prefix);
        prefix=null;
      }
      atoms.push(atom);
    }
    if(prefix){
      const last=atoms[atoms.length-1];
      if(last&&last.unitEnd+1===prefix.unitStart){
        last.unitEnd=prefix.unitEnd;last.words+=prefix.words;
      }else atoms.push(prefix);
    }
    if(!atoms.length)throw Error("No substantive reading sections were found in this EPUB.");
    // Keep each chapter and its question blocks together when possible.
    // Only oversized individual chapters can be divided at verified EPUB unit boundaries.
    const portions=[];
    for(const atom of atoms){
      if(atom.words<=maxWords){portions.push(atom);continue;}
      const units=outline.units.filter(u=>u.index>=atom.unitStart&&u.index<=atom.unitEnd);
      let pieces=[],part=null;
      for(const unit of units){
        if(part&&part.words+unit.words>maxWords&&part.words>=minWords){
          pieces.push(part);part=null;
        }
        if(!part)part={...atom,unitStart:unit.index,unitEnd:unit.index,words:0,titles:[atom.title]};
        part.unitEnd=unit.index;part.words+=unit.words;
      }
      if(part)pieces.push(part);
      if(pieces.length>1){
        pieces=pieces.map((p,i)=>({...p,title:atom.title+" — portion "+(i+1),
          titles:[atom.title+" — portion "+(i+1)]}));
      }
      portions.push(...pieces);
    }
    const packed=[];let current=null;
    const finish=()=>{if(current){packed.push(current);current=null;}};
    for(const atom of portions){
      if(!current){current={...atom,titles:atom.titles.slice()};continue;}
      const combined=current.words+atom.words;
      if(atom.unitStart===current.unitEnd+1&&combined<=maxWords&&
        (current.words<minWords||
          Math.abs(targetWords-combined)<=Math.abs(targetWords-current.words))){
        current.unitEnd=atom.unitEnd;current.words=combined;
        current.titles.push(...atom.titles);
      }else{finish();current={...atom,titles:atom.titles.slice()};}
    }
    finish();
    if(!packed.length||packed.length>250)
      throw Error("This EPUB needs a custom reading plan. Use the AI prompt.");
    const skippedRanges=skipped.map(s=>s.unitStart===s.unitEnd?String(s.unitStart):
      s.unitStart+"–"+s.unitEnd).join(", ");
    const sessions=packed.map((part,i)=>{
      const titles=part.titles.filter(Boolean),first=titles[0]||"EPUB reading";
      const last=titles[titles.length-1];
      const label=(first===last?first:first+" / "+last).slice(0,200);
      const hasQuestions=outline.units.some(u=>u.index>=part.unitStart&&
        u.index<=part.unitEnd&&/discussion questions/i.test(u.label));
      const notes=["Approximately "+Math.round(part.words)+" words.",
        hasQuestions?"Includes the available discussion questions.":""];
      if(i===0&&skippedRanges)notes.push("Clearly identified non-reading units omitted: "+skippedRanges+".");
      return {id:"session-"+(i+1),order:i+1,label,
        unitStart:part.unitStart,unitEnd:part.unitEnd,notes:notes.filter(Boolean).join(" ")};
    });
    validateSegments(sessions,outline);
    // Explicit coverage check: no reading unit may disappear when grouping.
    const assigned=new Set(sessions.flatMap(s=>Array.from(
      {length:s.unitEnd-s.unitStart+1},(_,j)=>s.unitStart+j)));
    const excluded=new Set(skipped.flatMap(s=>Array.from(
      {length:s.unitEnd-s.unitStart+1},(_,j)=>s.unitStart+j)));
    if(outline.units.some(u=>!assigned.has(u.index)&&!excluded.has(u.index))||
      [...assigned].some(i=>excluded.has(i)))
      throw Error("The EPUB reading-plan coverage could not be verified.");
    return {schemaVersion:3,outlineId:outline.id,bookTitle:outline.title,
      planTitle:"Automatic EPUB reading plan",sessions};
  }
  function fingerprint(parts){
    let h=2166136261;
    for(const char of parts){h^=char.charCodeAt(0);h=Math.imul(h,16777619);}
    return "outline-v1-"+(h>>>0).toString(16).padStart(8,"0");
  }
  function build(chapters,{title="",author="",fileSize=0,tocTitles={}}={}){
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
    const sections=chapters.map(c=>{
      const tocTitle=String(tocTitles[c.path]||"").trim().slice(0,90);
      const heading=String(c.heading||"").trim().slice(0,90);
      return {spineIndex:c.spineIndex,heading,tocTitle,
        role:sectionRole(c.path,heading,tocTitle)};
    });
    return {version:1,id:fingerprint(structure),title:String(title).slice(0,180),
      author:String(author).slice(0,150),wordCount:totalWords,units,sections};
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
  window.StewardEpubOutline=Object.freeze({build,validateSegments,automaticPlan,MAX_UNITS});
})();
