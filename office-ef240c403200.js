(function () {
  'use strict';

  const roleNames = { teach: '本科授课', research: '论文研究', mentor: '博士指导', admin: '主任行政', service: '讲席服务' };
  const journals = { top: '冲刺顶刊', field: '领域期刊', quick: '快速发表', book: '学术专著 · 长周期', report: '研究报告 · 社会贡献' };
  const weights = { quality: 30, phd: 20, teaching: 15, influence: 15, heritage: 10, service: 10 };
  const measureNames = { quality: '代表作质量', influence: '学术影响', heritage: '学术传承', service: '社会贡献', phd: '博士发展', teaching: '本科教学' };
  const memory = { tab: {}, paperId: null, editor: null, offer: null, advisers: {}, mark: null };
  const html = v => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const num = (v, digits = 1) => Number.isFinite(Number(v)) && v != null ? String(Number(Number(v).toFixed(digits))) : '—';
  const percent = v => Math.max(0, Math.min(100, Number(v) || 0));
  const rows = (list, render) => (list || []).map(render).join('');
  const portrait = (state, person, kind, compact = false) => FaceCard.person(state, person, kind, {compact, retirement: kind === 'faculty' || kind === 'candidate'});
  const subtitle = text => '<p class="gp-help">' + html(text) + '</p>';
  const empty = text => '<p class="gp-empty">' + html(text) + '</p>';
  const pill = (s, cl = '') => '<span class="gp-pill ' + cl + '">' + html(s) + '</span>';
  const stamp = v => '第 ' + num(v.year) + ' 年 · ' + html(v.season) + '学期';
  const date = term => '第 ' + Math.ceil(term / 2) + ' 年' + (term % 2 ? '秋' : '春');
  const attr = obj => Object.entries(obj || {}).map(([k,val]) => ' data-' + k + '="' + html(val) + '"').join('');
  function btn(label, action, data = {}, cls = '', disabled = false) {
    return '<button type="button" class="gp-btn ' + cls + '"' + attr({op:action,...data}) + (disabled ? ' disabled' : '') + '>' + html(label) + '</button>';
  }
  function header(title, sub, v) {
    return '<header class="gp-header"><div><h1>' + html(title) + '</h1>' + subtitle(sub) + '</div><span class="gp-stamp">' + stamp(v) + '</span></header>';
  }
  const block = (title, desc, body, side = '') => '<section class="gp-block"><div class="gp-section-head"><div><h2>' + html(title) + '</h2>' + (desc ? subtitle(desc) : '') + '</div>' + side + '</div>' + body + '</section>';
  const stats = pairs => '<div class="gp-stat-grid">' + rows(pairs, ([k,v])=>'<div class="gp-stat"><small>' + html(k) + '</small><strong>' + html(v) + '</strong></div>') + '</div>';
  const facts = pairs => '<ul class="gp-fact">' + rows(pairs, ([k,v])=>'<li><span>' + html(k) + '</span><b>' + html(v) + '</b></li>') + '</ul>';
  const meter = val => '<div class="gp-meter" role="meter" aria-label="进度" aria-valuenow="' + percent(val) + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + percent(val) + '%"></i></div>';
  const options = (entries, selected) => rows(entries, ([val,label])=>'<option value="' + html(val) + '"' + (String(val) === String(selected) ? ' selected' : '') + '>' + html(label) + '</option>');
  function tabBar(page, list, active) {
    return '<div class="gp-tabs gp-tabs-'+html(page)+'" aria-label="页面分区">' + rows(list,([id,label,short])=>'<button type="button" class="gp-tab' + (id===active?' on':'') + '" aria-pressed="' + (id===active) + '"' + attr({op:'tab',page,tab:id}) + '>' + (short?'<span class="gp-wide-label">'+html(label)+'</span><span class="gp-small-label">'+html(short)+'</span>':html(label)) + '</button>') + '</div>';
  }
  function mobilePicker(label, key, entries, selected) {
    if (!entries.length) return '';
    return '<label class="gp-mobile-picker"><span>'+html(label)+'</span><select data-pick="'+key+'">'+options(entries,selected)+'</select></label>';
  }
  function preview(s, action, payload) {
    const draft = JSON.parse(JSON.stringify(s));
    const result = Game.act(draft, action, payload);
    return { result, next: Game.view(draft) };
  }
  function marker(s,v) {
    return [s.seed || '',v.term,v.ended ? 1 : 0].join('/');
  }
  // Read all affected rows before deciding whether a change needs confirmation.
  function due11(v){
    if(v.ended)return [];
    return globalThis.revisions11?globalThis.revisions11(v):v.papers.filter(p=>p.stage==='返修'&&p.deadline===v.term).map(p=>({p,expected:Math.min(100,p.progress+p.plannedGain),risk:!p.authorSlots||p.progress+p.plannedGain<95})).sort((a,b)=>b.risk-a.risk);
  }
  function scheduleRisk11(s,v,n){
    if(!n||v===n)return [];
    const risk=[];
    const late=p=>p.stage==='返修'&&p.deadline<=v.term&&(!p.authorSlots||p.progress+p.plannedGain<95);
    for(const p of n.papers){
      const old=v.papers.find(x=>x.id===p.id);
      if(!old)continue;
      if(!late(old)&&late(p))risk.push('《'+p.title+'》将逾期');
      else if(old.plannedGain>0&&!p.plannedGain&&['返修','工作论文'].includes(p.stage))risk.push('《'+p.title+'》本期将停工');
    }
    for(const f of n.faculty){
      if(f.slots.includes('mentor')||!v.faculty.find(x=>x.id===f.id)?.slots.includes('mentor'))continue;
      const count=v.students.filter(d=>d.mentorId===f.id).length;
      if(count)risk.push(f.name+'的 '+count+' 名博士将失去本期指导');
    }
    // Use the game's own fieldwork rules on independent copies, including handovers.
    if(s.soc?.assets?.sites?.some(x=>x.trust>0&&x.trust<=24)){
      const projected=staff=>{
        const copy=JSON.parse(JSON.stringify(s));
        copy.faculty.forEach(f=>{const a=staff.find(x=>x.id===f.id);if(a)f.slots=[...a.slots];});
        SocAssets.tick(copy,[]);
        return copy.soc.assets.sites;
      };
      const before=projected(v.faculty);
      projected(n.faculty).forEach((x,i)=>{if(before[i]?.trust&&!x.trust)risk.push(x.name+'的联系将中断');});
    }
    return risk;
  }
  function staffChanges11(s,v,f,due){
    const reasons=[],ds=v.students.filter(d=>d.mentorId===f.id);
    if(due.some(x=>x.risk&&x.p.leadId===f.id))reasons.push('返修有风险');
    if(s.honorBook?.arrivals?.some(a=>a.id===f.id&&a.term===s.term)||f.scholarArrival===s.term&&s.term>1)reasons.push('新到岗');
    const exit=Math.min(f.retire,f.departAfter??Infinity);
    if(exit<=Math.min(50,v.term+3))reasons.push(exit===v.term?'本期离任':'临近离任');
    if(ds.length&&!f.slots.includes('mentor'))reasons.push('指导缺口');
    if(ds.some(d=>d.stage==='求职'))reasons.push('学生求职');
    if(f.nextOfficeDuty)reasons.push('下期锁定');
    return reasons;
  }
  function lock11(f,k,i){
    if(k==='admin')return '主任行政 · 任内固定';
    const duty=f.serviceDuty?.index===i?f.serviceDuty:null;
    const end=duty?.end??f.reliefUntil;
    return (k==='service'?'讲席合同':'研究时间承诺')+' · '+(end>=50?'至任期结束':date(end+1)+'解锁');
  }
  function dueBanner11(due,card){
    if(!due.length)return '';
    const risks=due.filter(x=>x.risk),next=risks.find(x=>x.p.id!==card?.id)||(!card||card.id!==due[0].p.id?due[0]:null);
    return '<div class="sch-due11 '+(risks.length?'sch-warn11':'')+'"><div><strong>'+due.length+' 篇返修本期截止</strong><small>'+(risks.length?risks.length+' 篇将逾期':'当前均能交回，仍需终审')+'</small></div>'+(next?btn((next.risk?'处理':'查看')+' · '+next.p.leadName,'paper',{id:next.p.id},'tight'):'')+'</div>';
  }
  function locate11(sub,dest){
    const node=sub.querySelector(({person:'.gp-facrow.v6-selected',staff:'.gp-roster-pane',teaching:'.gp-teaching-pane',papers:'.v6-research-side .gp-block'})[dest]||'.gp-roster-pane');
    if(!node||!node.getClientRects().length)return;
    node.setAttribute('tabindex','-1');node.focus({preventScroll:true});node.classList.add('sch-selected11');
    node.scrollIntoView({block:dest==='person'?'center':'start',behavior:'instant'});
  }
  function editor11(s,v,f,edit){
    const current=f.slots[edit.index];
    const choices=Object.entries(roleNames).filter(([k])=>['teach','research','mentor'].includes(k)&&k!==current).map(([kind,label])=>{
      const out=preview(s,'slot',{id:f.id,index:edit.index,kind}), n=out.next;
      if(!out.result.ok)return '<button class="sch-option11" disabled>'+html(label+' · '+out.result.message)+'</button>';
      const diff=(a,b)=>a===b?num(a):num(a)+' → '+num(b);
      const tags=['候补 '+diff(v.waitlist,n.waitlist)+' 人','本科教学分 '+diff(v.teachingScore,n.teachingScore)];
      const work=n.papers.filter(p=>p.leadId===f.id&&['返修','工作论文'].includes(p.stage));
      for(const p of work){
        const old=v.papers.find(o=>o.id===p.id);
        tags.push((work.length>1?'《'+p.title+'》':p.stage==='返修'?'返修':'论文')+' +'+num(old.plannedGain)+(p.plannedGain!==old.plannedGain?' → +'+num(p.plannedGain):''));
      }
      if(kind==='mentor'||current==='mentor'){
        const slots=x=>x.faculty.find(q=>q.id===f.id).slots.filter(k=>k==='mentor').length;
        tags.push('指导 '+diff(slots(v),slots(n))+' 格 · '+v.students.filter(d=>d.mentorId===f.id).length+' 人');
      }
      const risk=scheduleRisk11(s,v,n);
      return '<button type="button" class="sch-option11'+(kind===edit.kind?' sch-pending11':'')+'"'+attr({op:'choose-slot',kind})+'><strong>'+html(label)+' <span aria-hidden="true">→</span></strong>'+tags.map(t=>'<small>'+html(t)+'</small>').join('')+(risk.length?'<small class="sch-risk11">'+html(risk.join('，'))+'</small>':'')+'</button>';
    }).join('');
    return '<div class="gp-chooser sch-editor11"><div class="sch-head11"><b>'+html(f.name)+' · 第 '+(edit.index+1)+' 格</b>'+btn('取消','close-slot',{},'tight')+'</div><p class="sch-hint11">点选即调整，课表沿用至改回。涉及风险会再确认。</p><div class="sch-options11">'+choices+'</div>'+(edit.kind?'<div class="sch-confirm11" role="alert"><span>'+html(edit.warn)+'。仍要调整吗？</span>'+btn('确认改为'+roleNames[edit.kind],'apply-slot',{},'primary tight')+'</div>':'')+'</div>';
  }
  function workload(v,f){
    const projects=v.papers.filter(p=>p.leadId===f.id&&p.stage!=='录用');
    const students=v.students.filter(d=>d.mentorId===f.id).length;
    const warnings=[],idle=[];
    if(f.retire>=v.term && f.retire-v.term<=3 && f.retire<=(f.departAfter??Infinity)){
      warnings.push(date(f.retire)+'学期末退休，目前负责 '+projects.length+' 篇在研稿件、'+students+' 名博士生。');
    }
    if(f.slots.includes('mentor')&&!students){
      idle.push('mentor');warnings.push('指导时间已排入，名下暂无在读博士。');
    }
    if(f.slots.includes('research')&&projects.length&&projects.every(p=>p.stage==='在审')){
      idle.push('research');warnings.push('稿件正在外审，增加研究格无法提前收到回信。');
    }
    for(const p of projects){
      if(!p.authorSlots && p.assisted===v.term)warnings.push('《'+p.title+'》已配助理，主笔暂无研究时间。');
      if(p.stage==='返修'&&p.deadline<=v.term && (!p.authorSlots || p.progress+p.plannedGain<95)){
        warnings.push('《'+p.title+'》本学期到期，按现排班预计进度 '+num(Math.min(100,p.progress+p.plannedGain))+' / 95。');
      }
    }
    return {students,projects,warnings,idle};
  }
  const own8=(s,id,name)=>s.chair8&&id==='f2'?name+'（你）':name;
  function schedule(s,v,h) {
    const due=due11(v),all=v.faculty||[];
    const why=new Map(all.map(f=>[f.id,staffChanges11(s,v,f,due)]));
    const changed=all.filter(f=>why.get(f.id).length).sort((a,b)=>Number(why.get(b.id).includes('返修有风险'))-Number(why.get(a.id).includes('返修有风险')));
    if(!changed.length||v.ended)memory.onlyChanged=false;
    const staff=memory.onlyChanged?changed:all;
    const assigned=staff.find(f=>f.id===memory.staffId)||staff[0];
    if(assigned&&assigned.id!==memory.staffId){memory.staffId=assigned.id;if(!v.papers.some(p=>p.id===memory.paperId&&p.stage==='录用'&&!all.some(f=>f.id===p.leadId)))memory.paperId=null;}
    const active=memory.tab.schedule||'staff';
    const canUndo=!!h?.canUndo11?.(v);
    const undo=canUndo?'<button class="btn btn-small sch-undo11" data-main="undo7">撤销上次排班</button>':'';
    let body=header('排班与科研','每人三格时间。课表沿用至改回，临聘只在本期生效。',v);
    if(!v.ended)body=body.replace('</header>','<div class="sch-acts11">'+undo+'<button class="btn btn-small" data-main="planner7">试排课表</button></div></header>');
    body+=stats([['核心课候补',num(v.waitlist)+' 人'],['机动经费',num(v.cash)],['研究时间',num(v.researchSlots)+' 格'],['指导时间',num(v.mentorSlots)+' 格']]);
    body+=tabBar('schedule',[['staff','教师排班'],['papers','研究项目'],['teaching','本科课务']],active);
    const picker=mobilePicker('选择教师','faculty',staff.map(f=>[f.id,own8(s,f.id,f.name)+' · '+(why.get(f.id).join(' / ')||f.field)+' · '+SocPeople.tag(s,f)]),assigned?.id);
    const dropped='<div class="gp-dragbar" aria-label="时间格拖放目标">'+rows(Object.entries(roleNames).filter(([k])=>['teach','research','mentor'].includes(k)),([k,lab])=>'<div class="gp-dropzone" data-drop="'+k+'">投放至'+lab+'</div>')+'</div>';
    const nextChanged=changed.find(f=>f.id!==assigned?.id&&why.get(f.id).includes('返修有风险'))||changed[(changed.indexOf(assigned)+1)%Math.max(1,changed.length)];
    const filter=v.ended?'':'<div class="sch-filters11"><button type="button" class="gp-btn tight" data-op="filter-staff" aria-pressed="'+!!memory.onlyChanged+'"'+(!changed.length?' disabled':'')+'>'+(memory.onlyChanged?'查看全系 · '+all.length:'只看有变化的教师 · '+changed.length)+'</button>'+(nextChanged&&nextChanged!==assigned?btn('下一位 · '+nextChanged.name,'next-staff',{id:nextChanged.id},'tight sch-next11'):'')+'</div>';
    const ledger='<div class="gp-ledger">'+rows(staff,f=>{
      const edit=memory.editor&&memory.editor.id===String(f.id)?memory.editor:null;
      const load=workload(v,f);
      const chips=rows(f.slots,(kind,index)=>{
        const fixed=kind==='admin'||(f.lockedSlots||[]).includes(index), selected=edit&&edit.index===index;
        const lock=fixed?lock11(f,kind,index):'';
        const title=f.name+'，第'+(index+1)+'格，'+roleNames[kind]+(lock?'，已锁定，'+lock:'');
        return '<button type="button" draggable="'+(!fixed&&!v.ended)+'" class="gp-slot '+html(kind)+(load.idle.includes(kind)?' idle':'')+(selected?' selected':'')+'"'+attr({op:'edit-slot',id:f.id,index})+' aria-label="'+html(title)+'" title="'+html(title)+'"'+((fixed||v.ended)?' disabled':'')+'>'+html(roleNames[kind]||kind)+(fixed?'<small class="sch-lock11">'+html(kind==='admin'?'任内锁定':'已锁定')+'</small>':'')+'</button>';
      });
      const editor=edit?editor11(s,v,f,edit):'';
      const current=load.projects.filter(p=>p.stage==='返修').length;
      const facts='教 '+num(f.skill[0])+' · 研 '+num(f.skill[1])+' · 导 '+num(f.skill[2]);
      const note=load.warnings.length?'<p class="gp-schedule-warn">'+html(load.warnings.join(' '))+'</p>':'';
      const pair=v.jointPairs.find(x=>x.facultyId===f.id);
      const match=assigned===f;
      const reason=why.get(f.id);
      const tags=reason.length&&!v.ended?'<div class="sch-tags11">'+reason.map(x=>'<span>'+html(x)+'</span>').join('')+'</div>':'';
      const locks=(f.lockedSlots||[]).filter(i=>f.slots[i]!=='admin').map(i=>'第 '+(i+1)+' 格 · '+lock11(f,f.slots[i],i));
      const duty=f.nextOfficeDuty;
      if(duty)locks.push('下期第 '+(duty.index+1)+' 格 · '+roleNames[f.slots[duty.index]]+' → '+roleNames[duty.kind]+'，锁定 '+(duty.end-duty.start+1)+' 学期');
      const lockNote=locks.length?'<p class="sch-locknote11">'+html(locks.join('。'))+'</p>':'';
      const detail=match?'<div class="v6-facnotes">'+(load.projects.map(p=>'<button type="button" class="gp-project-link"'+attr({op:'jump-paper',id:p.id})+'>《'+html(p.title)+'》</button> · '+html(p.stage)+' · 本期 +'+num(p.plannedGain)).join('<br>')||'本学期暂无在研稿件。')+(pair?'<br>与'+html(pair.student)+'共研，稿件进度 ×1.12，学生构想 +0.5。':'')+'</div>':'';
      return '<div class="gp-facrow'+(match?' v6-selected':'')+'"><div class="gp-staff-info"><button type="button" class="v6-facpick" data-op="staff-papers" data-id="'+html(f.id)+'" aria-pressed="'+match+'">'+portrait(s,f,'faculty',true)+'</button><small>'+html(f.role+' · '+SocPeople.tag(s,f)+' · '+f.field)+'</small><small>'+html(facts)+'</small><small>'+load.students+' 位博士 · '+current+' 篇返修</small></div><div class="gp-slots">'+chips+'</div>'+editor+tags+lockNote+note+detail+(match?successionMenu(v,f):'')+(match&&canUndo?'<div class="sch-inlineundo11">'+undo+'</div>':'')+'</div>';
    })+'</div>';
    const summary=block('教学与本科招生','按当前排班估算，春季结算时封存全年结果。',facts([['本学期课位',v.capacity+' / '+v.requiredSeats],['本期本科教学分',num(v.teachingScore)+' / 100'],['预计下届本科录取',v.cohortForecast.newSize+' 人'],['当前本科生学费',num(v.finance.tuition)+' 单位 / 学期']]));
    const roster=block('本学期时间表','点选预览，拖放直接调整。课表会沿用，重置同时还原投稿目标、撤回临聘。',filter+picker+(v.ended?'':dropped)+ledger,btn('重置本期排布','reset-plan',{},'tight',v.ended));
    let canHire=!v.ended,previewText='本期临聘讲师加开一班。';
    if(!v.ended){
      const sim=preview(s,'lecturer',{});
      if(sim.result.ok)previewText='核心课候补 '+num(v.waitlist)+' → '+num(sim.next.waitlist)+' 人，机动经费 '+num(v.cash)+' → '+num(sim.next.cash)+'。';
      else {previewText=sim.result.message||previewText;canHire=false;}
    }
    const lecturer=block('临时代课',v.lecturer?'已安排一位讲师，仅本期生效。':'临聘可增开一班，仅本期生效。','<div class="gp-action-row"><span>'+html(previewText)+'</span><div class="gp-actions">'+btn(v.discount?'已协调教务处':'协调代课费 · 1 次介入','coordinate',{},'tight',v.ended||v.discount||v.interventions<=0)+btn(v.lecturer?'撤销临聘':'聘用讲师','lecturer',{},'primary',!canHire)+'</div></div>');
    return body+'<div class="v6-workgrid" data-schedule-view="'+html(active)+'"><div class="gp-schedule-left"><div class="gp-roster-pane">'+roster+'</div><div class="gp-teaching-pane">'+lecturer+summary+'</div></div><aside class="v6-research-side">'+research(s,v,true,due)+'</aside></div>';
  }
  function compareDossiers(s,people,kind) {
    const files=people.filter(p=>p.dossier?.observations?.length);
    if(!files.length)return '';
    const labels=[...new Set(files.flatMap(p=>p.dossier.observations.map(o=>o.label)))];
    const head=rows(files,p=>'<th scope="col">'+portrait(s,p,kind,true)+'</th>');
    const body=rows(labels,label=>'<tr><th scope="row">'+html(label)+'</th>'+rows(files,p=>{
      const o=p.dossier.observations.find(item=>item.label===label);
      return '<td>'+(o?num(o.low,0)+'–'+num(o.high,0):'—')+'</td>';
    })+'</tr>');
    return block('候选人对照','每项能力以 100 分为满分。区间越宽，现有材料留下的疑问越多。','<div class="gp-table-wrap"><table class="gp-table gp-compare" aria-label="候选人能力估计区间"><thead><tr><th scope="col">能力估计</th>'+head+'</tr></thead><tbody>'+body+'</tbody></table></div>');
  }
  function dossierNotes(dossier, archivedLabel='') {
    if(!dossier?.observations?.length)return '';
    const notes=rows(dossier.observations,o=>'<div><dt>'+html(o.label)+(archivedLabel?' <span>'+num(o.low,0)+'–'+num(o.high,0)+'</span>':'')+'</dt><dd>'+html(o.evidence)+'</dd></div>');
    const file='<div class="gp-file">'+(dossier.source?'<div class="gp-file-source">'+html(dossier.source)+'</div>':'')+'<dl>'+notes+'</dl>'+(dossier.inspected&&dossier.followUp?'<p class="gp-note">'+html(dossier.followUp)+'</p>':'')+'</div>';
    return archivedLabel?'<details class="gp-report"><summary>'+html(archivedLabel)+'</summary>'+file+'</details>':file;
  }
  function promotions(s,v) {
    const p=v.promotions;
    if(!p)return block('青年教师晋升','',empty('当前没有评审材料。'));
    const cards=rows(p.cases,f=>{
      const tenure=f.terms>=f.requiredTerms;
      const routes=rows(f.routes,r=>'<div class="gp-route'+(r.met?' met':'')+'"><strong>'+html(r.label)+'</strong><span>'+html(r.detail)+'</span><small>'+html(r.met?'已达标':'积累中')+'</small></div>');
      const benefit=f.route&&Number.isFinite(f.skillAfter)?f.route+'能力 '+num(f.skillBefore)+' → '+num(f.skillAfter)+'。':'';
      return '<article class="gp-subcard"><div class="gp-row"><h3>'+portrait(s,v.faculty.find(teacher=>teacher.id===f.id)||f,'faculty')+'</h3>'+pill(f.eligible?'已具备资格':'积累中',f.eligible?'ink':'neutral')+'</div>'+subtitle(f.role+' → '+f.target)+'<div class="gp-route-list"><div class="gp-route'+(tenure?' met':'')+'"><strong>任职学期</strong><span>'+num(f.terms)+' / '+num(f.requiredTerms)+' 学期</span><small>'+html(tenure?'已达标':'积累中')+'</small></div>'+routes+'</div>'+subtitle(benefit+'晋升后期薪从 '+num(f.salary)+' 调至 '+num(f.nextSalary)+'，下学期生效。')+'<p class="gp-note">'+html(f.reason)+'</p><div class="gp-action-row">'+btn('提名晋升','nominate',{id:f.id},'primary tight',v.ended||!f.canNominate)+'</div></article>';
    });
    const legacy=p.cases.some(f=>f.legacy)?'<p class="gp-note">此任期从旧存档接续。档案已补入可查的录用论文，教学与指导业绩从更新后的首个结算学期起累计。</p>':'';
    const roster=block('副教授晋升评审','讲师和助理教授任职满三个学期后，教学、研究、培养三条路径中有一条达标即可参评。每个春季可提名一人。',cards?'<div class="gp-grid gp-promotion-grid">'+cards+'</div>'+legacy:empty('目前没有待晋升的青年教师。'),pill(p.isSpring?(p.used?'本春名额已用':'春季评审开放'):'下次评审在春季',p.isSpring&&!p.used?'gold':'neutral'));
    const history=rows([...(p.history||[])].sort((a,b)=>b.term-a.term),r=>'<li><div class="gp-row"><h3 class="gp-archived-person">'+FaceCard.avatar({...s,term:r.term},r,'faculty')+html(r.name)+'</h3>'+pill(date(r.term),'neutral')+'</div>'+subtitle(r.from+' → '+r.to+' · '+r.route+' · 期薪 '+num(r.salary)+' → '+num(r.nextSalary))+'</li>');
    return roster+block('晋升记录','',history?'<ul class="gp-list">'+history+'</ul>':empty('首位教师晋升后，这里将记录评审路径和薪资变化。'));
  }
  function successionMenu(v,f){
    const departure=Math.min(f.retire,f.departAfter??Infinity);
    if(v.ended||departure>v.term+3)return '';
    const projects=v.papers.filter(p=>p.leadId===f.id&&p.stage!=='录用');
    if(!projects.length)return '';
    const available=v.faculty.filter(x=>x.id!==f.id&&Math.min(x.retire,x.departAfter??Infinity)>departure);
    const choices=[['','自动安排'],...available.map(x=>[x.id,x.name+' · '+x.field])];
    return '<details class="gp-report"><summary>离任交接 · '+projects.length+' 篇在研稿件</summary>'+rows(projects,p=>
      '<label class="gp-label">《'+html(p.title)+'》接手人<select data-successor="'+html(p.id)+'">'+options(choices,p.successorId||'')+'</select></label>'
    )+'</details>';
  }
  function people(s,v) {
    const active=memory.tab.people || 'market', cands=v.candidates||[];
    let content=header('师资与招聘','比较应聘材料、组合报价，也可以为在系青年教师提名晋升。',v);
    const ready=(v.promotions?.cases||[]).filter(f=>f.canNominate).length;
    content+=tabBar('people',[['market','人才市场'],['promotions','青年教师晋升'+(ready?' · 可提名 '+ready:'')],['faculty','在系教师 · '+(v.faculty||[]).length]],active);
    if(active==='promotions')return content+promotions(s,v);
    if(active==='faculty'){
      const grid='<div class="gp-grid">'+rows(v.faculty, f=>'<article class="gp-subcard"><div class="gp-row"><h3>'+portrait(s,f,'faculty')+'</h3>'+pill(f.role||'教师')+'</div>'+subtitle((f.field||'社会学')+(f.salary?' · 期薪 '+num(f.salary):''))+subtitle(SocPeople.summary(s,f))+(f.skill?subtitle('教学 '+f.skill[0]+' · 科研 '+f.skill[1]+' · 指导 '+f.skill[2]):'')+(f.retire&&f.retire-v.term<=3?'<p class="gp-note warn">'+html(date(f.retire))+' 预计退休</p>':'')+'<div class="gp-tags">'+rows(f.slots, kind=>pill(roleNames[kind]||kind,kind==='research'?'ink':(kind==='mentor'?'gold':'')))+'</div>'+dossierNotes(f.dossier,'查看应聘时的材料')+successionMenu(v,f)+'</article>')+'</div>';
      return content+block('在系教师','排班页面可安排每位教师的三格时间。',grid,btn('查看排班','nav',{page:'schedule'},'tight'));
    }
    content+=block('跨校引才与应届教职','外校在职学者可洽谈安家费，应届博士每年春季接受教职报价。','<div class="gp-actions"><button class="btn btn-small" data-route="league" data-focus="transfers">查看在职学者</button><button class="btn btn-small" data-route="league" data-focus="rookies">查看应届博士</button></div>');
    const canRecruit=v.marketOpen&&!v.finance?.frozen&&!v.ended;
    const notices=[];
    if(!v.marketOpen)notices.push('本期招聘窗口关闭。');
    if(v.finance?.frozen)notices.push('系里正在财务整改，新增长期招聘已冻结。');
    if(notices.length)content+='<div class="gp-block gp-note warn">'+html(notices.join(''))+'</div>';
    if(!cands.length)return content+block('招聘候选人','',empty('下一次招聘窗口开放时，在这里查看候选人和条件。'));
    const list='<ul class="gp-list">'+rows(cands,c=>{
      const id=String(c.id), o=memory.offer && memory.offer.id===id ? memory.offer : null;
      const available=canRecruit&&['open','counter'].includes(c.status);
      const label=({open:'开放报价',counter:'已还价',hired:'已签约',lost:'已退出'})[c.status]||c.status;
      const meta=[c.field,SocPeople.tag(s,c),c.role,'期望薪资 '+num(c.salary),c.attempts?'已报价 '+c.attempts+' 次':'最多两轮报价'].filter(Boolean).join(' · ');
      const inspected=c.dossier?.inspected||c.interviewed||!!c.hint;
      const buttons='<div class="gp-actions">'+btn(inspected?'已访谈推荐人':'访谈推荐人 · 1 次介入','interview',{id},'tight',!available || v.interventions<=0 || inspected)+btn(o?'收起报价':(c.status==='counter'?'调整报价':'组合报价'),'open-offer',{id},'tight primary',!available)+(c.status==='counter'?btn('撤回报价','withdraw',{id},'tight',v.ended):'')+'</div>';
      return '<li><div class="gp-row"><div><h3>'+portrait(s,c,'candidate')+'</h3>'+subtitle(meta)+'</div>'+pill(label,c.status==='counter'?'gold':'')+'</div>'+subtitle([c.preference?'更看重'+c.preference:'',c.competitor?'竞聘方 '+c.competitor:'',c.alumId?'本系校友':''].filter(Boolean).join(' · '))+dossierNotes(c.dossier)+(c.counter?'<p class="gp-note warn">'+html(c.counter)+'</p>':'')+(c.hint?'<p class="gp-note">'+html(c.hint)+'</p>':'')+'<div class="gp-action-row">'+buttons+'</div>'+(o&&available?offerForm(s,c,o,v):'')+'</li>';
    })+'</ul>';
    return content+compareDossiers(s,cands,'candidate')+block('招聘候选人','访谈可了解对方在教学、科研和指导上的表现，以及影响签约的条件。',list,pill('剩余介入 '+num(v.interventions)+' 次'));
  }
  function offerForm(s,c,o,v) {
    const range=(min,max)=>Array.from({length:max-min+1},(_,i)=>[i+min,String(i+min)]);
    const field=(name,label,items)=>'<label>'+label+'<select data-offer-field="'+name+'">'+options(items,o[name])+'</select></label>';
    const cost=Number(o.startup)+10*Number(o.salary);
    const outlook=Game.offerOutlook(s,c,o);
    const startupBudget=v.cash+(c.status==='counter'?(c.offer?.startup||0):0);
    const noFunds=o.startup>startupBudget;
    const noSeat=v.faculty.length+v.pendingHires.length>=12;
    const serviceTerms=People.profile(s,c,'candidate').retireTerm-v.term;
    const beyondService=serviceTerms<1 || Number(o.relief)>serviceTerms;
    const unavailable=beyondService?(serviceTerms<1?'到岗前已达退休年龄。':'减课承诺超出预计在岗期限。'):noFunds?'启动经费超出可预留余额。':noSeat?'教职岗位已满。':'';
    const note=outlook.label+'。本报价吸引力 '+num(outlook.appeal)+'，估计签约门槛 '+num(outlook.low)+'–'+num(outlook.high)+'。'+(c.interviewed?'门槛范围已纳入访谈信息。':'访谈推荐人可缩小门槛范围。');
    return '<div class="gp-offer"><div class="gp-fields">'+field('salary','每学期薪资',range(1,6))+field('startup','启动经费',range(0,8))+field('relief','减课学期数',range(0,4))+'</div><div class="gp-note">'+html(note)+' 五年薪资及启动经费 '+num(cost)+' 单位，未来 '+num(o.relief)+' 个学期各预留一格研究时间。'+html(unavailable)+'</div><div class="gp-action-row">'+btn(c.attempts?'发出最终报价':'发出首轮报价','send-offer',{id:c.id},'primary',v.ended||beyondService||noFunds||noSeat)+'</div></div>';
  }
  function intakeBrief11(s,v){
    if(v.ended||!v.admissionOpen)return '';
    // Forecast learning on a private roster. No advance, market draw or career mutation.
    const plan={term:s.term,seed:s.seed,chair8:s.chair8,people:s.people,promises:[],
      cohortCourses:{...s.cohortCourses,[s.term]:v.careers.course}};
    let roster=JSON.parse(JSON.stringify(v.students));
    const finishing=[];
    for(let i=0;i<2;i++,plan.term++){
      const load=new Map();
      for(const d of roster)load.set(d.mentorId,(load.get(d.mentorId)||0)+1);
      for(const d of roster){
        const f=v.faculty.find(x=>x.id===d.mentorId)||v.faculty[0];
        if(!f)continue;
        const share=Math.min(1.8,f.slots.filter(k=>k==='mentor').length/(load.get(f.id)||1));
        const gain=Careers.learn(plan,d,f,share);
        if(!i&&v.jointPairs?.some(pair=>pair.studentId===d.id))
          d.traits.originality=Math.min(100,Math.round((d.traits.originality+.5)*10)/10);
        d.progress=Math.min(100,Math.round((d.progress+gain)*10)/10);
        if(d.progress>=100)finishing.push(d.name);
      }
      roster=roster.filter(d=>d.progress<100);
    }
    const paid=v.admissionSeats?.used||0;
    const free=v.admissionSeats?.remaining||0;
    return '<section class="intake11" aria-label="博士梯队">'+
      '<div><span>当前在读</span><strong>'+v.students.length+' 人</strong></div>'+
      '<div><span>今秋至明春预计毕业</span><strong>'+finishing.length+' 人</strong></div>'+
      '<div><span>本届新增资助</span><strong>'+paid+' 单位 / 期</strong></div>'+
      '<p>按现有导师、分工和课程估算，不含后续调整。'+
      (finishing.length?'预计毕业 · '+html(finishing.join('、'))+'。':'')+
      '若不再录取，明春末预计在读 '+roster.length+' 人。'+
      (free&&roster.length<7?' 在读不足 7 人会影响博士发展分，可留意本届申请。':'')+
      '</p></section>';
  }

  function mentorPreview(s,v,a,f) {
    if(!f)return '请先选择在系导师。';
    const load=(v.students||[]).filter(d=>d.mentorId===f.id).length;
    const slots=(f.slots||[]).filter(k=>k==='mentor').length;
    const match=(f.field===a.field?'同领域，':'跨领域，')+(SocPeople.main(s,f)===SocPeople.main(s,a)?'同方法。':'跨方法。')+'每契合一项，指导收益就更高。';
    const until=Math.min(f.retire??Infinity,f.departAfter??Infinity);
    const risk=until<=v.term+1?' '+date(until)+'末导师将离任，需另作指导安排。':'';
    return '录取后每期多支出 1 单位，博士资助合计 '+num(v.finance.stipends+1)+'。'+f.name+'在带 '+load+' → '+(load+1)+' 人，'+(slots?'共享 '+slots+' 格指导。':'本期没有指导格。')+risk+' '+match;
  }
  function admissions(s,v,apps) {
    const seats=v.admissionSeats, staff=v.faculty||[];
    const open=v.admissionOpen&&!v.ended&&!v.finance?.frozen;
    const seatsLeft=!seats||seats.remaining>0;
    const available=open&&seatsLeft&&v.cash>=1&&(v.students||[]).length<22;
    let timing='秋季录取，每名新生每学期获得 1 单位资助，直至毕业。';
    if(!v.admissionOpen)timing='本年度录取已结束，下一个秋季将收到新一批申请。';
    else if(v.finance?.frozen)timing='财务整改期间暂停新增资助承诺。';
    else if(!seatsLeft)timing='本年度资助席位已满，可到「在读」追踪新生发展。';
    else if(v.cash<1||(v.students||[]).length>=22)timing='本期资助余量或在读培养容量已满。';
    const seatLabel=seats?'资助席位 '+num(seats.used)+' / '+num(seats.limit)+' 已用':(v.admissionOpen?'招生季':'春季关闭');
    const current=apps.find(a=>a.id===memory.applicantId)||apps.find(a=>a.status==='open')||apps[0];
    const picker=mobilePicker('审阅申请','applicant',apps.map(a=>[a.id,a.name+' · '+a.field+' · '+SocPeople.tag(s,a)+(a.status==='admitted'?' · 已录取':'')]),current?.id);
    const cards=rows(apps,a=>{
      const offered=a.status==='admitted';
      const selected=staff.find(f=>f.id===(offered?a.mentorId:memory.advisers[a.id]))||SocPeople.advisor(s,staff,a);
      const adviserField=offered?(a.mentorId&&selected?subtitle('录取时导师 · '+selected.name):''):'<label class="gp-label">拟任导师<select data-mentor="'+html(a.id)+'" '+(available?'':'disabled')+'>'+options(staff.map(f=>[f.id,own8(s,f.id,f.name)+' · '+f.field+' · '+SocPeople.tag(s,f)]),selected?.id)+'</select></label><p class="gp-mentor-hint" aria-live="polite">'+html(mentorPreview(s,v,a,selected))+'</p>';
      const inspected=a.dossier?.inspected;
      const inspect=a.dossier?btn(inspected?'已完成面谈':'面谈申请人 · 1 次介入','assessApplicant',{id:a.id},'tight',!open||!seatsLeft||offered||inspected||v.interventions<=0):'';
      const offer=btn(offered?'已录取':'发出资助录取','admit',{id:a.id},'primary tight',!available||offered||!selected);
      return '<article class="gp-subcard gp-person-card'+(a===current?' gp-person-selected':'')+'"><div class="gp-row"><h3>'+portrait(s,a,'applicant')+'</h3>'+pill(offered?'已录取':(!open?'窗口关闭':(!seatsLeft?'名额已满':'待审')),offered?'ink':'neutral')+'</div>'+subtitle([a.field,SocPeople.tag(s,a),a.goal].filter(Boolean).join(' · '))+dossierNotes(a.dossier)+adviserField+'<div class="gp-actions gp-action-row">'+inspect+offer+'</div></article>';
    });
    const body=(cards?'<p class="gp-read-file">方法基础影响开题进度，研究构想影响独立推进和求职。吸收反馈强的学生更能利用导师的指导时间。</p>'+picker+'<div class="gp-grid gp-applicants">'+cards+'</div>':empty('下一批申请将在秋季送达。'));
    return intakeBrief11(s,v)+compareDossiers(s,apps,'applicant')+block('博士招生',timing,body,'<div class="gp-tags">'+pill(seatLabel,v.admissionOpen?'gold':'neutral')+pill('剩余介入 '+num(v.interventions)+' 次')+'</div>');
  }
  function developmentRecord(d, archived=false) {
    if(!d.traits||!d.initialTraits)return '';
    const notes=d.development||[];
    if(!notes.length && d.profileOrigin==='入学基线')return subtitle('首次结算后可对照入学材料查看成长。');
    const keys=[['methods','方法基础'],['originality','研究构想'],['feedback','吸收反馈']];
    const ability=facts(keys.map(([k,label])=>[label,num(d.initialTraits[k])+' → '+num(d.traits[k])]));
    const entries=rows([...notes].reverse(),n=>'<li>'+html(date(n.term)+' · '+n.text)+'</li>');
    const samples=d.workSample?.latest?'<p class="gp-note">'+html('首份研究稿 · '+d.workSample.initial)+'</p><p class="gp-note">'+html(date(d.workSample.latest.term)+' · '+d.workSample.latest.source+'后，'+d.workSample.latest.text)+'</p>':'';
    return '<details class="gp-report"><summary>'+html(archived?'毕业画像与成长记录':'在读能力与成长记录')+'</summary>'+
      subtitle((d.profileOrigin||'阶段评估')+' → '+(archived?'毕业':'当前')+'，每项上限 100。')+ability+samples+
      (entries?'<ul>'+entries+'</ul>':empty('下次结算时记录课程、指导与演练的变化。'))+'</details>';
  }
  function coursePage(s,v) {
    const c=v.careers, term=v.term%2?v.term:v.term-1;
    const learners=v.students.filter(d=>d.courseTerm===term);
    const controls=rows(Object.entries(c.tracks),([id,t])=>'<article class="gp-subcard"><h3>'+html(t.name)+'</h3>'+
      subtitle(t.text)+(c.course===id?pill('本届采用','ink'):c.canChoose?btn('本届采用'+t.name,'course',{track:id},'tight'):'')+'</article>');
    const timing=c.canChoose?'秋季结算前可换课，春季沿用秋季的选择。':
      (v.ended?'任期已结算。':'本届方案持续至第一学年结束。下一个秋季可为下一届选课。');
    const calendar='<p class="gp-note">'+html(learners.length?'本届在读 · '+learners.map(d=>d.name+'（'+SocPeople.tag(s,d)+'）').join('、'):'本届尚无在读新生，秋季录取后按此方案上课。')+'</p>';
    return block('一年级博士基础课',timing+' 下列为每学期收益。课程与学生方法契合时，构想额外 +0.8。','<div class="gp-grid">'+controls+'</div>'+calendar,pill(c.courseName,'gold'));
  }
  function marketPage(s,v) {
    const c=v.careers, spring=v.term%2===0;
    const list=rows(c.market,d=>{
      const person=(d.graduated?v.alumni:v.students).find(x=>x.id===d.id)||d;
      const draft=d.paper===null?'尚未定稿':num(d.paper)+' 分 · '+date(d.draftTerm)+'定稿';
      const action=spring?btn(d.coached?'本期已演练':'模拟报告 · 1 次介入','coach',{id:d.id},'tight',v.ended||d.coached||v.interventions<=0):'';
      return '<article class="gp-subcard"><div class="gp-row"><h3>'+portrait(s,person,d.graduated?'alumni':'student')+'</h3>'+pill(d.status,'ink')+'</div>'+subtitle(d.field+' · '+SocPeople.tag(s,person))+
        facts([['求职论文',draft],['演练准备度',num(d.prep)+' / 100']])+'<div class="gp-action-row">'+action+'</div></article>';
    });
    const guide=spring?'学期末匹配教职。演练可提高报告表现，重复演练的收益递减。秋季完成定稿者有机会受邀巡讲。':
      '秋季末学术志向学生进度达到 90% 即可定稿。春季可安排模拟报告，春季末公布面试及签约去向。';
    return block('春季求职季',guide,list?'<div class="gp-grid">'+list+'</div>':empty('本系本季暂无临近学术市场的学生。'),
      pill(date(c.nextMarketTerm)+'签约','gold'))+block('本学年日历','',facts([['秋季末','进度达 90% 的学术求职者定稿'],['春季学期','主任可介入一次模拟报告，论文分数保留'],['春季末','常规岗位匹配与新星巡讲揭晓']])+
      subtitle('达到毕业条件即结束在读资助。秋季毕业的学术求职者可参加下一春的市场，春季毕业者可直接参加常规匹配。政策与业界去向随毕业确认。'));
  }
  function students(s,v){
    const list=v.students||[], apps=v.applicants||[], alumni=v.alumni||[];
    const active=memory.tab.students || 'current';
    let content=header('博士培养','审阅博士申请，安排导师，跟踪培养进度与毕业去向。',v);
    content+=tabBar('students',[['current','在读 · '+list.length,'在读'],['applicants','招生申请','招生'],['courses','一年级课程','课程'],['market','春季求职季','求职'],['alumni','系友 · '+alumni.length,'系友']],active);
    if(active==='courses')return content+coursePage(s,v);
    if(active==='market')return content+marketPage(s,v);
    if(active==='alumni'){
      if(!alumni.length)return content+block('毕业去向','',empty('博士生毕业后，这里会记录去向和学术岗位。'));
      const cards=rows([...alumni].reverse(),a=>{
        const badge=a.awaitingMarket?'待春季签约':a.placement?.tour?'入选新星巡讲':a.academic?'学术岗位':'专业岗位';
        return '<article class="gp-subcard"><div class="gp-row"><h3>'+portrait(s,a,'alumni')+'</h3>'+pill(badge,a.placement?.tour?'gold':'ink')+'</div>'+
          subtitle([a.field,SocPeople.tag(s,a),a.goal,date(a.term)+' 毕业'].filter(Boolean).join(' · '))+'<b>'+html(a.destination||'去向待定')+'</b>'+
          (a.placement?subtitle(date(a.placement.term)+'签约 · '+a.placement.reason):'')+developmentRecord(a,true)+dossierNotes(a.dossier,'回看入学申请')+'</article>';
      });
      return content+block('毕业去向','学术系友后续可作为教师应聘，毕业时的学术积累会计入其科研能力。','<div class="gp-grid">'+cards+'</div>');
    }
    if(active==='applicants')return content+admissions(s,v,apps);
    const ordered=[...list].sort((a,b)=>b.progress-a.progress);
    const selected=ordered.find(d=>d.id===memory.studentId)||ordered[0];
    const picker=mobilePicker('选择博士生','student',ordered.map(d=>[d.id,d.name+' · '+d.stage+' · '+num(d.progress,0)+'%']),selected?.id);
    const grid=picker+'<div class="gp-grid">'+rows(ordered,d=>{
      const coached=d.coached===v.term;
      const meeting=(v.promises||[]).find(p=>p.kind==='meeting' && p.person===d.id && p.status==='待兑现');
      const hint=meeting?'此前约定于 '+date(meeting.due)+' 进行个人汇报，到期可亲自辅导。':'同领域或同方法可提高指导收益，导师时间由所带学生平分。';
      const advisers=options((v.faculty||[]).map(f=>[f.id,own8(s,f.id,f.name)+' · '+f.field+' · '+SocPeople.tag(s,f)]),d.mentorId);
      const reassign='<details class="gp-report"><summary>指导安排</summary>'+subtitle(hint)+'<label class="gp-label">改派导师<select data-new-mentor="'+html(d.id)+'"'+(v.ended?' disabled':'')+'>'+advisers+'</select></label></details>';
      const last=d.lastLearning;
      const growth=last?subtitle('最近一次结算 · 进度 +'+num(last.gain)+' 个百分点，分得导师时间 '+num(last.attention)+' 格。'):'';
      return '<article class="gp-subcard gp-person-card'+(d===selected?' gp-person-selected':'')+'"><div class="gp-row"><h3>'+portrait(s,d,'student')+'</h3>'+pill(d.stage,d.stage==='求职'?'gold':d.stage==='工作论文'?'ink':'')+'</div>'+subtitle(d.field+' · '+SocPeople.tag(s,d)+' · '+d.goal)+subtitle('导师 '+own8(s,d.mentorId,d.mentorName))+'<div class="gp-row"><span class="gp-help">培养进度</span><b>'+num(d.progress,0)+'%</b></div>'+meter(d.progress)+subtitle(d.due?'预计 '+date(d.due)+' 完成本轮培养':'')+growth+(d.placement?subtitle('已取得去向 · '+d.placement.destination):'')+developmentRecord(d)+'<div class="gp-action-row">'+btn(coached?'本期已安排':(meeting&&meeting.due===v.term?'兑现辅导约定':'亲自辅导'),'coach',{id:d.id},'tight',coached||v.interventions<=0||v.ended)+'</div>'+dossierNotes(d.dossier,'回看入学申请')+reassign+'</article>';
    })+'</div>';
    return content+block('在读博士生','按进度排列。主任亲自辅导消耗 1 次介入机会。',list.length?grid:empty('当前没有在读博士生。秋季可通过招生申请录取。'),pill('剩余介入 '+num(v.interventions)+' 次'));
  }
  function research(s,v,embedded=false,due=due11(v)){
    const projects=v.papers||[], selected=projects.find(p=>String(p.id)===memory.paperId);
    const priority=due[0]?.p||[...projects].filter(p=>p.stage==='返修').sort((a,b)=>a.deadline-b.deadline)[0];
    let content=header('研究项目','按进展追踪论文，调整投稿目标或为重点项目配备助理。',v);
    content+=stats([['工作论文',projects.filter(p=>p.stage==='工作论文').length+' 篇'],['在审与返修',projects.filter(p=>['在审','返修'].includes(p.stage)).length+' 篇'],['项目库已录用',projects.filter(p=>p.stage==='录用').length+' 篇'],['代表作质量',num(v.quality)]]);
    const teacherId=(v.faculty.find(f=>f.id===memory.staffId)||v.faculty[0])?.id;
    const card=embedded?(selected&&(selected.leadId===teacherId||!v.faculty.some(f=>f.id===selected.leadId))?selected:due.find(x=>x.p.leadId===teacherId)?.p||projects.find(p=>p.leadId===teacherId&&p.stage==='返修')||projects.find(p=>p.leadId===teacherId&&p.stage!=='录用')):selected||priority||projects[0];
    if(embedded) {
      const byStage=['返修','在审','工作论文','录用'].map(stage=>{
        const group=projects.filter(p=>p.stage===stage).map(p=>[p.id,p.title+' · '+own8(s,p.leadId,p.leadName)]);
        return group.length?'<optgroup label="'+html(stage)+'">'+options(group,card?.id)+'</optgroup>':'';
      }).join('');
      content=projects.length?'<label class="gp-mobile-picker gp-manuscript-picker"><span>选择稿件</span><select data-pick="paper">'+(!card?'<option value="" selected>选择一篇论文</option>':'')+byStage+'</select></label>':'';
    }
    if(embedded)content=dueBanner11(due,card)+content;
    if(card){
      const editable=card.stage==='工作论文'&&!v.ended;
      const info=card.journalInfo;
      const active=editable||card.stage==='返修';
      const assisted=card.assisted===v.term;
      const note=[];
      const tr=Soc.track(s,card,s.faculty.find(f=>f.id===card.leadId));
      note.push((tr.mix?'跨方法 · ':'')+Soc.fm[tr.m]+' · '+Soc.rm[tr.h]+(editable?'（投稿时锁定）。':'。'));
      if(card.target==='book')note.push('专著可作代表作，理论见长的作者写作更快。');
      if(card.target==='report')note.push('报告审理快，录用增加社会贡献与本土影响。');
      if(card.stage==='录用'){
        note.push('已录用，代表作质量 '+num(card.quality)+' 分。');
      }else{
        note.push('通常外审 '+info.review+' 学期，录用质量 '+info.low+'–'+info.high+' 分。');
        if(active){
          note.push('本期主笔投入 '+num(card.authorSlots,2)+' 格，按现排班预计推进 '+num(card.plannedGain)+' 点。');
          if(card.stage==='返修')note.push((card.deadline>50?'期刊截止日在任期后，任内还剩 '+(51-v.term)+' 学期':'返修截止 '+date(card.deadline))+'，进度达到 95 进入终审。');
        }else{
          const reply=card.rev13?.reply??Math.max(v.term,(card.submitted||0)+info.review);
          note.push(reply>50?'外审意见预计在任期结束后收到。':'预计'+date(reply)+'收到外审意见。');
        }
        if(card.rev13?.coordinated14)note.push(v.term<11?'已计入第 11 学期起的跨方法返修提速。':'跨方法与双向对话同时生效，返修按 80% 推进。');
        if(card.rev13?.handover)note.push('主笔届时已离任，交接后重算。');
        else if(card.earliestTerm!=null){
          note.push(card.earliestTerm>50?'按现排班，最快录用时间已超出任期。':'若审稿顺利，最快'+date(card.earliestTerm)+'录用。'+(card.earliestTerm>v.cycle*10?'跨届项目，':'')+'可计入第 '+Math.ceil(card.earliestTerm/10)+' 轮评估。');
        }
      }
      const projected=card.rev13&&!v.ended&&!s.prologue8&&window.revisionSummary13?
        '<p class="gp-revision13'+(card.rev13.late||card.rev13.handover||card.earliestTerm>50?' warn13':'')+'">'+html(window.revisionSummary13(s,card))+'</p>':'';
      const fields='<div class="gp-row"><div><h3>《'+html(card.title)+'》</h3>'+subtitle(own8(s,card.leadId,card.leadName)+' · '+card.stage+' · '+(journals[card.target]||'领域期刊')+' · '+info.name)+'</div>'+pill(num(card.progress,0)+'%','ink')+'</div>'+meter(card.progress)+'<p class="gp-note">'+html(note.join(' '))+'</p>';
      const choices=editable?'<label class="gp-label">成果类型与投稿目标<select data-journal="'+html(card.id)+'">'+options(Object.entries(journals),card.target)+'</select></label>':'';
      let assistant='';
      if(assisted)assistant=btn('撤回助理 · 退回 2 经费','cancelAssist',{id:card.id},'tight',v.ended);
      else if(active)assistant=btn(editable?'配写作助理 · 2 经费':'配返修助理 · 2 经费','assist',{id:card.id},'tight primary',v.ended||v.cash<2||!card.authorSlots);
      const atRisk=due.find(x=>x.p.id===card.id);
      const previewAssist=active&&!assisted&&card.authorSlots&&v.cash>=2&&!v.ended&&!atRisk?preview(s,'assist',{id:card.id}):null;
      let info11='';
      if(atRisk){
        info11='';
        if(atRisk.noSlots)info11+='先为主笔安排科研时间。';
        else if(atRisk.assisted&&atRisk.risk)info11+='已配助理，仍差 '+num(atRisk.missing)+' 点，请调整排班。';
        else if(atRisk.risk&&atRisk.canAssist&&Number.isFinite(atRisk.afterAssist))info11+='配助理后，经费 '+num(v.cash)+' → '+num(v.cash-2)+'。'+(atRisk.afterAssist<95?'仍差 '+num(95-atRisk.afterAssist)+' 点。':'交回后仍须终审。');
        else if(atRisk.risk)info11+='请调整排班。';
        else info11+='按时交回后，期刊将作终审。';
      }else if(previewAssist?.result.ok){
        const upd=previewAssist.next.papers.find(p=>p.id===card.id);
        info11=(editable?'仅加快本期写作，不延至返修。':'')+'配助理后本期进度 +'+num(card.plannedGain)+' → +'+num(upd.plannedGain)+'，经费 '+num(v.cash)+' → '+num(previewAssist.next.cash)+'。';
      }
      const assistNote=active&&!(atRisk?.risk&&(!atRisk.canAssist||atRisk.afterAssist<95))?'<p class="gp-help'+(atRisk?.risk?' sch-risk11':'')+'">'+html(info11||(!card.authorSlots?'主笔尚无科研时间，请先调整排班。':assisted?'本期已配助理，主笔有效研究投入为原来的 1.5 倍。':v.cash<2?'经费不足 2，暂时无法配助理。':'助理使主笔本期有效研究投入增至 1.5 倍。'))+'</p>':'';

      content+=block('当前项目','',fields+projected+'<div class="gp-action-row">'+choices+'<div class="gp-actions"><button type="button" class="gp-btn tight" data-route="schedule" data-focus="faculty:'+html(card.leadId)+'">'+(card.rev13?.late?'试排科研':'查看作者排班')+'</button>'+assistant+'</div></div>'+assistNote+(editable&&window.researchCard12?window.researchCard12(s,card):''));
    }
    if(embedded&&!card)content+=block('当前项目','',empty('选中教师目前没有在研稿件。'));
    const board='<div class="gp-board">'+rows(['工作论文','在审','返修','录用'],stage=>{
      const cards=projects.filter(p=>p.stage===stage);
      return '<section class="gp-lane"><h3>'+stage+'<span>'+cards.length+'</span></h3>'+rows(cards,p=>'<button type="button" class="gp-paper'+(card?.id===p.id?' on':'')+(due.some(x=>x.risk&&x.p.id===p.id)?' sch-risk-card':'')+'"'+attr({op:'paper',id:p.id})+'><b>'+html(p.title)+'</b><small>'+html(own8(s,p.leadId,p.leadName))+(due.some(x=>x.p.id===p.id)?' · 本期截止':'')+'</small></button>')+(!cards.length?empty('暂无项目'):'')+'</section>';
    })+'</div>';
    return content+'<div class="gp-project-board">'+block('论文看板','选择项目可查看作者、进展和投入选项。',board)+'</div>';
  }
  function finance(s,v){
    const f=v.finance||{}, promises=v.promises||[];
    const active=memory.tab.finance||'ledger';
    let content=header('财务与声望','查阅合同、未来收支与学系声望的变动。',v);
    content+=tabBar('finance',[['ledger','收支与承诺'],['reputation','声望账']],active);
    if(active==='reputation'){
      const entries=[...v.office.reputationLog].reverse();
      const ledger=entries.length?'<div class="gp-table-wrap"><table class="gp-table"><thead><tr><th>学期</th><th>来源</th><th>变化</th><th>变动后</th></tr></thead><tbody>'+rows(entries,e=>'<tr><td>'+html(date(e.term))+'</td><td>'+html(e.source)+'</td><td>'+(e.change>0?'+':'')+num(e.change,2)+'</td><td>'+num(e.balance,2)+'</td></tr>')+'</tbody></table></div>':empty('有新的声望变动后，会在这里记下来源和分值。');
      const current=v.office.poolInfo?.reputation;
      return content+stats([['当前学系声望',num(v.reputation)+' / 100'],['本届市场生成时',current==null?'沿用旧名单':num(current)+' / 100']])+block('人才市场','声望影响教师签约意愿，以及本科和博士的发展机会。','<p class="gp-note">每届三位博士申请人和三位教师候选人中，各有一个席位的招募范围受当时声望影响。材料到达后，候选人的能力固定。</p>')+block('声望流水','按变动发生的学期记录。',ledger);
    }
    content+=stats([['可用机动经费',num(v.cash)],['本期预计结余',num(f.net)],['已预留启动款',num(f.reserved)],['预算状态',f.frozen?'整改中':'正常']]);
    if(f.frozen)content+='<div class="gp-block gp-note warn">学校已暂停新增长期合同。恢复刚性支付能力，可在年度审查时解冻。</div>';
    const ledger=facts([['学校基础拨款','+'+num(f.base)],['本科留系学费','+'+num(f.tuition)],['评级专项拨款','+'+num(f.grant)],['人才荣誉专项','+'+num(f.scholarGrant)],['教师薪资','−'+num(f.wages)],['博士资助','−'+num(f.stipends)],['系务运行','−'+num(f.operating)],['临聘讲师','−'+num(f.lecturer)]]);
    const projection=f.projected||[], max=Math.max(1,...projection.map(x=>Math.abs(x)));
    const bars='<div class="gp-finbars">'+rows(projection,(x,i)=>'<div class="gp-finbar"><span>未来第 '+(i+1)+' 年</span><div><i style="width:'+Math.min(100,Math.abs(x)/max*100)+'%;'+(x<0?'background:#b67854':'')+'"></i></div><b>'+num(x)+'</b></div>')+'</div>';
    content+='<div class="gp-pair">'+block('本期经营收支','学校按需拨款，上限 26。账面余额超过 35，每多 1 单位，基础拨款减少 0.23，最低拨 5。',ledger)+block('五年现金预测','计入已签岗位到岗、调薪、离任和已获人才专项的有效期。按预计余额调整基础拨款，按当前人数估算学费与资助，后续新合同另计。',bars)+'</div>';
    const book='<div class="gp-table-wrap"><table class="gp-table"><thead><tr><th>对象</th><th>约定</th><th>到期</th><th>状态</th></tr></thead><tbody>'+rows([...promises].reverse(),p=>'<tr><td><b>'+html(p.name)+'</b></td><td>'+html(p.text)+'</td><td>'+html(date(p.due))+'</td><td>'+pill(p.status,p.status==='失约'?'rose':'')+'</td></tr>')+'</tbody></table></div>';
    return content+block('承诺账','书面合同及个人指导约定会保留到后续学期。',promises.length?book:empty('目前没有额外约定。签约减课、提供博士资助或安排亲自辅导后会在这里留档。'));
  }
  function ranking(s,v){
    const items=v.rankings||[], cutoff=items[v.cutoff-1], weak=Object.keys(weights).sort((a,b)=>v[a]-v[b]).slice(0,2), margin=cutoff?v.score-cutoff.score:0;
    let content=header('学科评估','20 个社会学系每五年评估一次。点击校名可比较强弱和签订挑战目标。',v);
    content+=stats([['本系预计名次','第 '+num(v.rank)+' 名'],['当前分档',v.grade],['续任线分差',(margin>0?'+':'')+num(margin)],['本轮进度',v.cycleTerm+' / 10 学期']]);
    const forecast=v.forecast||[v.rank,v.rank];
    content+=block('本轮评估预测','按代表作 30%、博士发展 20%、本科教学 15%、学术影响 15%、学术传承 10%、社会贡献 10% 计分。','<div class="gp-grid">'+rows(Object.keys(weights),k=>'<div class="gp-subcard eval11"><button class="scoreCard11" type="button" data-score11="'+k+'" aria-expanded="false"><span>'+measureNames[k]+' · '+weights[k]+'%</span><b>'+num(v[k])+' '+'⌄'+'</b></button>'+meter(v[k])+'</div>')+'</div><p class="gp-note">名次区间第 '+num(forecast[0])+'–'+num(forecast[1])+' 名。当前较弱的两项为'+html(weak.map(k=>measureNames[k]).join('、'))+'。</p>');
    if(!v.ended){
      const accepted=v.papers.filter(p=>p.stage==='录用'&&p.accepted>=v.term-v.cycleTerm+1).length;
      const pending=v.papers.filter(p=>p.stage!=='录用'&&!p.rev13?.handover&&Number.isFinite(p.earliestTerm)&&p.earliestTerm<=v.term+10-v.cycleTerm).length;
      const jobSeekers=v.students.filter(d=>d.stage==='求职').length;
      const freshmen=v.students.filter(d=>d.applicationId&&d.joined>=v.term-v.cycleTerm+1).length;
      content+=block('封存前的系务','可以用剩余学期安排投稿，或为即将毕业的一届补充生源。',facts([
        ['距本轮封存（含本期）',num(11-v.cycleTerm)+' 学期'],
        ['本轮成果',num(s.ledger.works.length)+' 项 · 取前 3 项'],
        ['沿用现有排班最快能赶上的在研稿',num(pending)+' 篇'],
        ['在读梯队',num(v.students.length)+' 人 · 求职阶段 '+num(jobSeekers)+' 人 · 本轮录取仍在读 '+num(freshmen)+' 人']
      ]));
    }
    const table='<span class="scroll11">左右滑动查看完整评分</span><div class="gp-table-wrap league11"><table class="gp-table"><thead><tr><th>排名</th><th>学系</th><th>本期计划与上期动向</th><th>分档</th><th class="gp-num">总分</th><th class="gp-num">代表作</th><th class="gp-num">培养</th><th class="gp-num">教学</th><th class="gp-num">影响</th><th class="gp-num">传承</th><th class="gp-num">贡献</th></tr></thead><tbody>'+rows(items,r=>'<tr class="'+(r.self?'self ':'')+(r.rank===v.cutoff+1?'cut':'')+'"><td>'+num(r.rank)+'</td><td>'+(r.self?html(r.name)+'（本系）':'<button class="link7" data-main="race7" data-id="'+html(r.id)+'">'+html(r.name)+'</button>')+'</td><td class="play7">'+html(r.niche)+' · '+(r.self?'自主安排':html(r.strategy)+'<small>'+html(r.move)+(r.delta!=null?' · '+(r.delta>0?'+':'')+num(r.delta):'')+'</small>')+'</td><td>'+pill(r.grade,r.grade==='D'?'rose':'')+'</td>'+['score','quality','phd','teaching','influence','heritage','service'].map(k=>'<td class="gp-num">'+num(r[k])+'</td>').join('')+'</tr>')+'</tbody></table></div>';
    content+='<p><button class="btn btn-small" data-route="league" data-focus="ranking">查看学者个人排名</button></p>';
    return content+block('全体排名','本届续任线为第 '+v.cutoff+' 名。续任线上完全同分者共同续任。',table);
  }
  function history(s,v){
    const reports=[...(v.reports||[])].reverse(), exams=[...(v.assessments||[])].reverse();
    let content=header('主任履历','重看学期结算和每五年的正式评估。',v);
    content+=stats([['任内已结算',reports.length+' 学期'],['完成评估',exams.length+' / 5'],['已毕业博士',(v.alumni||[]).length+' 人'],['当前声望',num(v.reputation)]]);
    const archive=rows(exams,(a,i)=>{
      const works=(a.bestWorks||[]).map(w=>'《'+w.title+'》 '+num(w.quality)+' 分');
      const replace=(a.rivalsReplaced||[]).join('、');
      return '<details class="gp-report"'+(i===0?' open':'')+'><summary>'+html(date(a.term))+' · 第 '+num(a.rank)+' 名　'+html(a.grade)+'　'+num(a.score)+' 分</summary><div class="gp-assessment">'+SocLegacy.html(a.socioReview)+SocLegacy.directionHtml13(s,a)+facts([['学系特色',a.niche+' · 本土第 '+a.localRank+' · 国际第 '+a.worldRank],['本轮毕业博士',num(a.graduates)+' 人'],['代表作',works.join('；')||'本轮暂无'],['更换主任的对手',replace||'无'],...(a.challenge?[['校际挑战',a.challenge.outcome]]:[])])+'</div></details>';
    });
    content+=block('五年评估记录','',exams.length?archive:empty('首次正式评估在第 5 年春季封存。'));
    if(v.office.history.length)content+=block('案头决定','回看当时作出的选择和已生效的条件。','<ul class="gp-list">'+rows([...v.office.history].reverse(),x=>'<li><b>'+html(date(x.term))+' · '+html(x.title)+'</b>'+subtitle(x.summary)+'</li>')+'</ul>');
    const tours=(v.alumni||[]).filter(a=>a.placement?.tour);
    if(tours.length)content+=block('历届巡讲入选者','','<ul class="gp-list">'+rows(tours,a=>'<li><b>'+portrait(s,a,'alumni',true)+'</b>'+subtitle([a.field,a.destination].filter(Boolean).join(' · '))+'</li>')+'</ul>');
    const reportCards=rows(reports,(r,i)=>'<details class="gp-report"'+(!i?' open':'')+'><summary>'+html(date(r.term))+' · '+html(r.title||'学期结算')+'</summary>'+(r.echo12?'<div class="memory12"><b>'+html(r.echo12.title)+'</b><p>'+html(r.echo12.text)+'</p></div>':'')+'<ul>'+rows(r.events,e=>'<li>'+html(e)+'</li>')+'</ul></details>');
    return content+block('学期档案','',reports.length?reportCards:empty('核对并结算后可查看具体结果。'));
  }
  const pages={schedule,people,students,research,finance,ranking,history};
  function focus(page,section,id){
    if(page==='students'&&id&&section==='current')memory.studentId=id;
    if(page==='students'&&id&&section==='applicants')memory.applicantId=id;
    if(page==='students'&&id&&['current','applicants','market'].includes(section)){
      if(section==='current')memory.studentId=id;
      if(section==='applicants')memory.applicantId=id;
      memory.locate11={section,id};
    }else memory.locate11=null;
    if(page==='schedule'||page==='research'){memory.onlyChanged=false;memory.jump11=section==='paper'||page==='research'?'papers':section==='teaching'?'teaching':id?'person':'staff';}
    if(['people','students','finance'].includes(page))memory.tab[page]=section;
    if(page==='schedule'&&['faculty','staff','teaching'].includes(section)){
      memory.tab.schedule=section==='teaching'?'teaching':'staff';
      memory.editor=null;
      if(id){memory.staffId=id;memory.paperId=null;}
    }
    if(page==='research'||section==='paper'){
      memory.tab.schedule='papers';memory.editor=null;
      memory.paperId=id==null?null:String(id);memory.staffId=null;
    }
  }
  function mount(root,page,s,v,h){
    if(!root||!pages[page])return;
    if(page==='schedule'&&memory.jump11==='papers'&&!memory.paperId)memory.paperId=due11(v)[0]?.p.id||v.papers.find(p=>p.stage!=='录用')?.id||v.papers[0]?.id;
    if(page==='schedule'&&memory.paperId&&!memory.staffId)memory.staffId=v.papers.find(p=>p.id===memory.paperId)?.leadId;
    const m=marker(s,v);
    if(memory.mark!==m){
      memory.editor=null;memory.offer=null;memory.advisers={};memory.onlyChanged=false;memory.mark=m;
    }
    root.innerHTML='<div class="gp">'+pages[page](s,v,page==='schedule'?h:undefined)+'</div>';
    const sub=root.firstElementChild;
    h.decorateInterventions11(sub,v);
    if(page==='students'&&memory.locate11){
      const {section,id}=memory.locate11;
      memory.locate11=null;
      const matches=[...sub.querySelectorAll('[data-new-mentor],[data-mentor],[data-op="coach"]')];
      const control=matches.find(el=>(el.dataset.newMentor||el.dataset.mentor||el.dataset.id)===id);
      const item=control?.closest('article')||sub.querySelector('.gp-person-selected');
      if(item){
        item.classList.add('brief-target11');item.setAttribute('tabindex','-1');
        requestAnimationFrame(()=>{if(item.isConnected){item.focus({preventScroll:true});item.scrollIntoView({block:'center',behavior:'instant'});}});
      }
    }
    if(page==='schedule'&&memory.jump11){const dest=memory.jump11;memory.jump11=null;requestAnimationFrame(()=>{if(root.firstElementChild===sub)locate11(sub,dest);});}
    function redraw(){mount(root,page,h.state?h.state():s,h.view?h.view():Game.view(s),h);}
    function fire(type,payload={}){
      const before=root.firstElementChild;
      const response=h.act(type,payload);
      if(root.isConnected && before===root.firstElementChild)redraw();
      return response;
    }
    function openSlot(id,index,kind=null,confirmed=false){
      const f=(v.faculty||[]).find(f=>String(f.id)===String(id));
      if(!f||v.ended||!Number.isInteger(index)||index<0||index>2||(f.lockedSlots||[]).includes(index))return;
      document.getElementById('toast')?.classList.remove('show');
      memory.staffId=f.id;
      const ed={id:String(f.id),index,kind:null};
      if(kind&&f.slots[index]===kind){memory.editor=null;redraw();focusSlot(ed);return;}
      if(kind){
        const item={id:f.id,index,kind};
        const sim=preview(s,'slot',item);
        if(!sim.result.ok)return h.toast(sim.result.message);
        const risk=scheduleRisk11(s,v,sim.next);
        if(!risk.length||confirmed&&memory.editor?.warn===risk.join('，')){
          memory.editor=null;
          const update=fire('slot',item);
          if(update?.ok){
            h.toast(f.name+' · 第 '+(index+1)+' 格已改为'+roleNames[kind]+'。候补 '+num(v.waitlist)+' → '+num(sim.next.waitlist)+' 人。');
            focusSlot(ed);
          }
          return;
        }
        ed.kind=kind;ed.warn=risk.join('，');
      }
      memory.editor=ed;
      redraw();
      const picker=root.querySelector('.gp-chooser');
      picker?.querySelector(kind?'[data-op="apply-slot"]':'[data-op="choose-slot"]')?.focus({preventScroll:true});
      picker?.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    function focusSlot(ed){
      const trigger=[...root.querySelectorAll('[data-op="edit-slot"]')].find(b=>b.dataset.id===ed.id&&Number(b.dataset.index)===ed.index);
      trigger?.focus({preventScroll:true});
    }
    function selectPaper(id){
      const paper=v.papers.find(p=>p.id===id);
      if(!paper)return;
      memory.paperId=id; memory.staffId=paper.leadId; memory.tab.schedule='papers';memory.editor=null;memory.onlyChanged=false;memory.jump11='papers';
      redraw();
    }
    sub.addEventListener('click',ev=>{
      const el=ev.target.closest('button[data-op]');if(!el||el.disabled)return;
      const d=el.dataset,id=d.id;
      switch(d.op){
        case 'tab':memory.tab[d.page]=d.tab;memory.editor=null;if(d.page==='schedule'&&matchMedia('(min-width:721px)').matches)memory.jump11=d.tab;redraw();
          root.querySelector('[data-op="tab"][data-page="'+d.page+'"][data-tab="'+d.tab+'"]')?.focus({preventScroll:true});return;
        case 'nav':h.navigate(d.page);return;
        case 'edit-slot':openSlot(id,Number(d.index));return;
        case 'filter-staff':memory.onlyChanged=!memory.onlyChanged;memory.editor=null;redraw();root.querySelector('[data-op="filter-staff"]')?.focus({preventScroll:true});return;
        case 'next-staff':memory.staffId=id;memory.paperId=null;memory.editor=null;memory.jump11='person';redraw();return;
        case 'choose-slot':if(memory.editor)openSlot(memory.editor.id,memory.editor.index,d.kind);return;
        case 'close-slot':{
          const ed=memory.editor;memory.editor=null;redraw();
          if(ed)focusSlot(ed);
          return;
        }
        case 'apply-slot':if(memory.editor?.kind)openSlot(memory.editor.id,memory.editor.index,memory.editor.kind,true);return;
        case 'reset-plan':
          if(!el.hasAttribute('data-confirm')){
            el.setAttribute('data-confirm','');el.textContent='确认重置课表、投稿目标与临聘';return;
          }
          memory.editor=null;fire('resetPlan');return;
        case 'lecturer':case 'coordinate':fire(d.op);return;
        case 'withdraw':case 'interview':case 'assessApplicant':case 'nominate':case 'assist':case 'cancelAssist':case 'coach':fire(d.op,{id});return;
        case 'staff-papers':memory.staffId=id;memory.paperId=null;memory.editor=null;redraw();root.querySelector('.v6-research-side .gp-block')?.classList.add('sch-selected11');root.querySelector('.v6-selected .v6-facpick')?.focus({preventScroll:true});return;
        case 'paper':selectPaper(id);return;
        case 'jump-paper':selectPaper(id);
          return;
        case 'open-offer':{
          if(memory.offer?.id===id)memory.offer=null;
          else {
            const c=v.candidates.find(x=>String(x.id)===id);
            if(!c)return;
            memory.offer={id,salary:c.offer?.salary||c.salary,startup:c.offer?.startup??1,relief:c.offer?.relief??0};
          }
          redraw();return;
        }
        case 'send-offer':{
          const o=memory.offer;if(!o||o.id!==id)return;
          memory.offer=null;fire('offer',{id,salary:o.salary,startup:o.startup,relief:o.relief});return;
        }
        case 'course':fire('course',{track:d.track});return;
        case 'admit':{
          const selector=[...sub.querySelectorAll('select[data-mentor]')].find(select=>select.dataset.mentor===id);
          memory.applicantId=id;
          fire('admit',{id,mentorId:selector?.value});return;
        }
      }
    });
    sub.addEventListener('change',ev=>{
      const sel=ev.target;
      if(sel.dataset.pick){
        const key=sel.dataset.pick;
        if(key==='paper')selectPaper(sel.value);
        else{
          if(key==='faculty'){memory.staffId=sel.value;memory.paperId=null;memory.editor=null;}
          if(key==='student')memory.studentId=sel.value;
          if(key==='applicant')memory.applicantId=sel.value;
          redraw();
        }
        root.querySelector('[data-pick="'+key+'"]')?.focus({preventScroll:true});
      }else if(sel.dataset.offerField&&memory.offer){
        memory.offer[sel.dataset.offerField]=Number(sel.value);
        const field=sel.dataset.offerField;redraw();
        root.querySelector('[data-offer-field="'+field+'"]')?.focus();
      }else if(sel.dataset.mentor){
        const a=(v.applicants||[]).find(item=>item.id===sel.dataset.mentor);
        const f=(v.faculty||[]).find(item=>item.id===sel.value);
        if(a&&f){
          memory.advisers[a.id]=f.id;
          const hint=sel.closest('article')?.querySelector('.gp-mentor-hint');
          if(hint)hint.textContent=mentorPreview(s,v,a,f);
        }
      }else if(sel.dataset.successor){fire('successor',{id:sel.dataset.successor,successorId:sel.value});}
      else if(sel.dataset.journal){fire('journal',{id:sel.dataset.journal,target:sel.value});}
      else if(sel.dataset.newMentor){fire('reassign',{id:sel.dataset.newMentor,mentorId:sel.value});}
    });
    sub.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&memory.editor&&ev.target.closest('.gp-facrow')){const ed=memory.editor;memory.editor=null;redraw();focusSlot(ed);}});
    let localDrag11=null;
    sub.addEventListener('dragend',()=>{localDrag11=null;sub.querySelectorAll('.gp-dropzone.over').forEach(n=>n.classList.remove('over'));});
    sub.addEventListener('dragstart',ev=>{
      const slot=ev.target.closest('[data-op="edit-slot"]');
      if(!slot||slot.disabled||!ev.dataTransfer)return;
      localDrag11={id:slot.dataset.id,index:Number(slot.dataset.index)};ev.dataTransfer.effectAllowed='move';
      ev.dataTransfer.setData('text/plain',JSON.stringify({id:slot.dataset.id,index:Number(slot.dataset.index)}));
    });
    sub.addEventListener('dragover',ev=>{const z=ev.target.closest('[data-drop]');if(!z)return;ev.preventDefault();z.classList.add('over');});
    sub.addEventListener('dragleave',ev=>{ev.target.closest('[data-drop]')?.classList.remove('over');});
    sub.addEventListener('drop',ev=>{
      const z=ev.target.closest('[data-drop]');if(!z)return;ev.preventDefault();z.classList.remove('over');
      try {
        const p=localDrag11;localDrag11=null;if(!p)return;
        openSlot(p.id,Number(p.index),z.dataset.drop);
        root.querySelector('.gp-chooser')?.scrollIntoView({block:'nearest'});
      }catch{ /* Ignore text or files dragged from outside the workbench. */ }
    });
  }
  globalThis.Panels={mount,focus,scheduleRisk11};
})();

;/* chair module */
(function (root) {
  'use strict';

  const tabs = [
    ['market', '招聘市场', 'briefcase'], ['team', '本系团队', 'users'],
    ['ranking', '学者排名', 'chart'], ['honors', '年度荣誉', 'trophy']
  ];
  const channels=[['market','岗位推荐'],['applicants','主动应聘'],['rookies','应届博士'],['transfers','在职引才']];
  const dimensions = [
    ['overall', '综合'], ['teaching', '教学'], ['research', '研究'], ['mentoring', '指导']
  ];
  const memory = {
    tab: 'market', shortlist:[], need:'teaching', affordable:false, immediate:false, allFresh:false, allNominees:false, dimension: 'overall', scope: 'all', marketSort: 'price',
    rankPage: 0, transferPage: 0, allHonors: false, localHonors: false, filtersOpen: false
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => (
    {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]
  ));
  const num = value => Number.isFinite(value) ? value.toLocaleString('zh-CN', {maximumFractionDigits:1}) : '—';
  const text = (value, className = '') => '<span class="' + className + '">' + esc(value) + '</span>';
  const date = term => '第 ' + Math.ceil(term / 2) + ' 年' + (term % 2 ? '秋' : '春');
  const option = (value, label, current) => '<option value="' + esc(value) + '"' +
    (current === value ? ' selected' : '') + '>' + esc(label) + '</option>';
  const btn = (action, label, id = '', className = '') => '<button type="button" class="gp-btn ' + className +
    '" data-league-action="' + action + '" data-id="' + esc(id) + '">' + esc(label) + '</button>';
  const note = message => '<p class="gp-help">' + esc(message) + '</p>';
  const portrait = (s, person, kind, retirement = false) => root.FaceCard.person(s, person, kind, {compact:true, retirement});
  const marketKind = row => row.kind === 'applicant' ? 'candidate' : 'scholar';
  function dossierHeading(s, row, kind) {
    const affiliation = [row.school, row.field, row.role, SocPeople.summary(s,row)].filter(Boolean).map(esc).join(' · ');
    return '<div class="lg-dossier-heading">' + root.FaceCard.avatar(s, row, kind) +
      '<div>' + root.FaceCard.caption(s, row, kind, {retirement:true}) + '<p>' + affiliation + '</p></div></div>';
  }
  function focus(tab) {
    const actual=({active:'applicants',promotions:'team',nomination:'honors'})[tab]||tab;
    if ([...tabs,...channels].some(([id]) => id === actual)) memory.tab = actual;
  }
  function empty(message) {
    return '<p class="lg-empty">' + esc(message) + '</p>';
  }
  function paging(total, perPage, prop, label) {
    const pages = Math.max(1, Math.ceil(total / perPage));
    memory[prop] = Math.max(0, Math.min(memory[prop], pages - 1));
    const page = memory[prop];
    return {
      start: page * perPage,
      controls: pages === 1 ? '' : '<nav class="lg-pager" aria-label="' + label + '分页">' +
        '<button class="gp-btn tight" data-league-action="prev" data-id="' + prop + '"' +
        (page === 0 ? ' disabled' : '') + '>上一页</button><span>' + (page + 1) + ' / ' + pages +
        '</span><button class="gp-btn tight" data-league-action="next" data-id="' + prop + '"' +
        (page + 1 >= pages ? ' disabled' : '') + '>下一页</button></nav>'
    };
  }
  function pageHeader(v, h) {
    const league = v.scholars, market = v.mobility;
    const current=channels.some(([key])=>key===memory.tab)?'market':memory.tab;
    return '<header class="lg-mast"><div><h1>师资与引才</h1></div>' +
      '<div class="lg-term">' + h.icon('calendar-days') + '第 ' + v.year + ' 年 · ' + esc(v.season) + '学期</div></header>' +
      '<div class="lg-budget"><span><small>可用经费</small> <b><strong>' + num(market.availableCash) + '</strong> 单位</b></span>' +
      '<span><small>空余教席</small> <b><strong>' + num(market.openSeats) + '</strong> 席</b></span>' +
      '<span><small>本期人才拨款</small> <b><strong>' + num(league.grant) + '</strong> 单位</b></span></div>' +
      '<nav class="lg-tabs" aria-label="学者市场分区">' + tabs.map(([id, label, icon]) =>
        '<button type="button" class="lg-tab' + (current === id ? ' on' : '') +
        '" aria-pressed="' + (current === id) + '" data-league-action="tab" data-id="' + id + '">' +
        h.icon(icon) + esc(label) + '</button>').join('') + '</nav>';
  }
  function sortChips() {
    return '<div class="lg-filterset" aria-label="排名维度">' + dimensions.map(([key, label]) =>
      '<button aria-pressed="' + (key === memory.dimension) + '" class="lg-chip' +
      (key === memory.dimension ? ' on' : '') + '" data-league-action="dimension" data-id="' + key + '">' +
      label + '榜</button>').join('') + '</div>';
  }
  function ranking(s,v) {
    const key = memory.dimension;
    const leagueRows = v.scholars.rows.filter(r => memory.scope === 'all' ||
      (memory.scope === 'local' ? r.local : !r.local)).sort((a,b) => a.ranks[key] - b.ranks[key]);
    const p = paging(leagueRows.length, 10, 'rankPage', '学者榜');
    const lines = leagueRows.slice(p.start, p.start + 10).map(r => '<tr class="' + (r.local ? 'lg-local' : '') + '">' +
      '<td class="lg-place">' + num(r.ranks[key]) + '</td><th scope="row" class="lg-name"><button class="lg-person" ' +
      'data-league-action="profile" data-id="' + esc(r.id) + '">' + portrait(s,r,'scholar') + '</button>' +
      '<small>' + esc(r.school) + ' · ' + esc(r.role) + '</small></th>' +
      dimensions.map(([k, label]) => '<td class="lg-score' + (k === key ? ' chosen' : '') +
        '" data-label="' + label + '">' + num(r[k]) + '</td>').join('') +
      '<td class="lg-table-end">' + (r.honor ? text(r.honor, 'lg-awardtag') : text(r.field, 'lg-field')) + '</td></tr>').join('');
    return '<section class="lg-section"><div class="lg-heading"><div><h2>学者排名</h2>' +
      note('点选学者姓名，查看个人业绩和引进条件。筛选本系时仍显示全榜名次。') +
      '</div><label class="lg-select">范围 <select data-lg-field="scope">' +
      [['all','全部院系'],['local','只看本系'],['external','只看外校']].map(([id,n]) => option(id,n,memory.scope)).join('') +
      '</select></label></div><div class="lg-toolbar">' + sortChips() + '<small>收录 ' + num(leagueRows.length) + ' 位学者</small></div>' +
      '<table class="lg-table"><thead><tr><th scope="col">名次</th><th scope="col">学者 / 院系</th>' +
      dimensions.map(([k,n]) => '<th scope="col"' + (k === key ? ' class="chosen" aria-sort="descending"' : '') + '>' + n + '</th>').join('') +
      '<th scope="col">荣誉 / 方向</th></tr></thead><tbody>' + lines + '</tbody></table>' +
      (!lines ? empty('当前筛选没有在职学者。') : '') + p.controls +
      '<details class="lg-rules"><summary>排名怎样计算？</summary><p>综合分由研究 40%、教学 30%、指导 30% 加权。每个单项的基础能力最多贡献 82 分，最近六学期的实际表现最多贡献 18 分。教学计入授课格，研究计入录用数量与代表作质量，指导计入有效指导和博士毕业。同分并列。榜单收录本系全体在职教师和各校具名学者。</p></details></section>';
  }
  function observationList(row) {
    return '<dl class="lg-signals">' + (row.observations || []).map(o =>
      '<div><dt>' + esc(o.label) + '</dt><dd><b>' + num(o.low) + '–' + num(o.high) + '</b>' +
      (o.evidence ? '<small>' + esc(o.evidence) + '</small>' : '') + '</dd></div>').join('') + '</dl>';
  }
  function trainees(s,v) {
    const list = v.mobility.trainees;
    if (!list.length) return '';
    return '<section class="lg-section"><div class="lg-heading"><div><h2>新进教师培养</h2>' +
      note('在入职后的培养期，排班会改变青年教师的能力。') + '</div>' +
      '<button class="gp-btn tight" data-route="schedule">调整排班</button></div><div class="lg-trainees">' +
      list.map(t => '<article><strong>' + portrait(s,v.scholars.rows.find(r=>r.id===t.id)||t,'scholar') + '</strong> <span>' + (t.remaining ? '培养期剩 '+num(t.remaining)+' 学期' : '已完成六学期培养') + '</span>' +
        '<p>累计成长　教学 +' + num(t.gains[0]) + '　研究 +' + num(t.gains[1]) + '　指导 +' + num(t.gains[2]) + '</p>' +
        (t.lastNote ? '<small>' + esc(t.lastNote) + '</small>' : '') + '</article>').join('') + '</div></section>';
  }
  function honors(s,v) {
    const league = v.scholars;
    const activeScholars = new Map(league.rows.map(r => [r.id,r]));
    const history = league.history.filter(r => !memory.localHonors || r.school === v.boardName);
    const years = [...new Set(history.map(r => r.year))].sort((a,b) => b-a);
    const shown = memory.allHonors ? years : years.slice(0,3);
    function awardRow(r) {
      const current=activeScholars.get(r.scholarId);
      const portrait=root.FaceCard.avatar({...s,term:r.term},current||{...r,id:r.scholarId},'scholar');
      const identity=portrait+esc(r.name);
      const person=current ? '<button class="lg-person" data-league-action="profile" data-id="'+esc(r.scholarId)+'">'+identity+'</button>' : '<b>'+identity+'</b>';
      return '<li><div><span class="lg-awardtag">'+esc(r.label)+'</span>'+person+'<span class="lg-school">'+esc(r.school)+'</span></div><p>'+esc(r.reason)+'</p></li>';
    }
    const archive = shown.map(y => '<section class="lg-awardyear"><h3>' + (y===0?'赴任前 · 个人履历':'第 ' + num(y) + ' 年') + '</h3><ul>' +
      history.filter(r => r.year === y).map(awardRow).join('') + '</ul></section>').join('');
    return '<section class="lg-section"><div class="lg-heading"><div><h2>年度人才荣誉</h2>' +
      note('每年春季在各校学者中评选。学系当期获得声望，人才拨款在获奖者任职期间随人发放。') +
      '</div>' + (!v.ended ? '<span class="lg-season">下次评选 · '+esc(date(league.nextTerm))+'</span>' : '') +
      '</div><div class="lg-tiers">' + league.tiers.map(t => '<article><h3>' + esc(t.label) + '</h3><p>' +
        esc(t.description) + '</p><strong>声望 +' + num(t.reputation) + '</strong> <span>拨款 +' + num(t.grant) +
        ' / 学期</span>' + (t.tier>=2 ? '<p>退休年龄延至 '+(t.tier===3?'70':'65')+' 岁</p>' : '') + '</article>').join('') + '</div><p class="lg-foot">每项每年最多 1 人。拨款持续 6 个学期，同一人同时持有多项时按最高有效拨款计。</p></section>' +
      '<section class="lg-section"><div class="lg-heading"><div><h2>历届获奖名单</h2></div><label class="lg-select">范围 <select data-lg-field="localHonors">' +
      option('all','全部院系',memory.localHonors?'local':'all') + option('local','获奖时在本系',memory.localHonors?'local':'all') +
      '</select></label></div>' + (archive || empty(memory.localHonors ? '尚无学者在本系任职时获奖。' : '首届获奖名单将在春季结算后公布。')) +
      (years.length > 3 ? btn('moreHonors', memory.allHonors ? '收起往届' : '查看全部 '+years.length+' 届','','tight') : '') + '</section>';
  }
  function team(s,v) {
    const local = v.scholars.rows.filter(row => row.local);
    if (!local.length) return '';
    return '<section class="lg-section"><div class="lg-heading"><div><h2>本系各项领跑者</h2>' +
      note('比较三项的全榜名次，可以看出下一个教席最值得补强的方向。') + '</div></div>' +
      '<div class="lg-leaders">' + dimensions.slice(1).map(([key,label]) => {
        const best = local.reduce((a,b) => a.ranks[key] <= b.ranks[key] ? a : b);
        return '<button data-league-action="profile" data-id="' + esc(best.id) + '"><small>' + label + '</small>' +
          root.FaceCard.avatar(s,best,'scholar')+'<strong>' + esc(best.name) + '</strong><span>全榜第 ' + num(best.ranks[key]) + ' 名</span></button>';
      }).join('') + '</div></section>';
  }
  function profileBody(s,row, marketRow) {
    const e = row.evidence;
    const details = row.honors.map(a => a.prior
      ? '<li><b>' + esc(a.label) + '</b> · 赴任前获评<br><small>' + esc(a.reason) + '</small></li>'
      : '<li><b>' + esc(a.label) + '</b> · ' + esc(date(a.term)) +
      '获评<br><small>拨款期 ' + esc(date(a.from)) + ' 至 ' + esc(date(a.until)) + '，每学期 ' + num(a.grant) + ' 单位</small></li>');
    return '<div class="lg-dialog">' + dossierHeading(s,row,'scholar') +
      '<div class="lg-profile-scores">' + dimensions.map(([key,label]) => '<div><small>' + label +
        '</small><strong>' + num(row[key]) + '</strong><span>第 ' + num(row.ranks[key]) + ' 名</span></div>').join('') +
      '</div><h3>近六学期业绩</h3><dl class="lg-facts"><div><dt>授课投入</dt><dd>' + num(e.courses) + ' 格</dd></div>' +
      '<div><dt>录用论文</dt><dd>' + num(e.papers) + ' 篇</dd></div><div><dt>毕业博士</dt><dd>' + num(e.graduates) +
      ' 人</dd></div><div><dt>代表作质量</dt><dd>' + (e.best ? num(e.best) : '暂无') + '</dd></div></dl>' +
      (row.incoming ? '<p class="gp-note">已签约，下学期从'+esc(row.school)+'调入本系。到岗前仍计入原校名册。</p>' : '') +
      (details.length ? '<h3>人才荣誉</h3><ul class="lg-awardlist">' + details.join('') + '</ul>' : '') +
      '<div class="dialog-actions">' + (row.local ?
        '<button class="btn" data-route="schedule">安排本系教师时间</button>' :
        marketRow ? btn('open','查看引进条件',row.id,'primary') :
        (row.incoming ? '' : text('本期暂无引进窗口。','lg-status'))) +
        '<button class="btn" data-main="close">关闭</button></div></div>';
  }
  function fieldSelect(field, label, row, value) {
    const low = field === 'fee' ? row.minFee : row.minSalary;
    const high = field === 'fee' ? row.maxFee : row.maxSalary;
    let choices = '';
    for (let n = low; n <= high; n++) choices += option(n, String(n) + ' 单位', value);
    return '<label class="lg-offer-field">' + label + '<select data-lg-offer="' + field + '">' + choices + '</select></label>';
  }
  function availableMarketRow(v,id) {
    return [...v.mobility.external,...v.mobility.fresh,...v.mobility.applicants].find(r => r.id === id);
  }
  function shortlistButton(row) {
    return btn('shortlist',memory.shortlist.includes(row.id)?'移出比较':'加入比较',row.id,'tight');
  }
  function netCost(row) {
    return row.suggestedFee + row.compensation + row.suggestedSalary * row.payTerms - row.scholarGrantDue;
  }
  function signalText(row, scholar, axis) {
    const obs = row.observations[axis];
    return obs ? num(obs.low) + '–' + num(obs.high) : num(scholar?.[dimensions[axis + 1][0]]);
  }
  function candidateSummary(s, row, scholar, axis, shortlistSize) {
    const kind = {fresh:'应届博士', applicant:'主动应聘', external:'在职学者'}[row.kind];
    const selected = memory.shortlist.includes(row.id);
    const source = row.kind === 'applicant' ? row.school.replace(/^主动应聘(?: · )?/, '') : row.school;
    const signal = dimensions[axis + 1][1] + (row.observations.length ? '预估' : '表现');
    return '<article class="lg-listrow lg-candidate' + (selected ? ' lg-selected' : '') + '">' +
      '<div class="lg-candidate-heading"><button class="lg-person" data-league-action="open" data-id="' + esc(row.id) +
      '">' + portrait(s,row,marketKind(row),true) + '</button><span class="lg-kind">' + esc(kind) + '</span><small>' + [source,row.field,SocPeople.tag(s,row),row.bidder?row.bidder+(row.kind==='external'?'挽留':'竞聘'):''].filter(Boolean).map(esc).join(' · ') + '</small></div>' +
      '<div class="lg-list-strength"><small>' + esc(signal) + '</small><b>' + signalText(row, scholar, axis) + '</b></div>' +
      '<div class="lg-list-cost"><small>参考首付</small><b>' + num(row.suggestedFee + row.compensation) + '</b></div>' +
      '<div class="lg-net-cost"><small>' + num(row.payTerms) + ' 期净成本</small><b>' + num(netCost(row)) + '</b></div>' +
      '<div class="lg-candidate-actions">' + btn('open','档案与报价',row.id,'tight') + shortlistButton(row) +
      (selected && shortlistSize === 2 ? btn('compare','查看对比','','tight lg-compare-shortcut') : '') + '</div></article>';
  }
  function talentMarket(s,v) {
    const m=v.mobility, channel=memory.tab;
    let rows=channel==='transfers'?m.external:channel==='rookies'?m.fresh:channel==='applicants'?m.applicants:[...m.applicants,...m.fresh,...m.external];
    const axis={teaching:0,research:1,mentoring:2}[memory.need],publicRows=new Map(v.scholars.rows.map(r=>[r.id,r]));
    function signal(row){
      if(row.observations.length){const o=row.observations[axis];return (o.low+o.high)/2;}
      return publicRows.get(row.id)?.[memory.need]||0;
    }
    rows=rows.filter(r=>(!memory.affordable||r.suggestedFee+r.compensation<=m.availableCash+r.releasedReservation)&&
      (!memory.immediate||!r.blocked));
    if(channel==='market')rows=rows.filter(r=>r.status==='open'||r.status==='counter');
    rows=rows.slice().sort((a,b)=>signal(b)-signal(a)||a.suggestedFee+a.compensation-b.suggestedFee-b.compensation||a.id.localeCompare(b.id));
    if(channel==='market'){
      // A small actionable comparison across channels keeps a cheap lecturer visible alongside a star.
      rows=['applicant','fresh','external'].map(kind=>rows.find(r=>r.kind===kind)).filter(Boolean);
    }else if(channel==='rookies'&&!memory.allFresh)rows=rows.slice(0,3);
    const page=paging(rows.length,8,'transferPage','招聘市场');
    const shortlistSize = memory.shortlist.filter(id => availableMarketRow(v,id)).length;
    const filterSummary = [dimensions[axis + 1][1] + '优先', memory.affordable && '预算内', memory.immediate && '可报价'].filter(Boolean).join(' · ');
    const controls='<nav class="lg-toolbar lg-channels" aria-label="招聘渠道">'+channels.map(([id,label])=>'<button type="button" class="lg-chip '+(id===channel?'on':'')+'" aria-pressed="'+(id===channel)+'" data-league-action="tab" data-id="'+id+'">'+esc(label)+'</button>').join('')+'</nav>' +
      '<div class="lg-filter-tools"><button type="button" data-league-action="filters" data-id="" aria-expanded="'+memory.filtersOpen+'" aria-controls="lg-market-filters">筛选 · '+esc(filterSummary)+'</button>' +
      (shortlistSize ? btn('compare','对比 ('+shortlistSize+'/2)','','tight') : '')+'</div><div id="lg-market-filters" class="v6-filter'+(memory.filtersOpen?' lg-show-filters':'')+'"><label>补强方向 <select data-lg-field="need">'+dimensions.slice(1).map(([id,label])=>option(id,label,memory.need)).join('')+'</select></label><label><input type="checkbox" data-lg-field="affordable" '+(memory.affordable?'checked':'')+'> 预算内参考价</label><label><input type="checkbox" data-lg-field="immediate" '+(memory.immediate?'checked':'')+'> 本期可报价</label></div>';
    const title=channels.find(([id])=>id===channel)[1];
    return '<section class="lg-section lg-market"><div class="lg-heading"><h2>'+title+'</h2></div><div class="channels11">'+controls+'</div>'+
      (channel==='market'?note('按补强方向，每个渠道推荐一人。'):'')+
      '<div class="lg-market-list">'+rows.slice(page.start,page.start+8).map(row=>candidateSummary(s,row, publicRows.get(row.id), axis, shortlistSize)).join('')+'</div>'+(rows.length?'':empty('当前条件没有匹配的人选。'))+page.controls+
      (channel==='rookies'?btn('allFresh',memory.allFresh?'只看推荐三人':'查看本届全部 '+m.fresh.length+' 人','','tight'):'')+'</section>';
  }
  function shortlist(s,v){
    const list=memory.shortlist.map(id=>availableMarketRow(v,id)).filter(Boolean);
    if(!list.length)return '';
    function detail(r){
      const signals=r.observations.length?r.observations.map(o=>o.label+' '+o.low+'–'+o.high).join(' / '):
        '在职表现：'+dimensions.slice(1).map(([k,n])=>n+' '+(v.scholars.rows.find(p=>p.id===r.id)?.[k]??'待核')).join(' / ');
      return '<article><h3>'+portrait(s,r,marketKind(r),true)+'</h3><small>'+esc(r.school)+' · '+esc(r.role)+'</small><p>'+esc(SocPeople.summary(s,r))+'</p><p>'+esc(signals)+'</p><p>参考首付 '+num(r.suggestedFee+r.compensation)+' · 期薪 '+num(r.suggestedSalary)+' · '+num(r.payTerms)+' 期净成本 '+num(netCost(r))+'</p><p>最早到岗 '+esc(date(r.arrival))+'</p>'+btn('open','查看报价',r.id,'tight')+' '+shortlistButton(r)+'</article>';
    }
    return '<section class="lg-section lg-inline-comparison"><h2>并排比较</h2><div class="v6-compare">'+list.map(detail).join('')+(list.length===1?note('再选一位候选人来比较。'):'')+'</div></section>';
  }
  function compareTable(s,v, rows) {
    const scholars = new Map(v.scholars.rows.map(r => [r.id,r]));
    const fields = [
      ['研究方向', r => r.field], ['研究方法',r=>SocPeople.summary(s,r)], ...dimensions.slice(1).map(([, label], axis) =>
        [label, r => signalText(r, scholars.get(r.id), axis)]),
      ['发展潜质', r => r.observations[3] ? num(r.observations[3].low)+'–'+num(r.observations[3].high) : '—'],
      ['参考首付', r => num(r.suggestedFee+r.compensation)], ['每期薪资', r => num(r.suggestedSalary)],
      ['参考净成本', r => num(netCost(r))+' / '+num(r.payTerms)+' 学期'], ['预计到岗', r => date(r.arrival)]
    ];
    return '<div class="lg-dialog gp"><table class="lg-compare-table"><thead><tr><th scope="col">候选人</th>' +
      rows.map(r => '<th scope="col">'+portrait(s,r,marketKind(r),true)+'</th>').join('') + '</tr></thead><tbody>' +
      fields.map(([label, get]) => '<tr><th scope="row">'+esc(label)+'</th>'+rows.map(r=>'<td>'+esc(get(r))+'</td>').join('')+'</tr>').join('') +
      '<tr><th scope="row">聘约</th>'+rows.map(r=>'<td>'+btn('open','查看报价',r.id,'tight')+'</td>').join('')+'</tr></tbody></table>' +
      (rows.length===1?note('可再选一位候选人加入比较。'):'') + '</div>';
  }
  function staff(s,v,h){
    const cases=new Map(v.promotions.cases.map(c=>[c.id,c]));
    return '<section class="lg-section"><div class="lg-heading"><h2>本系团队</h2></div><div class="v6-staff">'+v.faculty.map(f=>{
      const c=cases.get(f.id),status=f.retention?.status||'稳固';
      const links=btn('profile','个人履历',f.scholarId||(f.alumId?'alum-'+f.alumId:f.id),'tight');
      const choices=c?.routes.filter(r=>r.met)||[];
      return '<article><h3>'+portrait(s,f,'faculty',true)+'</h3><p>'+esc(f.role)+' · '+esc(f.field)+' · 期薪 '+num(f.salary)+' · '+esc(status)+'</p>'+
        note(SocPeople.summary(s,f))+note(f.retention?.reason||'目前没有已记录的持续性压力。')+
        (f.v6PublicFile?'<details><summary>签约时的公开材料</summary><p>'+esc(f.v6PublicFile)+'</p></details>':'')+
        (c?'<p>晋升 · '+esc(c.reason)+' · 晋升后期薪 '+num(c.nextSalary)+(c.review?' · '+esc(c.review):'')+'</p><details><summary>查看三条业绩记录</summary>'+c.routes.map(r=>'<p>'+esc(r.label+' · '+r.detail)+'</p>').join('')+'</details>':'')+
        (c?.canNominate?choices.map(r=>btn('promote',r.label+'路径提名',f.id+'|'+r.label,'tight')).join(' '):'')+
        (status!=='稳固'&&h.retention11(s,f).length?btn('retain',v.interventions?'谈挽留条件 · 1 次介入':'查看挽留条件 · 介入已用完',f.id,'tight'):'')+links+'</article>';
    }).join('')+'</div></section>'+trainees(s,v);
  }
  function nomination(s,v){
    const board=v.scholars.awardBoard;
    if(!board)return '';
    if(!v.mobility.spring)return '<section class="lg-section"><h2>春季推举</h2>'+note('春季可用一次主任介入推举一位已有业绩的学者。符合条件的教师均自动参评。')+'</section>';
    const candidates=memory.allNominees?board.candidates:board.candidates.slice(0,3);
    return '<section class="lg-section"><h2>本届推举</h2>'+note(board.chosen?'本届已推举 '+board.chosen.name+'。':board.open?'可用 1 次主任介入推举一人。其他合资格学者自动参评。':'本期无法再推举。合资格学者仍会自动参评。')+
      (candidates.length?candidates.map(p=>'<article class="lg-listrow"><div><strong>'+portrait(s,v.scholars.rows.find(r=>r.id===p.id)||p,'scholar')+'</strong><small>'+esc(p.tiers.join('、'))+'</small></div><p>录用 '+num(p.evidence.papers)+' 篇 · 授课 '+num(p.evidence.courses)+' 格 · 指导毕业 '+num(p.evidence.graduates)+' 人</p>'+
        (board.open?btn('nominate','推举 · 1 次介入',p.id,'tight'):(!v.ended&&!board.chosen&&!v.interventions?btn('nominate','推举',p.id,'tight').replace('<button ','<button disabled '):''))+'</article>').join(''):empty('目前没有已满足荣誉条件的本系学者。'))+
      (board.candidates.length>3?btn('allNominees',memory.allNominees?'收起':'查看全部合资格者','','tight'):'')+'</section>';
  }
  function mount(container, state, v, h) {
    const bodies = { ranking: () => ranking(state,v) + team(state,v), team:()=>staff(state,v,h), honors:()=>nomination(state,v)+honors(state,v) };
    container.innerHTML = '<div class="gp lg">' + pageHeader(v,h) + (bodies[memory.tab]?bodies[memory.tab]():talentMarket(state,v)+shortlist(state,v)) + '</div>';
    const section = container.querySelector('.lg');
    h.decorateInterventions11(section,v);
    root.LeagueUI.offer11 = offer;
    function update(action) {
      const main = document.activeElement;
      action();
      h.refresh();
      if (main?.dataset?.lgField) container.querySelector('[data-lg-field="' + main.dataset.lgField + '"]')?.focus({preventScroll:true});
      else if (main?.dataset?.leagueAction) {
        const same = [...container.querySelectorAll('[data-league-action]')].find(b =>
          b.dataset.leagueAction === main.dataset.leagueAction && b.dataset.id === main.dataset.id && !b.disabled);
        (same || container.querySelector('.lg-pager button:not(:disabled)'))?.focus({preventScroll:true});
      }
    }
    function bindDialog(onClick) {
      const body = document.querySelector('#modal-body');
      const surface = body.querySelector('.lg-dialog');
      surface.addEventListener('click', ev => {
        const button = ev.target.closest('[data-league-action]');
        if (button && surface.contains(button)) onClick(button.dataset.leagueAction,button.dataset.id);
      });
      return body;
    }
    function profile(id) {
      const current = h.view();
      const row = current.scholars.rows.find(r => r.id === id);
      if (!row) return;
      h.openModal(row.name + ' · 学者档案', profileBody(state,row,availableMarketRow(current,id)));
      bindDialog((action,personId) => { if (action === 'open') offer(personId); });
    }
    function offer(id, previous, showEvidence) {
      const current = h.view(), m = current.mobility;
      const row = availableMarketRow(current,id);
      if (!row) { h.closeModal(); return; }
      const fresh = row.kind === 'fresh', file = row.kind!=='external';
      const terms = previous || (row.lastOffer ? {...row.lastOffer} : {fee:row.suggestedFee, salary:row.suggestedSalary,relief:0});
      const preview = () => root.AcademicMarket.previewRow(row,terms,m);
      const title = row.name + (fresh ? ' · 应届博士' : ' · 引进商谈');
      const done = row.status === 'signed' || row.status === 'closed';
      const report = row.notes ? '<p class="lg-offer-note">' + esc(row.notes) + '</p>' : '';
      const canSend = !done && !current.ended;
      const compactOffer = file && window.matchMedia('(max-width: 720px)').matches;
      const evidence = compactOffer
        ? '<details class="lg-dossier"' + (showEvidence ? ' open' : '') +
          '><summary>查看能力材料 · '+num(row.observations.length)+' 项观察</summary>'+report+observationList(row)+'</details>'
        : (file ? observationList(row) : '<div class="lg-inline">' + btn('profile','查看学者排名与业绩',id,'subtle tight') + '</div>');
      let scout = '';
      if (file && !done) {
        scout = '<div class="lg-scout"><span>' +
          esc(row.scouted ? '已完成面谈，以下为更新后的材料。' : (row.canScout ? '本期可亲自面谈，进一步核实候选人材料。' : row.scoutReason)) + '</span>' +
          (row.canScout ? btn('scout','面谈 · 1 次介入',id,'tight') : (!row.scouted&&!current.interventions&&!current.ended&&row.arrival<=50?btn('scout','面谈',id,'tight').replace('<button ','<button disabled '):'')) + '</div>';
      }
      h.openModal(title,'<div class="lg-dialog gp">' + dossierHeading(state,row,marketKind(row)) + (compactOffer ? '' : report) + scout + evidence +
        (row.counter ? '<p class="gp-note warn">对方回复 · ' + esc(row.counter) + '</p>' : '') +
        (canSend ? '<section class="lg-offer"><h3>拟定聘约</h3><div class="lg-offer-fields">' +
          fieldSelect('fee',fresh?'一次性签约费':'一次性安家费',row,terms.fee) +
          fieldSelect('salary','每学期薪资',row,terms.salary) +
          (row.maxRelief?'<label class="lg-offer-field">承诺减课<select data-lg-offer="relief">'+Array.from({length:row.maxRelief+1},(_,i)=>option(i,i+' 学期',terms.relief||0)).join('')+'</select></label>':'') + '</div><div class="lg-quote" aria-live="polite"></div>' +
          '<div class="dialog-actions"><button class="gp-btn" data-main="close">暂缓商谈</button>' +
          btn('send',row.needsVisit?'邀谈并报价 · 1 次介入':'送出聘约',id,'primary') + '</div></section>' :
          '<p class="gp-note">' + esc(row.status === 'signed' ? '聘约已签，一次性支付 '+num(terms.fee)+' 单位，下学期起薪 '+num(terms.salary)+' 单位。' : (row.blocked || '本次招聘已结束。')) + '</p>') + '</div>');
      function updateQuote(body) {
        if (!canSend) return;
        const q = preview();
        const blocked = row.blocked || q.blocked;
        const area = body.querySelector('.lg-quote');
        area.innerHTML = '<dl class="lg-quote-figures"><div><dt>签约后可用经费</dt><dd>' + num(m.availableCash + (row.releasedReservation || 0) - q.today) +
          '</dd></div><div><dt>含 '+num(q.payTerms)+' 学期薪资总成本</dt><dd>' + num(q.twoYearCost) + '</dd></div></dl>' +
          (q.scholarGrantDue ? '<p>其中，同期可转入人才拨款 '+num(q.scholarGrantDue)+' 单位。扣除拨款后的预计成本为 <b>'+num(q.netCost)+'</b> 单位。</p>' : '') +
          '<p>支付本人 '+num(terms.fee)+' · 原校补偿 '+num(row.compensation)+' · 起薪 '+esc(date(row.arrival))+' · 减课 '+num(terms.relief||0)+' 学期</p>'+
          '<p>' + esc('候选人意向 · ' + q.label) + '</p>' + (blocked ? '<p class="lg-blocked">' + esc(blocked) + '</p>' : '');
        const send = body.querySelector('[data-league-action="send"]');
        send.disabled = !!blocked;
        send.setAttribute('aria-disabled', String(!!blocked));
      }
      const body = bindDialog((action,personId) => {
        if (action === 'profile') return profile(personId);
        if (action === 'scout') {
          h.act('marketScout',{id:personId});
          offer(personId,terms,true);
        }
        if (action === 'send') {
          const result = h.act('marketOffer',{id:personId,fee:terms.fee,salary:terms.salary,relief:terms.relief||0});
          if (!result.ok) { offer(personId,terms); return; }
          const next = h.view();
          const updated = availableMarketRow(next,personId);
          if (updated?.status === 'counter') {
            offer(personId,terms);
          } else {
            h.openModal(row.name + ' · 聘约回执','<div class="lg-dialog">'+dossierHeading(state,updated||row,marketKind(row))+'<p>' + esc(result.message || '本次报价已记录。') +
              '</p><div class="dialog-actions"><button class="btn btn-primary" data-main="close">返回市场</button></div></div>');
          }
        }
      });
      if (canSend) {
        updateQuote(body);
        body.querySelector('.lg-offer-fields').addEventListener('change',ev => {
          const field = ev.target.dataset.lgOffer;
          if (field === 'fee' || field === 'salary' || field==='relief') {
            terms[field] = Number(ev.target.value);
            updateQuote(body);
          }
        });
      }
    }
    section.addEventListener('click',ev => {
      const b = ev.target.closest('[data-league-action]');
      if (!b) return;
      const action = b.dataset.leagueAction, id = b.dataset.id;
      if (action === 'profile') return profile(id);
      if (action === 'open') return offer(id);
      if (action === 'filters') return update(() => { memory.filtersOpen = !memory.filtersOpen; });
      if (action === 'compare') {
        const current = h.view(), rows = memory.shortlist.map(key=>availableMarketRow(current,key)).filter(Boolean);
        if (!rows.length) return;
        h.openModal('候选人对比', compareTable(state,current,rows));
        bindDialog((next,personId) => { if (next === 'open') offer(personId); });
        return;
      }
      if(action==='shortlist')update(()=>{
        memory.shortlist=memory.shortlist.filter(x=>availableMarketRow(v,x));
        if(memory.shortlist.includes(id))memory.shortlist=memory.shortlist.filter(x=>x!==id);
        else {if(memory.shortlist.length===2)memory.shortlist.shift();memory.shortlist.push(id);}
      });
      if(action==='allFresh')update(()=>{memory.allFresh=!memory.allFresh;});
      if(action==='allNominees')update(()=>{memory.allNominees=!memory.allNominees;});
      if(action==='nominate')h.act('marketNominate',{id});
      if(action==='promote'){const [fid,route]=id.split('|');h.act('nominate',{id:fid,route});}
      if(action==='retain'){
        const f=state.faculty.find(x=>x.id===id), choices=h.retention11(state,f);
        const option=(k,label)=>choices.includes(k)?btn(k,label,id).replace('<button ',v.interventions?'<button ':'<button disabled '):'';
        h.openModal('主动挽留 · '+(f?.name||''),'<div class="lg-dialog ic11-retain"><p>本期最多主动挽留一位同事，选择方案后生效。</p>'+
          (choices.includes('raise')?'<p>下学期起，期薪 '+num(f.salary)+' → '+num(f.salary+1)+'。</p>'+option('raise','同意调薪'):'')+
          (choices.includes('relief')?'<p>'+esc(h.reliefText11(f))+'</p>'+option('relief','保留研究时间'):'')+
          '<div class="dialog-actions"><button data-main="close" class="btn">暂缓</button></div></div>');
        bindDialog(choice=>{if(h.act('marketRetention',{id,choice}).ok)h.closeModal();});
      }
      if(action==='tab'){
        focus(id);memory.transferPage=0;
        return h.navigate(id==='ranking'?'scholarTable':id==='honors'?'yearAwards':'league');
      }
      if (action === 'dimension') update(() => {memory.dimension = id; memory.rankPage = 0;});
      if (action === 'moreHonors') update(() => {memory.allHonors = !memory.allHonors;});
      if (action === 'prev' || action === 'next') {
        if (id === 'rankPage' || id === 'transferPage') update(() => { memory[id] += action === 'next' ? 1 : -1; });
      }
    });
    if(state.chair8 && memory.tab==='transfers' && state.office?.history.some(r=>r.code==='colleague8')){
      const c=v.mobility.external.find(x=>x.id==='league-r18-1'&&x.school==='栖霞大学'&&x.status==='open');
      if(c)section.querySelector('.lg-section')?.insertAdjacentHTML('afterbegin','<div class="notice">栖霞旧同事 · '+esc(c.name)+'　'+btn('open','查看引进条件',c.id,'tight')+'</div>');
    }
    section.addEventListener('change',ev => {
      const key = ev.target.dataset.lgField, value = ev.target.value;
      if(key==='need')update(()=>{memory.need=value;memory.transferPage=0;});
      if(key==='immediate'||key==='affordable')update(()=>{memory[key]=ev.target.checked;memory.transferPage=0;});
      if (key === 'scope') update(() => { memory.scope = value; memory.rankPage = 0; });
      if (key === 'marketSort') update(() => { memory.marketSort = value; memory.transferPage = 0; });
      if (key === 'localHonors') update(() => { memory.localHonors = value === 'local'; });
    });
  }
  root.LeagueUI = {mount,focus,allNominees11:()=>{memory.allNominees=true;}};
})(globalThis);

;/* chair module */
/* The yearbook holds actual career records. Example stories never enter a player's collection. */
(function (root) {
  'use strict';
  const prefix = 'socio-chair-yearbook-v1/';
  const gameTitle = '这个社会学系，交给你了';
  const credits = '作者：yizhou_demog · 仅供娱乐';
  const cache = new Map();
  const unsaved = new Set();
  let currentView = {career: '', shelf: 'achievements'};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  const date = term => term === 0 ? '接任前' : '第' + Math.ceil(term / 2) + '年' + (term % 2 ? '秋' : '春');
  const strings = (s, n = 600) => typeof s === 'string' ? s.slice(0, n) : '';
  const termOf = n => Number.isInteger(n) && n >= 0 && n <= 50 ? n : 0;
  const stamp = value => Number.isSafeInteger(value) && value > 0 ? value : Date.now();
  const list = a => Array.isArray(a) ? a : [];
  function evidence(items) {
    return list(items).filter(e => e && typeof e.text === 'string' && e.text)
      .map(e => ({term:termOf(e.term), text:strings(e.text)}));
  }
  function combineEvents(...sets) {
    const seen = new Set();
    return sets.flat().filter(e => {
      const key = e.term + '|' + e.text;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => a.term - b.term);
  }
  function cleanAward(a) {
    if (!a || !strings(a.id, 100) || !strings(a.title, 100)) return null;
    return {id:strings(a.id, 100), title:strings(a.title, 100), term:termOf(a.term), evidence:evidence(a.evidence)};
  }
  function cleanRecord(r) {
    if (!r || !strings(r.id, 180)) return null;
    const outcome = cleanAward(r.outcome);
    if (outcome) {
      outcome.reason = strings(r.outcome.reason);
      if(r.outcome.vignette13)outcome.vignette13 = strings(r.outcome.vignette13);
    }
    return {id:strings(r.id, 180), first:stamp(r.first), updated:stamp(r.updated), term:termOf(r.term),
      scenario:strings(r.scenario, 30), decision:strings(r.decision, 50), outcome,
      achievements:list(r.achievements).map(cleanAward).filter(Boolean),
      endings:list(r.endings).map(cleanAward).filter(Boolean), results:evidence(r.results)};
  }
  function union(a, b) {
    const byId = new Map(a.map(item => [item.id, item]));
    for (const item of b) if (!byId.has(item.id)) byId.set(item.id, item);
    return Array.from(byId.values());
  }
  function merge(old, record) {
    if (!old) return record;
    const recent = record.outcome && (!old.outcome || record.updated >= old.updated) ||
      !old.outcome && record.term >= old.term ? record : old;
    return {...recent, first:Math.min(old.first, record.first), achievements:union(old.achievements, record.achievements),
      endings:union(old.endings, record.endings)};
  }
  function getStored(id) {
    try {return cleanRecord(JSON.parse(root.localStorage.getItem(prefix + id)));} catch {return null;}
  }
  function storeRecord(record) {
    const saved = getStored(record.id);
    const previous = saved ? merge(cache.get(record.id), saved) : cache.get(record.id);
    const merged = merge(previous, record);
    cache.set(merged.id, merged);
    try {
      const key = prefix + merged.id;
      const json = JSON.stringify(merged);
      if (root.localStorage.getItem(key) !== json) root.localStorage.setItem(key, json);
      unsaved.delete(merged.id);
    } catch {unsaved.add(merged.id);}
  }
  function allCareers() {
    try {
      for (let i = 0; i < root.localStorage.length; i++) {
        const key = root.localStorage.key(i);
        if (!key || !key.startsWith(prefix)) continue;
        const stored = getStored(key.slice(prefix.length));
        if (stored) cache.set(stored.id, merge(cache.get(stored.id), stored));
      }
    } catch { /* Session-only play. */ }
    return Array.from(cache.values()).sort((a, b) => a.first - b.first);
  }
  function archiveExport() {return {version:1, careers:allCareers()};}
  function archiveImport(payload) {
    if (payload?.version !== 1 || !Array.isArray(payload.careers)) return;
    for (const item of payload.careers) {
      const record = cleanRecord(item);
      if (record && (record.outcome || record.achievements.length || record.endings.length)) storeRecord(record);
    }
  }
  function actualRecord(s, h) {
    const results = list(s.assessments).map(a => ({term:a.term, text:'第' + a.cycle +
      '届学科评估封存，位列第' + a.rank + '名，获' + a.grade + '档。'}));
    return cleanRecord({id:h.careerId, term:s.term, scenario:s.v6Scenario, decision:s.ending,
      achievements:h.achievements.filter(a => a.earned), endings:h.endings.filter(a => a.earned),
      outcome:h.outcome, results, first:Date.now(), updated:Date.now()});
  }
  function remember(s, model) {
    if (!s || !root.Honors) return;
    const h = model || root.Honors.view(s);
    const record = actualRecord(s, h);
    if (!record || (!record.outcome && !record.achievements.length && !record.endings.length)) return;
    const cached = cache.get(record.id);
    if (cached && !unsaved.has(record.id) && record.term === cached.term && record.outcome?.id === cached.outcome?.id && record.outcome?.vignette13 === cached.outcome?.vignette13 &&
        record.achievements.every(a => cached.achievements.some(x => x.id === a.id)) &&
        record.endings.every(a => cached.endings.some(x => x.id === a.id))) return;
    storeRecord(record);
  }
  function recordsHTML(items) {
    const lines = combineEvents(evidence(items));
    if (!lines.length) return '';
    return '<ol class="hc-events">' + lines.map(e => '<li><span>' + date(e.term) +
      '</span><p>' + escape(e.text) + '</p></li>').join('') + '</ol>';
  }
  const action = (id, name, primary = false) => '<button type="button" class="hc-button' +
    (primary ? ' hc-primary' : '') + '" data-hc="' + id + '">' + escape(name) + '</button>';
  const collectionCount = (careers, key) => new Set(careers.flatMap(r => r[key].map(x => x.id))).size;
  function awardCard(a, isRoute, h, ended, careers) {
    const earned = a.earned;
    const previous = careers.find(r => r.id !== h.careerId && r[isRoute ? 'endings' : 'achievements'].some(x => x.id === a.id));
    const status = earned ? '本任获得' : isRoute && a.eligible && !ended ? '任满可获' : previous ? '历届已获' : '未获得';
    const pinned = isRoute && h.pinned === a.id && !ended;
    const restricted=isRoute&&a.id==='rebuild'&&h.scenario!=='rebuild';
    const pin = restricted&&!ended?'<p class="hc-note">仅限弱系重建开局。当前任期可选择其他志向。</p>':isRoute && !ended ? '<button class="hc-button" data-hc="pin" data-item="' +
      escape(pinned ? '' : a.id) + '">' + (pinned ? '取消置顶' : '设为办系志向') + '</button>' : '';
    return '<details class="hc-card' + (earned ? ' hc-earned' : '') + '"><summary><span class="hc-class">' +
      escape(isRoute ? a.style : status) + '</span><strong>' + escape(a.title) + '</strong><small>' +
      (isRoute ? (pinned ? '已置顶 · ' : '') + status : earned ? date(a.term) : '查看条件') +
      '</small></summary><div class="hc-detail"><p>' + escape(a.condition) + '</p>' +
      (isRoute && a.progress ? '<p class="hc-note">' + escape(a.progress) + '</p>' : '') +
      (earned ? recordsHTML(a.evidence) : '') +
      (previous ? '<p class="hc-note">此前获于' + (previous.scenario === 'rebuild' ? '弱系重建' : '东岭主任') +
        '任期 · ' + date(previous[isRoute ? 'endings' : 'achievements'].find(x => x.id === a.id).term) + '</p>' : '') +
      pin + '</div></details>';
  }
  function archiveCards(careers, h) {
    if (!careers.length) return '<p class="hc-empty">取得第一项成就，或完成第一段任期后，这里会留下一份档案。</p>';
    return '<div class="hc-archive">' + careers.slice().reverse().map(r => {
      const index = careers.findIndex(x => x.id === r.id) + 1;
      return '<details class="hc-archive-card"><summary><div><small>' + (r.id === h.careerId ? '本局' : '历届') +
        ' · 第' + index + '份档案 · ' + date(r.term) + '</small><strong>' +
        escape(r.outcome?.title || (r.scenario === 'rebuild' ? '弱系重建履历' : '主任任内履历')) +
        '</strong></div><span>' + (r.achievements.length + r.endings.length) +
        ' 项</span></summary><div class="hc-detail">' +
        (r.outcome ? '<p>' + escape(r.outcome.reason) + '</p>' : '') +
        [r.achievements, r.endings].map((group, i) => !group.length ? '' : '<h4>' + (i ? '卸任题词' : '任内成就') +
          '</h4>' + group.map(a => '<details class="hc-archive-award"><summary>' + escape(a.title) +
            ' <small>· ' + date(a.term) + '</small></summary>' + recordsHTML(a.evidence) + '</details>').join('')).join('') +
        (r.outcome ? recordsHTML(r.outcome.evidence) + '<button class="hc-button" data-hc="read" data-item="' +
          escape(r.id) + '">翻开交接卡</button>' : '') + '</div></details>';
    }).join('') + '</div>';
  }
  function mount(container, s, v, helpers) {
    const h = v.honors || root.Honors.view(s);
    remember(s, h);
    const careers = allCareers();
    if (currentView.career !== h.careerId) currentView = {career:h.careerId, shelf:'achievements'};
    const shelf = currentView.shelf;
    const achievements = h.achievements.filter(a => a.earned).length;
    const titles = h.endings.filter(a => a.earned).length;
    const pinned = h.endings.find(a => a.id === h.pinned);
    const tabs = [['achievements','任内成就',achievements + '/' + h.achievements.length],
      ['endings','圆满结局',titles + '/' + h.endings.length], ['archive','历届收藏',careers.length + ' 局']];
    const labels = tabs.map(([key, label, count]) => '<button class="hc-tab" type="button" data-hc="shelf" data-item="' + key +
      '" aria-pressed="' + (key === shelf) + '">' + label + ' <small>' + count + '</small></button>').join('');
    let cards;
    if (shelf === 'archive') {
      cards = '<p class="hc-note">本机已收藏 ' + collectionCount(careers, 'achievements') + ' / ' + Math.max(h.achievements.length,careers.some(c=>c.achievements.some(a=>a.id==='qixia'))?9:8) +
        ' 项经营成就、' + collectionCount(careers, 'endings') + ' / ' + h.endings.length + ' 种圆满结局。随游戏存档一起导出。</p>' +
        archiveCards(careers, h);
    } else {
      cards = (shelf === 'endings' ? '<p class="hc-note">完成二十五年任期后，同时满足的题词都会入册。展开题词可查看获得条件。</p>' : '') +
        '<div class="hc-grid">' + h[shelf].map(a => awardCard(a, shelf === 'endings', h, s.ended, careers)).join('') + '</div>';
    }
    const focus = s.ended ? action('ending', '翻开本局交接卡', true) :
      '<div class="hc-focus"><label for="hc-aim">本任办系志向</label><select id="hc-aim" data-hc="pin-select">' +
      '<option value="">自由经营</option>' + h.endings.map(a => '<option value="' +
        escape(a.id) + '"' + (a.id === h.pinned ? ' selected' : '') + (a.id==='rebuild'&&h.scenario!=='rebuild'?' disabled':'')+'>' + escape(a.title) + (a.id==='rebuild'?' · 限弱系重建':'')+'</option>').join('') +
      '</select>' + (pinned?.progress ? '<small>' + escape(pinned.progress) + '</small>' : '') + '</div>';
    let introduction = '翻开任内成就，可以看到自己当时怎样分配了教师的时间、经费和教席。';
    if (s.ended) introduction = '本任系务已交回。翻开交接卡，选一件任内往事留给下一任。';
    else if (s.term === 1) introduction = '东岭社会学系的钥匙交到你手上了。这一任，你最想办成哪件事？';
    container.innerHTML = '<section class="hc-shell"><header class="hc-header"><div><span class="hc-eyebrow">' +
      (s.ended ? '任期封存' : '东岭大学社会学系 · ' + date(s.term)) +
      '</span><h1>主任履历</h1><p>' + introduction + '</p></div>' + focus +
      '</header>' + (h.firstTerm > 1 ? '<p class="hc-save-note">此任期由旧版续接。已补录能从旧档核实的荣誉，从' +
        date(h.firstTerm) + '起保留完整的成就证据。</p>' : '') +
      (unsaved.size ? '<p class="hc-save-note" role="status">浏览器未能写入全部履历。可以在存档设置里导出，保留本次会话的收藏。</p>' : '') +
      '<nav class="hc-tabs" aria-label="履历分类">' + labels + '</nav>' + cards + '</section>';
    const panel = container.querySelector('.hc-shell');
    function pin(id) { helpers.act('honorPin', {id}); }
    panel.addEventListener('change', e => {
      if (e.target.dataset.hc === 'pin-select') pin(e.target.value);
    });
    panel.addEventListener('click', e => {
      const btn = e.target.closest('button[data-hc]');
      if (!btn) return;
      if (btn.dataset.hc === 'shelf') {
        currentView.shelf = btn.dataset.item;
        mount(container, s, v, helpers);
        container.querySelector('[data-hc="shelf"][aria-pressed="true"]')?.focus({preventScroll:true});
      } else if (btn.dataset.hc === 'pin') pin(btn.dataset.item);
      else if (btn.dataset.hc === 'ending') helpers.navigate('ending');
      else if (btn.dataset.hc === 'read') {
        const record = careers.find(c => c.id === btn.dataset.item);
        if (record) showDossier(container, record, null, helpers, () => mount(container, s, v, helpers));
      }
    });
  }
  function timeline(record, coverId) {
    const cover = record.endings.find(e => e.id === coverId);
    const core = evidence(cover?.evidence?.length ? cover.evidence : record.outcome?.evidence);
    const extra = evidence(record.results).slice(-1).concat(
      evidence(record.achievements.at(-1)?.evidence).slice(-1),
      evidence(record.results).slice(0, 1));
    const events = combineEvents(core);
    for (const fact of extra) {
      if (events.length >= 3) break;
      if (!events.some(e => e.term === fact.term && e.text === fact.text)) events.push(fact);
    }
    events.sort((a, b) => a.term - b.term);
    return events.length <= 3 ? events : [events[0], events[Math.floor(events.length / 2)], events.at(-1)];
  }
  function wrapLines(ctx, text, width) {
    const lines = [];
    let part = '';
    for (const ch of Array.from(text)) {
      if (ch === '\n' || part && ctx.measureText(part + ch).width > width) {
        lines.push(part);
        part = '';
      }
      if (ch !== '\n') part += ch;
    }
    if (part) lines.push(part);
    return lines;
  }
  function cardImage(title, record, fact) {
    const canvas = document.createElement('canvas');
    const width = canvas.width = 920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const sans = '"PingFang SC","Microsoft Yahei",sans-serif';
    const serif = '"Songti SC","STSong",serif';
    const margin = 70, available = width - 2 * margin;
    const blocks = [
      {text:'《' + gameTitle + '》 · 东岭大学社会学系主任交接档案', font:'500 24px ' + sans, color:'#536753', leading:38, after:46},
      {text:title, font:'bold 55px ' + serif, color:'#173e30', leading:72, after:26},
      {text:record.decision + '  ·  ' + date(record.term), font:'bold 26px ' + sans, color:'#6e542c', leading:44, after:4},
      {text:record.outcome.reason, font:'28px ' + sans, color:'#304a37', leading:46, after:40}
    ];
    if(record.outcome.vignette13)blocks.push({text:record.outcome.vignette13,font:'30px '+serif,color:'#243c30',leading:47,after:32});
    if (fact) {
      blocks.push({text:date(fact.term) + '  ·  任期往事', font:'bold 23px ' + sans, color:'#73603f', leading:38, after:6},
        {text:fact.text, font:'30px ' + serif, color:'#243c30', leading:47, after:38});
    }
    let y = margin;
    for (const b of blocks) {
      ctx.font = b.font;
      b.lines = wrapLines(ctx, b.text, available);
      b.top = y;
      y += b.lines.length * b.leading + b.after;
    }
    canvas.height = Math.max(580, y + margin + 35);
    ctx.fillStyle = '#fbf9ef'; ctx.fillRect(0, 0, width, canvas.height);
    ctx.fillStyle = '#204d3a'; ctx.fillRect(0, 0, width, 15);
    ctx.strokeStyle = '#b4aa8b'; ctx.lineWidth = 2;
    ctx.strokeRect(30, 32, width - 60, canvas.height - 64);
    ctx.textBaseline = 'top';
    for (const b of blocks) {
      ctx.fillStyle = b.color; ctx.font = b.font;
      b.lines.forEach((line, index) => ctx.fillText(line, margin, b.top + index * b.leading));
    }
    ctx.fillStyle = '#56674f'; ctx.font = '22px ' + sans;
    ctx.fillText(credits, margin, canvas.height - 85);
    return canvas.toDataURL('image/png');
  }
  function saveCard(title, record, fact, helpers) {
    try {
      const data = cardImage(title, record, fact);
      if (!data) throw Error();
      const link = document.createElement('a');
      link.download = gameTitle + '-' + title.replace(/[\\/:*?"<>|]/g, '') + '-履历卡.png';
      link.href = data; document.body.append(link); link.click(); link.remove();
      helpers.toast('已生成 PNG 履历卡');
    } catch {helpers.toast('这个浏览器无法生成图片，可复制分享文字');}
  }
  async function shareCard(title, record, fact, helpers) {
    const lines = ['《' + gameTitle + '》', '东岭大学社会学系 · ' + title, date(record.term) + ' · ' + record.decision,
      record.outcome.reason, record.outcome.vignette13, fact && (date(fact.term) + ' · ' + fact.text), credits].filter(Boolean);
    const url = document.querySelector('meta[property="og:url"]')?.content || '';
    const message = {title:gameTitle + ' · ' + title, text:lines.join('\n')};
    if (url && /^https?:\/\//.test(url)) message.url = url;
    if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(message))) {
      try {await navigator.share(message);return;}
      catch (err) {if (err?.name === 'AbortError') return;}
    }
    const words = [message.text, message.url].filter(Boolean).join('\n');
    try {await navigator.clipboard.writeText(words);helpers.toast('履历卡文字已复制');}
    catch {
      helpers.openModal('复制这份任期记录', '<label class="hc-copy-label" for="hc-copy">履历卡文字</label>' +
        '<textarea class="hc-copy-text" readonly id="hc-copy">' + escape(words) + '</textarea>');
      document.querySelector('#hc-copy')?.select();
    }
  }
  function showDossier(container, r, live, helpers, back, selected) {
    const requested = selected || r.outcome.id;
    const cover = r.endings.find(e => e.id === requested);
    const title = cover?.title || r.outcome.title;
    const events = timeline(r, requested);
    let shareIndex = events.length - 1;
    const coverSelect = r.endings.length > 1 ? '<label class="hc-cover-picker">封面题词<select data-hc="cover">' +
      r.endings.map(e => '<option value="' + escape(e.id) + '"' + (e.id === requested ? ' selected' : '') +
        '>' + escape(e.title) + '</option>').join('') + '</select></label>' : '';
    const chooseFact = events.length > 1 ? '<label class="hc-cover-picker">分享卡上的往事<select data-hc="fact">' +
      events.map((e, index) => '<option value="' + index + '"' + (index === shareIndex ? ' selected' : '') +
        '>' + date(e.term) + ' · ' + escape(Array.from(e.text).slice(0, 20).join('')) +
        (Array.from(e.text).length > 20 ? '…' : '') + '</option>').join('') + '</select></label>' : '';
    const recent = r.achievements.slice(-3);
    const signed = r.endings.map(e => e.title);
    const next=live?.next, prior=live?.prior;
    const replayOptions=live?'<section class="hc-replay replay13"><h2>同一开局再试</h2>'+
      '<p class="hc-note">'+(live.scenario==='rebuild'?'弱系重建':'常规系务')+' · '+(live.pressure?'高压':'普通')+'任期 · 沿用主任档案和上任任务</p>'+
      (next?'<p><strong>'+(next.unseen?'尚未收藏':'本局未获')+' · '+escape(next.title)+'</strong><br>'+escape(next.gap)+'</p>'+
        '<p>'+escape(next.choice)+'</p>':live.all&&prior?'<p>十二种题词均已收藏。上次第 '+escape(prior.cycle)+' 届排名第 '+escape(prior.rank)+'，总分 '+escape(prior.score)+'。试试同一届能否更进一步。</p>':'')+
      '<div class="hc-actions">'+(next?action('replay-next','换个目标 · '+next.title,true):live.all&&prior?action('replay-best','同开局挑战上次成绩',true):'')+
      action('replay','原样重开',!next&&!live.all)+'<button class="hc-button" type="button" data-main="new">新开局</button></div>'+
      (live.other?'<div class="different13"><span>其他情景 · '+escape(live.other.title)+'</span>'+action('replay-change','切换到弱系重建')+'</div>':'')+'</section>':'';
    const farewell = r.decision === '五届圆满卸任'
      ? '二十五年前，你接过了东岭社会学系的钥匙。今天，轮到你把它交给下一任。'
      : '校方将另聘系主任。交还钥匙前，你可以从这段任期里选一件往事，写进交接卡。';
    container.innerHTML = '<section class="hc-shell hc-dossier"><article class="hc-sheet">' +
      '<div class="hc-letterhead"><span>东岭大学社会学系</span><span>主任交接档案</span></div><header>' +
      '<p class="hc-eyebrow">' + escape(r.decision) + ' · ' + date(r.term) + '</p><h1>' + escape(title) + '</h1>' +
      (r.outcome.vignette13?'<p class="farewell13">'+escape(r.outcome.vignette13)+'</p>':'')+
      '<p class="hc-reason">' + escape(r.outcome.reason) + '</p><p>' + farewell + '</p></header>' +
      (events.length ? '<section class="hc-facts"><h2>任期里发生的事</h2>' + recordsHTML(events) + '</section>' : '') +
      (signed.length > 1 ? '<p class="hc-signatures"><strong>本局题词</strong> ' + signed.map(escape).join('　·　') + '</p>' : '') +
      (recent.length ? '<p class="hc-signatures"><strong>任内成就</strong> ' + recent.map(a => escape(a.title)).join('　·　') + '</p>' : '') +
      '</article><section class="hc-share"><h2>留下这张交接卡</h2><div class="hc-field-row">' +
      coverSelect + chooseFact + '</div><div class="hc-actions">' + action('png', '保存履历卡', true) +
      action('share', '分享文字') + action('review', back ? '返回历届收藏' : '回看这一局') + '</div></section>' +
      replayOptions + '</section>';
    const panel = container.querySelector('.hc-dossier');
    panel.addEventListener('change', e => {
      if (e.target.dataset.hc === 'fact') shareIndex = Number(e.target.value);
      if (e.target.dataset.hc !== 'cover') return;
      if (live) helpers.act('honorCover', {id:e.target.value});
      else showDossier(container, r, null, helpers, back, e.target.value);
    });
    panel.addEventListener('click', e => {
      const button = e.target.closest('button[data-hc]');
      if (!button) return;
      switch (button.dataset.hc) {
      case 'png': saveCard(title, r, events[shareIndex], helpers); break;
      case 'share': shareCard(title, r, events[shareIndex], helpers); break;
      case 'review': if (back) back(); else helpers.review(); break;
      case 'replay-next': if(next)helpers.replay(next.id); break;
      case 'replay-best': if(live?.all&&prior)helpers.replay('',{prior}); break;
      case 'replay-change': if(live?.other)helpers.replay('rebuild'); break;
      case 'replay': helpers.replay(''); break;
      }
    });
  }
  function ending(container, s, v, helpers) {
    const h = v.honors || root.Honors.view(s);
    if (!h.outcome) return mount(container, s, v, helpers);
    remember(s, h);
    const known13=allCareers().flatMap(c=>c.endings.map(x=>x.id));
    const replay13=root.Honors.replayAdvice13(s,h.endings,known13);
    showDossier(container, actualRecord(s, h), {...h,...replay13,pressure:s.v6Difficulty==='pressure'}, helpers, null);
    const cmp=s.honorBook?.compare13, achieved=cmp&&s.assessments.find(a=>a.term===cmp.term);
    if(cmp&&Number.isInteger(cmp.cycle)&&Number.isInteger(cmp.rank)&&Number.isFinite(cmp.score))
      container.querySelector('.hc-sheet header')?.insertAdjacentHTML('beforeend','<p class="compare13">同开局挑战 · 上次第 '+cmp.cycle+' 届第 '+cmp.rank+' 名，'+cmp.score+' 分。'+(achieved?'本次第 '+escape(achieved.rank)+' 名，'+escape(achieved.score)+' 分。':'本次未完成该届评估。')+'</p>');
    const peer=s.assessments.find(a=>a.term===s.term)?.socioReview||SocLegacy.result(s,v);
    container.querySelector('.hc-sheet header')?.insertAdjacentHTML('afterend',SocLegacy.html(peer)+SocLegacy.directionHtml13(s,s.assessments.find(a=>a.term===s.term)));
    if(s.chair8){
      const prof=root.Profile8.normalize(s.chair8);
      const published=s.papers.filter(p=>p.leadId==='f2'&&p.stage==='录用').length;
      const graduates=s.alumni.filter(d=>d.mentorId==='f2').length;
      const age=Math.floor((s.term+80)/2);
      container.querySelector('.hc-sheet header')?.insertAdjacentHTML('afterend',
       '<button class="legacy8" data-main="dossier8">'+root.Profile8.avatar(prof,age)+
       '<span><b>'+escape(prof.name)+'　·　'+escape(prof.field)+' · '+SocPeople.labels[prof.method??0]+'</b><small>40 岁赴任　/　'+age+' 岁交接</small>'+
       '<small>主笔录用 '+published+' 篇　指导博士毕业 '+graduates+' 人</small></span>'+helpers.icon('chevron-right')+'</button>');
    }
  }
  root.HonorsUI = {mount, ending, remember, exportArchive:archiveExport, importArchive:archiveImport};
})(globalThis);

;/* chair module */
(() => {
'use strict';
const routes=[
 ['home','系务总览','layout-dashboard'],['schedule','排班与科研','calendar-days'],['league','师资与引才','briefcase'],['students','博士培养','graduation-cap'],['finance','财务与声望','wallet'],['ranking','评估与学界','trophy']
];
const archivePages=['ranking','scholarTable','yearAwards','history','honors','ending'];
const paths={
 'layout-dashboard':'M3 3h7v7H3z M14 3h7v10h-7z M3 14h7v7H3z M14 17h7v4h-7z',
 'calendar-days':'M3 6h18v15H3z M7 3v6m10-6v6M3 11h18M7 15h2m3 0h2m3 0h1',
 'users':'M15 20v-2c0-3-2-5-6-5s-6 2-6 5v2m15-7c2 .5 3 2 3 5v2 M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0m4-3a3 3 0 0 1 0 6',
 'graduation-cap':'m2 9 10-5 10 5-10 5L2 9zm4 3v5c4 3 8 3 12 0v-5m4-3v7',
 'flask-conical':'M9 3h6m-5 0v6L4 19c-.5 1 0 2 2 2h12c2 0 2.5-1 2-2L14 9V3M7 15h10',
 'wallet':'M3 7l13-4 2 4M3 7h18v14H3z M21 12h-6v5h6m-4-2.5h1',
 'trophy':'M8 3h8v6c0 4-2 6-4 6s-4-2-4-6V3zm0 3H3c0 4 1 6 6 6m7-6h5c0 4-1 6-6 6m-3 3v4m-5 2h10m-8-2h6',
 'archive':'M3 4h18v4H3z M5 8v13h14V8m-10 4h6','book-open':'M12 6C9 3 5 3 2 4v14c4-1 7-1 10 2 3-3 6-3 10-2V4c-3-1-7-1-10 2zm0 0v14',
 'share':'M12 16V3m-5 5 5-5 5 5M5 12v8h14v-8',
 'settings':'M4 7h9m4 0h3M4 17h3m4 0h9 M16 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m-5 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 'cloud-check':'M6 18c-5-1-5-8 0-9 1-6 11-7 13 0 4 0 5 6 2 8m-13-3 3 3 6-6',
 'check':'m4 12 5 5L20 6','check-circle':'M21 11a9 9 0 1 1-5-8m-9 9 3 3 10-10',
 'x':'m6 6 12 12M18 6 6 18','play':'M7 4l13 8-13 8z',
 'inbox':'M4 5h16l2 9v6H2v-6l2-9zm-2 9h6l2 3h4l2-3h6',
 'chevron-right':'m9 5 7 7-7 7','chevron-down':'m5 9 7 7 7-7',
 'book':'M4 4h14v16H5a2 2 0 0 1 0-4h13M4 4v14','file-text':'M5 3h9l5 5v13H5z M14 3v6h5m-11 4h8m-8 4h7',
 'clock':'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0m-9-5v5l3 2',
 'landmark':'M2 8l10-5 10 5H2zm2 12h16M2 22h20M6 10v8m6-8v8m6-8v8',
 'clipboard-list':'M7 5H4v16h16V5h-3m-9-2h8v4H8z M8 12h8m-8 4h6',
 'flag':'M4 21V3c5-3 10 3 16 0v10c-6 3-11-3-16 0','chart':'M4 3v18h17M8 16v-4m5 4V8m5 8V5',
 'mail':'M3 5h18v14H3z M3 6l9 7 9-7','pen':'m4 16-1 5 5-1 13-13-4-4L4 16zm10-10 4 4',
 'briefcase':'M3 7h18v13H3z M8 7V4h8v3m-13 6c5 3 13 3 18 0',
 'info':'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0m-9-1v6m0-10v1','library':'M3 3h4v18H3zm7 0h4v18h-4zm6 2 3-1 4 16-3 1z',
 'plus':'M12 5v14M5 12h14','circle':'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
 'bell':'M5 17c2-3 2-4 2-7a5 5 0 1 1 10 0c0 3 0 4 2 7H5zm5 3c1 1 3 1 4 0'
};
const aliases={calendar:'calendar-days',award:'trophy',school:'landmark',user:'users',coins:'wallet',layers:'archive',folder:'archive',briefcaseBusiness:'briefcase',clipboard:'clipboard-list',file:'file-text',bookOpen:'book-open',banknote:'wallet','book-marked':'book','bar-chart-3':'chart','chart-no-axes-column-increasing':'chart','building-2':'landmark','notebook-pen':'pen',cap:'graduation-cap'};
function icon(n){return '<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[n]||paths[aliases[n]]||paths.circle)+'"/></svg>'}
function esc(t){return String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function tplIcons(container){container.querySelectorAll('i[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon))}
function fmt(n){return Number.isFinite(Number(n))?Number(n).toLocaleString('zh-CN',{maximumFractionDigits:1}):'—'}
const key='socio-chair-career-v1', previousKey='socio-chair-career-v4', legacyKey='socio-chair-career-v2.1', main=document.querySelector('#workspace'),modal=document.querySelector('#modal');
let state, page='home', toastTimer, saveOK=true, previousFocus, resetMission='balanced';
const newSeed=()=>Math.floor(Math.random()*2147483646)+1;
function valid(s){if(!s||typeof s!=='object'||s.version>8||s.game!=='socio-1'||!s.soc?.assets)return false;try{const v=Game.view(s);return Number.isInteger(v.term)&&v.term>=1&&v.term<=50&&Array.isArray(v.faculty)&&Array.isArray(v.students)&&Array.isArray(v.rankings)&&Number.isFinite(v.cash)&&Array.isArray(v.reports)}catch{return false}}
function restore(){
 for(const name of [key]){
   try{
     const raw=localStorage.getItem(name);
     if(!raw)continue;
     const entry=JSON.parse(raw);
     if(entry.format===1&&valid(entry.state))return entry.state;
   }catch{}
 }
 return null;
}
function save(){if(state&&state.mobilityOffice?.year!==Math.ceil(state.term/2))Game.view(state);if(window.HonorsUI)HonorsUI.remember(state);try{localStorage.setItem(key,JSON.stringify({format:1,state}));saveOK=true}catch{saveOK=false}renderSave()}
function renderSave(){document.querySelector('#saved').innerHTML='<span class="saved-label">'+icon(saveOK?'cloud-check':'info')+(saveOK?'本机已存档':'仅本次会话')+'</span>'}
function toast(msg){if(!msg)return;const el=document.querySelector('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2600)}
function openModal(title,html){
 clearTimeout(toastTimer);document.getElementById('toast').classList.remove('show');
 const box=modal.querySelector('.dialog'), body=document.getElementById('modal-body');
 if(modal.hidden)previousFocus=document.activeElement;
 document.getElementById('modal-title').textContent=title;
 body.innerHTML=html;
 decorateInterventions11(body);
 const actions=body.lastElementChild;
 const hasFooter=!!actions?.classList.contains('dialog-actions');
 body.classList.toggle('with-sheet-footer',hasFooter);
 if(hasFooter){
   const content=document.createElement('div');
   content.className='sheet-scroll';
   while(body.firstChild!==actions)content.append(body.firstChild);
   body.prepend(content);
 }
 modal.hidden=false;
 document.body.style.overflow='hidden';
 box.scrollTop=0;body.scrollTop=0;
 box.focus({preventScroll:true});
}
function closeModal(){if(modal.hidden)return;modal.hidden=true;document.body.style.overflow='';if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true})}
function act(type,payload={}){const was11=type==='slot'?state.faculty.find(f=>f.id===payload.id)?.slots[payload.index]:null;const result=Game.act(state,type,payload);if(result.ok){if(type==='slot'&&was11&&was11!==payload.kind)undo7={key:layout7(),restore:[{id:payload.id,index:payload.index,kind:was11}]};if(type==='resetPlan')undo7=null;save();render()}if(type!=='advance'){toast(result.message||(result.ok?'已更新安排':'当前无法执行'))}return result}
function linkButton(id,title,i,current,extra=''){
 return '<button class="navitem '+extra+(current?' active':'')+'" data-route="'+id+'" '+(current?'aria-current="page"':'')+'>'+icon(i)+esc(title)+'</button>';
}
function nav(v){
 const active=archivePages.includes(page)?'ranking':page;
  const mail=document.querySelector('.unread7');
  mail.hidden=!v.office.issue;
  if(!mail.hidden)mail.title='待答复 · '+v.office.issue.title;
  document.querySelector('.topbar').classList.toggle('hasmail7',!mail.hidden);
 document.querySelector('#navbar').innerHTML=routes.map(([id,title,i])=>linkButton(id,title,i,active===id)).join('');
 const quick=[['home','总览','layout-dashboard'],['schedule','排班','calendar-days'],['league','人才','briefcase'],['students','博士','graduation-cap']];
 const inMore=['finance','ranking'].includes(active);
 document.querySelector('#mobilenav').innerHTML=quick.map(([id,title,i])=>linkButton(id,title,i,active===id)).join('')+'<button class="navitem '+(inMore?'active':'')+'" '+(inMore?'aria-current="page"':'')+' data-main="more" aria-haspopup="dialog">'+icon('layers')+'更多</button>';
 const next=document.getElementById('work-advance');
 next.hidden=page==='home';next.setAttribute('aria-label',v.ended?'任期履历':v.cycleTerm===10?'提交五年评估':'核对并结算');
 next.innerHTML=icon(v.ended?'archive':'play')+'<span>'+(v.ended?'任期履历':v.cycleTerm===10?'提交五年评估':'核对并结算')+'</span>';
 document.querySelector('.topbar').classList.toggle('in-workbench',page!=='home');
 const strip=document.querySelector('#subnav');
 strip.hidden=!archivePages.includes(page);
 strip.innerHTML=strip.hidden?'':[['ranking','学科评估'],['scholarTable','学者排名'],['yearAwards','年度人才荣誉'],['history','历届纪要'],['honors','成就与结局'],...(state.ended?[['ending','离任交接']]:[])].map(([id,label])=>'<button class="gp-tab '+(id===page?'on':'')+'" data-route="'+id+'" aria-pressed="'+(id===page)+'">'+label+'</button>').join('');
}
function navigate(id){
 if(id==='research')id='schedule';
 if(id==='people')id='league';
 if(!routes.some(r=>r[0]===id)&&!archivePages.includes(id))return;
 if(id==='ending'&&!state.ended)id='honors';
 if(id==='scholarTable')LeagueUI.focus('ranking');
 if(id==='yearAwards')LeagueUI.focus('honors');
 closeModal();page=id;render();window.scrollTo({top:0,behavior:'instant'});
}

function replay(route='',opts={}){
 if(!state?.ended)return;
 const source=state,seed=source.seed,mode=source.mode;
 const changing=route==='rebuild'&&source.v6Scenario!=='rebuild';
 const options={profile:source.chair8,scenario:changing?'rebuild':source.v6Scenario,difficulty:source.v6Difficulty,jointTraining:source.jointTraining};
 function restart(){
   if(state!==source||!source.ended)return;
   const previous=source.honorBook||{},oldPin=previous.openingAim13??previous.pinned,aim=route||oldPin;
   const next=Game.create(seed,mode,options);
   if(aim&&(aim!=='rebuild'||next.v6Scenario==='rebuild'))Game.act(next,'honorPin',{id:aim});
   if(opts.prior)next.honorBook.compare13={...opts.prior};
   HonorsUI.remember(source);undo7=null;state=next;
   save();navigate('home');toast('上一任履历已收藏。'+(changing?'从弱系重建开始。':'系办钥匙又交到你手里了。'));
 }
 if(!changing)return restart();
 // Show the actual differences for the chosen task (including extra teaching funds).
 const money=mode==='teaching'?13:9;
 openModal('切换到弱系重建？','<p>题词《这次从榜单上面找》需要在弱系重建情景下获得。切换后将开始新任期，原履历保留。</p>'+
   '<section class="shift13"><div>接任排名<b>第 13 名 → 第 18 名</b></div><div>开局经费<b>'+money+' → '+(money-3)+'</b></div><div>学系声望<b>44 → 36</b></div></section>'+
   '<p>保留主任资料、开局种子、上任任务和原难度。第四、五届均需进入前八名。</p>'+
   '<div class="dialog-actions"><button class="btn" data-main="close">返回交接卡</button><button class="btn btn-primary" id="switchScenario13">确认切换并接任</button></div>');
 document.getElementById('switchScenario13').addEventListener('click',restart,{once:true});
}
const helpers={decorateInterventions11,retention11,reliefText11,act,canUndo11,navigate,openModal,closeModal,refresh:()=>render(),icon,esc,state:()=>state,view:()=>Game.view(state),toast,persist:save,replay,review:()=>navigate('history')};
function more(){
 const v=Game.view(state);
 const upcoming=v.season==='秋季'?['students','本届基础课','book-open','courses']:['students','春季求职季','graduation-cap','market'];
 const escRoute=([id,label,i,focus])=>'<button class="desk-link" data-route="'+id+'"'+(focus?' data-focus="'+focus+'"':'')+'>'+icon(i)+label+'</button>';
 const tools=[...(state.chair8?[['dossier8','我的档案','user']]:[]),['settings','存档设置','settings'],['share','分享试玩','share'],['guide','玩法手册','book-open']];
 const links=[['research','研究项目','file-text','paper'],upcoming,['finance','财务与声望','wallet'],['ranking','学科评估','landmark'],['honors','成就与结局','trophy'],['history','学期纪要','archive']];
 openModal('更多工作台','<div class="desk-links">'+links.map(escRoute).join('')+'</div><div class="desk-tools">'+tools.map(([id,label,i])=>'<button class="desk-link" data-main="'+id+'">'+icon(i)+label+'</button>').join('')+'</div><p class="desk-meta">'+icon(saveOK?'cloud-check':'info')+(saveOK?'本机已存档':'进度仅在本次会话中')+' · 作者：yizhou_demog · 仅供娱乐</p>');
}
function admissionsAvailable(v){return !v.ended&&v.admissionOpen&&!v.finance.frozen&&v.cash>=1&&v.students.length<22&&v.admissionSeats.remaining>0&&v.applicants.some(a=>a.status==='open')}

// Rehearse on cloned schedules so simply comparing the options uses no time, money or random draws.
const labels7={teach:'教学',research:'科研',mentor:'指导'};
const delta7=x=>Math.round(x*10)===0?'0':(x>0?'+':'−')+fmt(Math.abs(x));
const clone7=x=>JSON.parse(JSON.stringify(x));
function plan7(v,kind){
 const sim=clone7(state),changes=[];
 const count=(f,k)=>f.slots.filter(x=>x===k).length;
 const steps=kind==='teach'?Math.min(4,Math.ceil(v.waitlist/24)):2;
 let spare=Math.max(0,Math.floor((v.capacity-v.undergrads)/24));
 for(let pass=0;pass<steps;pass++){
  const candidates=[];
  for(const f of sim.faculty){
   const old=v.faculty.find(x=>x.id===f.id);
   const students=v.students.filter(d=>d.mentorId===f.id);
   const papers=v.papers.filter(p=>p.leadId===f.id&&['工作论文','返修'].includes(p.stage));
   const revising=papers.some(p=>p.stage==='返修');
   if(changes.some(x=>x.id===f.id))continue;
   if(kind==='mentor'&&(!students.length||count(f,kind)>=Math.min(2,students.length)))continue;
   if(kind==='research'&&(!papers.length||count(f,kind)>=2))continue;
   if(kind==='teach'&&count(f,kind)>=2)continue;
   f.slots.forEach((k,i)=>{
    if(k===kind||!labels7[k]||old.lockedSlots.includes(i))return;
    if(k==='teach'&&!spare)return;
    if(k==='research'&&(revising||papers.some(p=>p.assisted===v.term)))return;
    if(k==='mentor'&&students.length&&count(f,k)===1&&students.some(d=>d.stage==='求职'))return;
    const loss=k==='teach'?18:k==='research'?(papers.length?count(f,k)>1?17:40:5):!students.length?0:count(f,k)>1?20:43;
    const gain=kind==='research'?(revising?39:0)+(count(f,kind)===0?26:0):kind==='mentor'?(count(f,kind)===0?25:0)+students.length*3:0;
    const score=f.skill[['teach','research','mentor'].indexOf(kind)]+gain-loss;
    candidates.push({id:f.id,index:i,name:f.name,from:k,kind,score});
   });
  }
  const a=candidates.sort((a,b)=>b.score-a.score)[0];
  if(!a||!Game.act(sim,'slot',a).ok)break;
  if(a.from==='teach')spare--;
  changes.push(a);
 }
 const after=changes.length?Game.view(sim):v;
 const risk=Panels.scheduleRisk11(state,v,after).join('，');
 return {kind,changes,after,risk};
}
let drafts7=[],undo7=null;
function canUndo11(v){
 return !!undo7&&!v.ended&&undo7.key===layout7()&&undo7.restore.every(a=>{
   const f=v.faculty.find(x=>x.id===a.id);
   return f&&!f.lockedSlots.includes(a.index);
 });
}
function askSchedule11(risk,action,details){
 const attrs=Object.entries(details).map(([key,value])=>' data-'+key+'="'+esc(value)+'"').join('');
 const back=action==='addClass8'||details.from==='class'?'class8':'planner7';
 openModal('确认排班影响','<p class="notice">'+esc(risk)+'。</p><p>这份课表会沿用至改回，结算前可以撤销。</p><div class="dialog-actions"><button class="btn" data-main="'+back+'">返回比较</button><button class="btn btn-primary" data-main="'+action+'" data-confirm11="yes"'+attrs+'>仍然调整</button></div>');
}
const layout7=()=>JSON.stringify([state.seed,state.term,state.faculty.map(f=>[f.id,f.slots])]);
function planner7(){
 const v=Game.view(state);if(v.ended)return;
 drafts7=['teach','research','mentor'].map(k=>plan7(v,k));
 const preview=drafts7.map(({kind,changes,after,risk},i)=>{
  const note=changes.map(x=>esc(x.name)+' · 第 '+(x.index+1)+' 格'+labels7[x.from]+' → '+labels7[kind]).join('<br>');
  const diff=(k,u='')=>v[k]===after[k]?fmt(v[k])+u:fmt(v[k])+' → <b>'+fmt(after[k])+u+'</b>';
  return '<article class="draft7"><div><strong>'+['补足课位','推进论文','加强指导'][i]+'</strong>'+
   (changes.length?'<button class="btn btn-small" data-main="try7" data-idx="'+i+'">应用方案</button>':'')+'</div>'+
   (changes.length?'<p>'+note+'</p><small>候补 '+diff('waitlist',' 人')+'　经费 '+diff('cash')+'　本科教学分 '+diff('teachingScore')+'<br>科研 '+diff('researchSlots',' 格')+'　指导 '+diff('mentorSlots',' 格')+'</small>'+(risk?'<p class="danger">'+esc(risk)+'。</p>':''):'<p class="muted">'+(!i&&!v.waitlist?'现有课位足够。':'没有符合条件的可调时间格，可手动微调。')+'</p>')+'</article>';
 }).join('');
 openModal('试排课表','<p class="fine7">保留合同锁定格与返修主笔的科研时间，优先调动空闲时段。课表沿用至改回。应用方案不花经费，也不消耗主任介入次数。</p>'+preview+'<div class="dialog-actions">'+
 (canUndo11(v)?'<button class="btn" data-main="undo7">撤销上次排班</button>':'')+'<button class="btn btn-primary" data-route="schedule" data-focus="staff">手动排班</button></div>');
}
function try7(index,confirmed=false){
 const plan=drafts7[index];if(!plan||state.ended)return;
 if(!confirmed&&plan.risk)return askSchedule11(plan.risk,'try7',{idx:index,from:drafts7.length===1?'class':'planner'});
 const restore=[],s=clone7(state);
 for(const item of plan.changes){
  const from=s.faculty.find(f=>f.id===item.id)?.slots[item.index];
  if(item.from!==from||!Game.act(s,'slot',item).ok)return planner7();
  restore.push({id:item.id,index:item.index,kind:from});
 }
 state=s;undo7={key:layout7(),restore};save();closeModal();render();toast('已调整 '+restore.length+' 格时间，可撤销上次排班。');
}
function undoPlan7(){
 if(!canUndo11(Game.view(state))){undo7=null;closeModal();render();return toast('排班条件已变化，请手动调整。');}
 const s=clone7(state);
 for(const a of undo7.restore)if(!Game.act(s,'slot',a).ok){undo7=null;closeModal();render();return toast('已有新的锁定安排，请手动调整。');}
 const n=undo7.restore.length;
 state=s;undo7=null;save();closeModal();render();toast('已撤销上次排班，共 '+n+' 格。');
}
function challenge7(v){return state.challenges?.find(c=>c.cycle===v.cycle)}
function opponent7(v){
 return v.rankings.find(r=>r.id===challenge7(v)?.id)||v.rankings.filter(r=>!r.self&&(v.ended||v.cycleTerm>2||r.rank<=Math.max(v.rank-1,3))).sort((a,b)=>Math.abs(a.raw-v.score)-Math.abs(b.raw-v.score))[0];
}
function openRace7(id){
 const v=Game.view(state), c=challenge7(v);
 const r=v.rankings.find(x=>x.id===id&&!x.self)||opponent7(v);
 const ok=Game.invite(state,r.id);
 const over=v.ended||v.cycleTerm>2;
 const comparison=[['quality','代表作'],['phd','博士发展'],['teaching','本科教学'],['influence','学术影响'],['heritage','学术传承'],['service','社会贡献']].map(([k,n])=>'<tr><td>'+n+'</td><td>'+fmt(v[k])+'</td><td>'+fmt(r[k])+'</td><td>'+delta7(v[k]-r[k])+'</td></tr>').join('');
 const recent=state.challenges?.filter(x=>x.closed).map(x=>'<p>第 '+x.cycle+' 轮 · '+esc(x.outcome)+'</p>').join('');
 openModal('校际挑战','<p class="fine7">每轮前两学期可选一所排在东岭前面或位列前三的院系。五年评估时，东岭名次必须更高。签下目标后本轮不可更改。</p>'+
  '<label class="rselect7">选择院系<select id="opponent7">'+v.rankings.filter(x=>!x.self).map(x=>'<option value="'+esc(x.id)+'" '+(x.id===r.id?'selected':'')+'>第 '+x.rank+' 名 · '+esc(x.name)+' · '+fmt(x.score)+' 分</option>').join('')+'</select></label>'+
  '<p><b>'+esc(r.strategy)+'</b>　'+esc(r.move)+(r.delta!=null?'，上期总分变化 '+delta7(r.delta):'')+'</p>'+
  '<table class="duel7"><thead><tr><th>评估项</th><th>东岭</th><th>'+esc(r.name)+'</th><th>分差</th></tr></thead><tbody>'+comparison+'<tr><td>总分</td><td>'+fmt(v.score)+'</td><td>'+fmt(r.score)+'</td><td>'+delta7(v.score-r.score)+'</td></tr></tbody></table>'+
  '<p class="notice">'+(c?(c.closed?esc(c.outcome):'本轮已挑战'+esc(c.name)+'。胜出可获经费 +'+c.bonus+'、声望 +'+c.prestige+'，否则声望 −1。'):v.ended?'本段任期已结束。':over?'本轮报名已结束，可在下一轮前两个学期签订目标。':ok.bonus?'胜出可获经费 +'+ok.bonus+'、声望 +'+ok.prestige+'。落后或并列则声望 −1。评估续任与财务审查独立进行。':'这所院系的名次未达挑战要求，请另选一所。')+'</p>'+
  (recent?'<details><summary>往届挑战</summary>'+recent+'</details>':'')+
  '<div class="dialog-actions"><button class="btn" data-route="ranking">全部排名</button>'+
  (ok.bonus?'<button class="btn btn-primary" data-main="raceSign7" data-id="'+esc(r.id)+'">确认挑战'+esc(r.name)+'</button>':'<button class="btn btn-primary" data-main="close">返回</button>')+'</div>');
}
function letters7(){
 const v=Game.view(state),o=v.office;
 const letters=[...o.history].reverse().map(x=>'<details class="letter7"><summary>'+esc(Game.date(x.term))+' · '+(x.story8?esc(x.person)+' · ':'')+esc(x.title)+'</summary>'+(x.body?'<p>'+esc(x.body)+'</p>':'')+'<p class="fine7">'+esc(x.summary)+'</p></details>').join('');
 openModal('系办信箱',(o.issue?'<button class="office-choice" data-main="office"><strong>待答复 · '+esc(o.issue.title)+'</strong><span>'+esc(o.issue.person)+' · 本学期截止</span></button>':'')+
  o.pending.map(x=>'<p class="notice">等待回信 · '+esc(x.title)+'<br>'+esc(x.detail)+'</p>').join('')+
  former8(v)+(letters||'<p>信箱里还没有办结的来信。挖角函、捐赠意向和校园来信都会在这里归档。</p>')+
  '<div class="dialog-actions"><button class="btn" data-route="history">历届纪要</button><button class="btn btn-primary" data-main="close">关闭</button></div>');
}
function twist7(v){
 if(v.ended)return v.won?'五届任满。系办想请你回来，给新主任开个会。':'交接清单的第一项，是把名字从工作群里改回来。';
 if(v.term===1)return state.v6Scenario==='rebuild'?'接手时排第 18 名。前任说，进步空间是他留给你的。':'前任留下了一把钥匙，还有一篇本学期到期的返修稿。';
 if(v.term%10===0)return '五年一度的评估到了。所有人都开始怀念去年的统计口径。';
 if(v.finance.frozen)return '财务处说他们一直支持你。垫付通知就在附件里。';
 if(v.rank===1&&v.term%5===0)return '校长刚发来祝贺。明年的考核标准也一起发来了。';
 const jokes=[
 '新学期的第一场会，议题是如何给老师们留出整块时间。',
 '有篇稿子终于有了新进展。编辑把状态改成了另一种蓝色。',
 '招聘委员会一致同意，要找一位跟大家都不一样的自己。',
 '本学期实行无纸化办公。申请表请双面打印，一式三份。',
 '审稿人二号只提了一个小问题。他想换个研究问题。',
 '评估办说排名仅供参考。拨款时主要参考这个。',
 '系里决定精简工作群。新建的协调群正在等你通过。',
 '统计显示，参加时间管理讲座的老师都没空填反馈表。',
 '图书馆订不起那本期刊了。好消息是，全系还在免费为它审稿。',
 '报告厅掌声雷动。主持人刚刚宣布，提问环节取消。',
 '为了提高匿名评审质量，学院请大家实名评价匿名评审。',
 '毕业生发来喜讯，终于有了可以报销求职差旅费的工作。',
 '“原则上可以”的意思，取决于下一封邮件抄送给谁。',
 '这次只返修了两页。其余四十页是给审稿人的回信。',
 '年轻老师们争取到了弹性工作制。周日几点上班，自己定。',
 '会上大家都赞成长期主义，前提是年底能看到效果。',
 '学术自由日定在周四。请提前两周预约自由时段。',
 '答辩委员会达成了共识，题目里的冒号可以保留。',
 '教务处说小班课很成功，建议把两个小班合并推广。',
 '一位同事刚实现了收支平衡，版面费恰好花完了论文奖金。',
 '学校征集原创口号。模板已经发到邮箱。',
 '新来的访问学者问这里几时下班。办公室里安静了一会儿。',
 '博士生终于找到了显著的异质性，主要存在于三位评委之间。',
 '本周的因果推断讲座因故取消。原因尚未识别。'
 ];
 return jokes[(v.term-2+(Number(state.seed)||0)%jokes.length+jokes.length)%jokes.length]||jokes[0];
}

function line7(action,ico,tone,title,desc,tag='',person=''){
 return '<button class="row7" '+action+'><span class="mark7 '+tone+'">'+(person||icon(ico))+'</span><span class="copy7"><b>'+esc(title)+(tag?'<small class="tag7 '+tone+'">'+esc(tag)+'</small>':'')+'</b><span>'+esc(desc)+'</span></span>'+icon('chevron-right')+'</button>';
}
function route7(page,focus=''){return 'data-route="'+esc(page)+'" data-focus="'+esc(focus)+'"'}
function m7(iconName,heading,number,unit,note,tone,where,grade=''){
 return '<button class="stat7" '+where+'><span class="mark7 '+tone+'">'+icon(iconName)+'</span><span class="cap7">'+heading+'</span><span class="value7">'+fmt(number)+'<small>'+unit+'</small>'+(grade?'<strong>'+esc(grade)+'</strong>':'')+'</span><span class="note7">'+esc(note)+'</span>'+icon('chevron-right')+'</button>';
}
function heading7(ico,title,action,label){
 return '<header class="heading7"><h2>'+icon(ico)+esc(title)+'</h2>'+(action?'<button class="link7" '+action+'>'+esc(label)+icon('chevron-right')+'</button>':label||'')+'</header>';
}

function adviceButton12(action,r,text,primary=false){
  return '<button type="button" class="btn'+(primary?' btn-primary':'')+'" data-r12="'+action+'" data-id="'+esc(r.id)+'" data-target="'+esc(r.target)+'">'+esc(text)+'</button>';
}
function arrival12(r){
  if(r.handover)return '主笔将离任，交接后重算';
  if(r.at==null)return r.slots?'按现排班难以及时返修':'主笔暂无科研时间';
  return '审稿顺利时最快第 '+r.at+' 学期录用'+(!r.valid?' · 超出任期':(r.within?'':' · 跨届项目')+' · 第 '+Math.ceil(r.at/10)+' 届');
}
function revisionSummary13(s,p,short=false){
  const z=p.rev13;
  if(!z)return '';
  const live=p.stage==='返修',draft=p.stage==='工作论文'||!!p.current||p.stage==null;
  const limit=z.limit14??50,ending=limit===50;
  const clipped=z.deadline!=null&&z.deadline>limit;
  const span=live&&clipped?(ending?'任内还剩 ':'交接前还剩 ')+Math.max(0,limit-s.term+1)+' 学期':(live?'返修还剩 ':'返修窗口 ')+z.span+' 学期';
  if(!z.slots)return '主笔暂无科研时间。先调整排班，助理无法单独推进稿件。';
  if(clipped&&z.first!=null&&z.first>limit)return ending?'返修窗口在任期结束后，赶不上本届评估。':'主笔会在返修前离任，交接后需重算。';
  if(clipped&&z.inTerm14<95){
    const budget=s.cash-(s.reserved||0)-(s.lecturer?(s.discount?4:6):0);
    const horizon=ending?'任期内':'交接前';
    const hint=live?'本期配助理':'若获返修，首期配助理';
    const prefix=horizon+'预计 '+z.start+' → '+z.inTerm14+'，距交回线差 '+(95-z.inTerm14)+' 点。';
    if(!z.paid&&z.helpAt!=null&&z.helpAt<=limit){
      return prefix+(live&&budget<2?'当前经费不足 2。':hint+'可在'+horizon+'交回，仍须终审。');
    }
    return prefix+(ending?(z.paid?'已配助理，仍需增加科研时间。':hint+'仍赶不上，请调整排班。'):'请提前安排交接。');
  }
  const n=span+' · '+z.start+' → '+z.end;
  if(!z.late)return n+(z.handover?'，交接后需重算。':'，达到交回线 95。');
  const help=[];
  if(z.handover)return n+'，距 95 差 '+z.missing+' 点。交接后需按新主笔的排班重算。';
  if(!short&&Research12.extra(s,p.id,p.target))help.push('改排 1 格科研可交回');
  if(z.paid)help.push('本期已配助理');
  else if(z.first!=null&&z.first<=50){
    const liveCash=s.cash-(s.reserved||0)-(s.lecturer?(s.discount?4:6):0);
    const prompt=live?'本期配助理':'若获返修，配 1 期助理';
    if(live&&liveCash<2)help.push('当前经费不足 2');
    else if(z.helpEnd<95)help.push(prompt+'仍差 '+(95-z.helpEnd)+' 点');
    else if(z.helpAt!=null&&z.helpAt<=50)help.push(prompt+'可达 '+z.helpEnd);
  }
  return n+'，距 95 差 '+z.missing+' 点。'+(help.length?help.join('，')+'。':draft?'可比较其他去向。':'请核查主笔排班。');
}
window.revisionSummary13=revisionSummary13;
function benefit12(s,r,short=false){
  if(r.target==='report')return s.term<=10?'提升社会贡献与本土影响，不计首届国际期刊':'提升社会贡献与本土影响，不计国际期刊';
  if(r.target==='book')return '可作代表作，提升社会贡献'+(short?'':'，不计国际期刊');
  const base=r.target==='top'?'学系声望与主笔科研各 +2（上限 100）':r.target==='quick'?'外审退稿风险较低，质量上限 64':'质量上限高于快刊，审稿快于顶刊';
  if(s.term<=10)return base+(r.intl?(r.valid&&r.at<=10?'，可计首届国际期刊':r.at==null?'，按现排班暂不能计入首届':'，赶不上首届考核'):'，本土深耕不计国际期刊');
  return base+(short?'':r.intl?'，计国际期刊':'，本土深耕不计国际期刊');
}
function adviceStrip12(s,r,home){
  const title=home?'<button type="button" class="r12-title" '+route7('schedule','paper:'+r.id)+'>'+esc(r.author)+'《'+esc(r.title)+'》</button>':'';
  if(r.retry13&&!home)return '<div class="r12-plain r13-retrystrip"><span>上期返修逾期</span>'+adviceButton12('compare',r,'比较五种去向')+adviceButton12('skip',r,'略过')+'</div>';
  if(r.retry13)return '<aside class="r12-advice retry13'+(home?' section-card r12-home':'')+'"><div class="r12-copy">'+
    '<div class="r12-first"><strong>上期返修逾期 · 重投前核对</strong>'+title+'</div>'+
    '<p>'+esc(revisionSummary13(s,r))+'</p></div><div class="r12-actions">'+
    '<button type="button" class="btn btn-primary" '+route7('schedule','faculty:'+r.leadId)+'>试排科研</button>'+
    adviceButton12('compare',r,'比较五种去向')+adviceButton12('skip',r,'略过')+'</div></aside>';
  return '<aside class="r12-advice'+(home?' section-card r12-home':'')+'"><div class="r12-copy">'+
   '<div class="r12-first"><strong>新稿建议 · '+esc(r.label)+'</strong>'+title+'</div>'+
   '<p>'+esc(r.reason)+'。'+esc(benefit12(s,r,true))+'。</p>'+
   '<small>'+esc(arrival12(r))+' · 质量 '+r.low+'–'+r.high+' · 外审退稿 '+r.reject+'%</small></div>'+
   '<div class="r12-actions">'+adviceButton12('adopt',r,'采纳建议',true)+adviceButton12('compare',r,'比较五种去向')+adviceButton12('skip',r,'略过')+adviceButton12('mute',r,'暂停此类 2 学期')+'</div></aside>';
}
function researchHome12(v){
  if(v.ended)return '';
  const r=Research12.suggest(state);
  return r?adviceStrip12(state,r,true):'';
}
window.researchCard12=function(s,p){
  if(s.prologue8||s.ended)return '';
  const r=Research12.suggest(s);
  if(r&&r.id===p.id)return adviceStrip12(s,r,false);
  return '<div class="r12-plain">'+adviceButton12('compare',p,'比较五种去向')+'</div>';
};
function compareRoutes12(id,plan=''){
  const list=Research12.compare(state,id),rec=Research12.suggest(state);
  if(!list.length)return toast('当前项目不能改投。');
  const first=list[0];
  // Keep the current and recommended alternatives together above the fold.
  const priority=r=>plan&&r.target===plan?-1:r.current?0:rec?.id===r.id&&rec.target===r.target?1:2;
  const rows=list.sort((a,b)=>priority(a)-priority(b)).map(r=>{
    const proposed=!rec?.retry13&&rec?.id===r.id&&rec.target===r.target;
    const aligned=!!plan&&r.target===plan;
    const label=aligned?'本届目标 · ':proposed?'建议 · ':'';
    const action=r.current?'<span class="r12-current">当前目标</span>':adviceButton12(proposed?'adopt':'choose',r,proposed?'采纳建议':'改投',proposed);
    return '<section class="r12-row'+(aligned?' r13-plan':proposed?' r12-rec':'')+'"><div><b>'+label+esc(r.label)+'</b><span class="r12-name">《'+esc(r.journal)+'》</span>'+
      '<p class="r13-projection'+(r.rev13?.late?' warn13':'')+'">'+esc(revisionSummary13(state,r,true))+'</p>'+
      '<p class="r12-time'+(!r.valid||r.handover?' warn13':'')+'">'+esc((r.at==null&&!r.handover?'':arrival12(r)+' · ')+'质量 '+r.low+'–'+r.high)+'</p>'+
      '<p><span>进度 +'+r.gain+'</span> · <span>外审 '+r.review+' 学期</span> · <span>外审退稿 '+r.reject+'%</span> · <span>终审退稿 '+r.final+'%</span></p>'+
      '<p>'+esc(benefit12(state,r)+comparison13(r))+'。</p></div>'+action+'</section>';
  }).join('');
  openModal('比较五种去向','<div class="r12-comparison"><strong>'+esc(first.author)+'《'+esc(first.title)+'》</strong>'+
    '<p>按现有排班、合著分工和导学共研估算。助理只在付费当期生效。交回仍须终审，投稿后锁定目标。'+(list.some(r=>r.rev13?.coordinated14)?'跨方法与双向对话同时生效，第 11 学期起的返修按 80% 计算。':'')+'</p>'+
    '<p class="r13-floor">本届第三席 '+fmt(third13())+' 分'+(seats13().length<3?'（空席）':'')+'。下列贡献按当前三席试算，仅计代表作一项。</p>'+
    rows+'</div><div class="dialog-actions"><button type="button" class="btn" '+route7('schedule','paper:'+id)+'>查看项目</button><button type="button" class="btn btn-primary" data-main="close">返回</button></div>');
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-r12]');
  if(!b||!b.isConnected||!state||state.ended)return;
  const {id,target,r12}=b.dataset;
  if(r12==='compare')return compareRoutes12(id,b.dataset.plan13||'');
  if(r12==='skip'||r12==='mute')return act(r12==='skip'?'skipAdvice12':'muteAdvice13',{id,target});
  if(r12==='assist'){
    const due=revisions11(Game.view(state)).find(x=>x.p.id===id);
    if(!due?.risk||!due.canAssist||due.afterAssist<95){render();return toast('稿件安排已更新，请重新核对。')}
    return act('assist',{id});
  }
  if(r12==='adopt'){
    const rec=Research12.suggest(state);
    if(!rec||rec.retry13||rec.id!==id||rec.target!==target){closeModal();render();return toast('排班或办系方向已更新，请重新查看建议。')}
  }
  if(r12==='choose'||r12==='adopt'){
    closeModal();
    act('journal',{id,target});
  }
});
// The five-year brief lives in the existing assessment, desk and archive.
const themes12=['','接过钥匙','建好梯队','形成特色','守住优势','留下传承'];
function goalRow12(v){
  if(v.ended||v.cycle<2)return '';
  const g=Plans12.active(state),status=Plans12.status(state);
  if(status!=='active'&&status!=='open')return '';
  return '<button type="button" class="goal11 goal12'+(g?.done?' achieved12':'')+'" data-main="goals12"><b>'+icon(g?.done?'check-circle':'flag')+
    (g?esc(g.title):'第 '+v.cycle+' 届 · '+themes12[v.cycle])+'</b><span>'+(g?(g.done?'已达成 · ':'')+g.progress+' / '+g.total:'选一个五年目标')+icon('chevron-right')+'</span></button>';
}
function goalAction12(g,step){
  if(g.done)return '<button class="text-btn" data-route="history">查看历届纪要 '+icon('chevron-right')+'</button>';
  let attr,txt;
  if(g.kind==='survey'){attr='data-soc="assets" data-wave13="1"';txt='查看追踪调查'}
  else if(g.kind==='teaching'){attr=route7('schedule','teaching');txt='查看课位安排'}
  else if(g.kind==='career'){
    const market=Careers.view(state).market.find(x=>x.id===step?.targetId);
    const st=market||state.students.find(x=>x.id===step?.targetId);
    attr=route7('students',st?(market?'market:':'current:')+st.id:'current');
    txt=market?'查看'+st.name+'的求职准备':st?'查看'+st.name+'的档案':'查看博士培养';
  }else if(step?.pending){attr=route7('ranking');txt='查看本届评估'}
  else{
    const p=state.papers.find(p=>p.id===step?.targetId&&p.stage!=='录用');
    const kind=g.kind==='bookTop'?'book':g.kind;
    if(p?.stage==='工作论文'){
      attr='data-r12="compare" data-id="'+esc(p.id)+'" data-plan13="'+esc(kind)+'"';
      txt='比较去向 · '+(kind==='book'?'学术专著':'研究报告');
    }else{attr=route7('schedule',p?'paper:'+p.id:'paper');txt=p?.leadName?'查看'+p.leadName+'的项目':'查看研究项目'}
  }
  return '<button type="button" class="text-btn" '+attr+'>'+esc(txt)+icon('chevron-right')+'</button>';
}
function goalRecord12(g,live=false){
  const hits=g.evidence||[],frozen=g.closedAt&&g.closedAt<g.cycle*10;
  const step=live?Plans12.next(state,g):null,note=live?null:Plans12.followup(state,g);
  return '<article class="result12'+(g.done?' met12':'')+'"><div class="row12"><b>第 '+g.cycle+' 届 · '+esc(g.title)+'</b><strong>'+esc(g.done?'已达成':live?'进行中':frozen?'提前离任':'未达成')+'　'+g.progress+' / '+g.total+'</strong></div>'+
    '<p>'+esc(g.condition)+'。'+(live?'第 '+g.cycle*10+' 学期结算时封存。':'')+'</p>'+
    (hits.length?'<ul>'+hits.map(x=>'<li>'+(x.term?esc(Game.date(x.term))+' · ':'')+esc(x.text)+'</li>').join('')+'</ul>':'')+
    (step?.reason?'<p class="step13">'+esc(step.reason)+'</p>':'')+
    (note?'<p class="postscript13"><b>第 '+note.term+' 学期续记</b>　'+esc(note.text)+'</p>':'')+
    (live?'<div class="row12"><small>第 '+g.chosenAt+' 学期选定 · 不影响续任</small>'+goalAction12(g,step)+'</div>':'')+'</article>';
}
function choiceBox12(candidate=''){
  const status=Plans12.status(state),c=Math.ceil(state.term/10),g=Plans12.active(state);
  if(g)return goalRecord12(g,true);
  if(status==='skipped')return '<p class="skip12">'+icon('check')+'第 '+c+' 届不另设目标。'+(c<5?'下次续任时可重新选择。':'')+'</p>';
  if(status!=='open')return '<p class="skip12">这学期没有合适的五年目标，可照常办系。</p>';
  const regular=Plans12.choices(state),hard=Plans12.challenge(state);
  const advanced=hard&&(candidate==='advanced13'||candidate===hard.kind||!regular.length);
  const list=advanced?[hard,...regular.filter(g=>!(hard.kind==='bookTop'&&(g.kind==='book'||g.targetId===hard.targetId))).slice(0,2)]:regular,pick=list.find(x=>x.kind===candidate);
  const intro='<div class="heading12">'+icon('flag')+'<b>第 '+c+' 届 · '+themes12[c]+'</b><small>第 '+(c*10-9)+'–'+(c*10)+' 学期</small></div>';
  if(candidate==='skip'||pick){
    return intro+'<div class="verify12"><b>'+(pick?esc(pick.title):'本届不另设目标')+'</b><p>'+(pick?esc(pick.condition)+'。'+esc(pick.reason)+'选定后不再更换，仍需自行安排。':'确定后本届不再提示，也不能补选。只想晚些决定，可以直接关闭窗口。')+'</p>'+
      '<div class="row12"><button class="btn" data-main="pick12" data-kind="">重新选择</button><button class="btn btn-primary" data-main="choose12" data-kind="'+esc(candidate)+'">'+(pick?'确定目标':'确认跳过')+'</button></div></div>';
  }
  return intro+'<p>这五年，最想做成哪件事？任选一项，只记进度，不影响经费和续任。</p><div class="choices12">'+list.map(g=>
    '<button type="button" data-main="pick12" data-kind="'+esc(g.kind)+'"><span><b>'+(g===hard?'进阶 · ':'')+esc(g.title)+(g.progress?' · '+g.progress+'/'+g.total:'')+'</b><strong>'+esc(g.condition)+'</strong><small>'+esc(g.reason)+'</small></span>'+icon('chevron-right')+'</button>').join('')+'</div>'+
    (hard&&regular.length?'<button type="button" class="advanced13" data-main="pick12" data-kind="'+(advanced?'':'advanced13')+'" aria-expanded="'+(advanced?'true':'false')+'">'+(advanced?'收起进阶挑战，查看常规目标':'连续两届达成 · 展开一项进阶挑战')+icon('chevron-down')+'</button>':'')+
    '<div class="row12"><small>现在关闭，仍可在总览的「学科评估」中选。可选项随进度更新。</small><button class="text-btn" data-main="pick12" data-kind="skip">本届跳过</button></div>';
}
function goalChooser12(){
  return '<section class="planner12" aria-label="五年目标" tabindex="-1">'+choiceBox12()+'</section>';
}
function openGoal12(){
  openModal('五年目标',goalChooser12()+'<div class="dialog-actions"><button class="btn btn-primary" data-main="close">返回系务</button></div>');
}
function handleGoal12(btn){
  const box=modal.querySelector('.planner12');
  if(!box)return;
  const op=btn.dataset.main,kind=btn.dataset.kind||'';
  if(op==='choose12'){
    const r=Plans12.choose(state,kind);
    if(!r.ok)toast(r.message);
    else {save();render()}
    const jump=modal.querySelector('.jump12');
    if(jump)jump.remove();
  }
  if(op!=='jump12')box.innerHTML=choiceBox12(op==='pick12'?kind:'');
  box.focus({preventScroll:true});const area=box.closest('.sheet-scroll');
  box.scrollIntoView({block:area&&box.offsetHeight>area.clientHeight?'start':'nearest',behavior:'instant'});
}
function goalLog12(){
  const closed=Plans12.history(state).reverse(),active=Plans12.active(state);
  if(!closed.length&&!active)return '';
  return '<section class="section-card book12"><h3>'+icon('book-open')+'五年目标</h3>'+(active?goalRecord12(active,true):'')+
    closed.map(g=>goalRecord12(g)).join('')+'</section>';
}
function memory12(rep){
  const note=rep?.echo12;
  return note?'<section class="memory12"><b>'+icon('pen')+esc(note.title)+'</b><p>'+esc(note.text)+'</p></section>':'';
}
function sealedPlan12(g){
  const status=g.done?'已达成':g.closedAt<g.cycle*10?'提前离任':'未达成';
  const items=(g.evidence||[]).map(x=>'<li>'+(x.term?esc(Game.date(x.term))+' · ':'')+esc(x.text)+'</li>').join('');
  return '<details class="seal12'+(g.done?' met12':'')+'"><summary>'+esc(g.title)+' · '+status+' '+g.progress+'/'+g.total+'</summary><div>'+esc(g.condition)+'。'+(items?'<ul>'+items+'</ul>':'')+'</div></details>';
}
function legacyWork12(v,staff){
  const list=staff.map(f=>staffEffect11(v,f));
  const seats=list.reduce((n,x)=>n+x.chairs,0),papers=list.flatMap(x=>x.drafts),students=list.flatMap(x=>x.pupils);
  const work=[seats?seats+' 个课位':'',papers.length?papers.length+' 篇在研稿':'',students.length?students.length+' 名在读博士':''].filter(Boolean);
  return work.length?'按现排班，涉及'+work.join('、')+'。':'现有课务和指导安排不受影响。';
}

function home(v){
 const ct=v.cycleTerm, end=v.ended, spring=v.term%2===0, issue=v.office.issue;
 const first=!end&&v.term===1;
 const past=v.reports.at(-1),line=v.rankings[v.cutoff-1], r=opponent7(v), c=challenge7(v), difference=v.score-line.score;
 const label='第 '+v.year+' 学年 · '+v.season+'学期';
 const aspiration=v.honors.endings.find(x=>x.id===v.honors.pinned);
 const cmp13=state.honorBook?.compare13, ref13=cmp13&&v.assessments.find(a=>a.term===cmp13.term);
 const rematchBanner13=cmp13&&Number.isFinite(cmp13.score)&&Number.isInteger(cmp13.cycle)&&Number.isInteger(cmp13.rank)?
   '<p class="compare13">同开局挑战 · 上次第 '+cmp13.cycle+' 届第 '+cmp13.rank+' 名，'+fmt(cmp13.score)+' 分。'+(ref13?'本次第 '+fmt(ref13.rank)+' 名，'+fmt(ref13.score)+' 分。':end?'本次未完成该届评估。':'届时可在这里对照成绩。')+'</p>':'';
 const metrics=m7('wallet','机动经费',v.cash,'单位',v.finance.frozen?'财务整改中':'预计本期结余 '+delta7(v.finance.net),'blue7',route7('finance','ledger'))+
 m7('flag','学系声望',v.reputation,'/ 100','影响引才与生源','teal7',route7('finance','reputation'))+
 m7('users','核心课候补',v.waitlist,'人',v.capacity+' 个课位 · '+v.undergrads+' 名学生','amber7',route7('schedule','teaching'))+
 m7('trophy',end?'最终排名':'预测排名',v.rank,'/ 20','前 '+v.cutoff+' 名续任 · '+(v.rank===v.cutoff?'位于线上':delta7(difference)+' 分'),'purple7',route7('ranking'),v.grade);
 const progress=Array.from({length:10},(_,i)=>'<i class="'+(i<ct-1||end&&i===ct-1?'past7':i===ct-1?'at7':'')+'"></i>').join('');
 const bars=[['代表作质量','quality'],['博士发展','phd'],['本科教学','teaching'],['学术影响','influence'],['学术传承','heritage'],['社会贡献','service']].map(([name,k],i)=>
  '<button type="button" class="bar7 color7-'+i+'" data-score11="'+k+'" aria-expanded="false"><span>'+name+'<small class="weightLabel8">'+[30,20,15,15,10,10][i]+'%</small></span><div><i style="width:'+Math.min(100,Math.max(0,v[k]))+'%"></i></div><b>'+fmt(v[k])+'</b>'+icon('chevron-down')+'</button>').join('');
 const prefix7=first?'主任，开学了':end?v.ending:ct===10?'五年评估到了':spring?'春季，去留之间':'秋季，新一届报到';
 const period7=end?'任期结束':'第 '+v.cycle+' 轮评估';
 const cards=end?line7(route7('ending'),'archive','blue7',v.ending,'查看任期履历、达成的成就与最终题词。')+line7('data-main="new"','flag','amber7','接下新聘书','更换上任任务、情景或五届续任线。'):taskCards11(v);
 const active7=interventionBtn11(v);
 const earnings=(past?.events||[]).filter(x=>!x.startsWith('导学共研')).slice(0,2);
 
 return '<section class="campus7 '+(spring?'spring7':'')+'"><div class="view7 river-soc"></div><div class="btext7">'+
 '<div class="dateline7">'+icon('landmark')+'东岭大学社会学系<span></span>'+esc(label)+'</div>'+
 '<h1>'+esc(prefix7)+'</h1><p>'+esc(first&&state.chair8?'许老师把钥匙给了你，系办把课表也送来了。':twist7(v))+'</p><div class="cta7"><button class="gold7" data-main="'+(end?'ending':'advance')+'">'+icon(end?'archive':'play')+(end?'查看履历':ct===10?'提交五年评估':'核对并结算')+'</button>'+
 (end?'<button data-main="new">开始新任期</button>':'<button data-main="planner7">'+icon('calendar-days')+'试排课表</button>')+'</div></div>'+
 portraitDesk8(v)+'<button class="bannerTag7" data-route="honors">'+icon('trophy')+esc(aspiration?.title||'办系志向与成就')+icon('chevron-right')+'</button></section>'+
 '<section aria-label="本系指标" class="meters7">'+metrics+'</section>'+rematchBanner13+
 (!end?'<button class="lineMobile11" data-route="ranking"><span>前 '+v.cutoff+' 名续任 · '+(v.rank===v.cutoff?'位于续任线':difference===0?'与续任线同分':(difference>0?'高于':'低于')+'续任线 '+fmt(Math.abs(difference))+' 分')+'</span>'+icon('chevron-right')+'</button>':'')+
 '<div class="split7 primary11"><section class="panel7 agenda11">'+heading7('inbox',end?'任期交接':'主任待办','',end?'':active7)+cards+'</section>'+
 '<section class="panel7">'+heading7('chart','学科评估',route7('ranking'),'全部排名')+'<div class="gauges7"><div class="time7"><b>'+period7+'</b><span>第 '+ct+' / 10 学期</span></div><div class="ticks7">'+progress+'</div>'+bars+signal13(v)+
 ((v.cycle===1&&!end)?'<button class="goal11" data-soc="route"><b>校长寄望 · 国际期刊 '+(state.soc.international||0)+'/4</b><span>续任看排名 '+icon('chevron-right')+'</span></button>':'')+
 goalRow12(v)+'<div class="floor7">综合得分 <b>'+fmt(v.score)+'</b><span class="'+(v.rank>v.cutoff?'warn7':'')+'">'+(v.rank===v.cutoff?'位于续任线':difference<0?'距续任线 '+fmt(-difference)+' 分':difference>0?'高于续任线 '+fmt(difference)+' 分':'与续任线同分')+'</span></div></div></section></div>'+
 researchHome12(v)+socDesk(v)+briefStaff11(v)+prompts8(v)+'<div class="split7"><section class="panel7">'+heading7('mail','系办动态','data-main="letters7"','信箱'+(issue?' · 1 封待办':''))+
 '<div class="updates7">'+v.office.pending.map(x=>'<p><b>待回信</b><span>'+esc(x.title)+' · '+esc(Game.date(x.due))+'</span></p>').join('')+
 (earnings.length?earnings.map(x=>'<p><b>'+esc(Game.date(past.term))+'</b><span>'+esc(x)+'</span></p>').join(''):'<p><b>前任留言</b><span>许承平教授下学期末退休。新老师到岗要等一个学期，记得提前找人。</span></p>')+
 '<div class="jump7"><button class="link7" data-route="history">学期纪要'+icon('chevron-right')+'</button><button class="link7" data-route="finance" data-focus="ledger">收支与承诺'+icon('chevron-right')+'</button><button class="link7" data-route="honors">志向与成就'+icon('chevron-right')+'</button></div></div></section>'+
 '<section class="panel7">'+heading7('flag',c?'挑战对手':'校际竞争','data-main="race7"',end||c||ct>2?'对比实力':'选择对手')+'<div class="updates7"><div class="rival7"><span>第 '+r.rank+' 名</span><b>'+esc(r.name)+'</b><strong>'+fmt(r.score)+' 分</strong></div><p>'+esc(r.strategy)+' · '+esc(r.move)+'</p><div class="fine7">'+(c?c.closed?esc(c.outcome):'本轮胜出可获经费 +'+c.bonus+'、声望 +'+c.prestige+'。':end?'任期已结算。':ct<=2?'本轮可指定一所强校，五年评估时决出胜负。':'距东岭最近的对手 · 总分相差 '+fmt(Math.abs(r.score-v.score))+' 分')+'</div></div></section></div>';
}
function schoolTools7(v){
 const c=challenge7(v), rival=opponent7(v);
 return '<div class="tools7"><div><b>'+esc(c?'挑战目标 · '+rival.name:'校际挑战')+'</b><span>'+(c?.closed?esc(c.outcome):c?'东岭 '+fmt(v.score)+' 分，'+esc(rival.name)+' '+fmt(rival.score)+' 分。':v.ended||v.cycleTerm>2?'本轮已截止。点击排名中的校名查看对手的计划。':'前两学期可报名。选定对手后，以五年评估名次决胜。')+'</span></div><button class="btn btn-small" data-main="race7">'+(c||v.ended||v.cycleTerm>2?'对照院系':'选择对手')+'</button></div>';
}

function calendar(v){
 if(v.ended)return '';
 const entries=[];
 const add=(term,label,route,focus='')=>{if(term>=v.term&&term<=Math.min(50,v.term+1))entries.push({term,label,route,focus});};
 for(const p of v.papers)if(p.stage==='返修'&&p.deadline>v.term)add(p.deadline,'《'+p.title+'》返修截止','research','paper:'+p.id);
 for(const f of v.faculty){
   const departure=Math.min(f.retire,f.departAfter??Infinity);
   if(departure>=v.term && departure<=v.term+1&&departure<50&&f.id!=='f2'){
     const seats13=f.slots.filter(k=>k==='teach').length*24;
     const reason=departure===f.retire?'将在 '+People.profile(state,f,'faculty').retireAge+' 岁退休':'将转任外校';
     add(departure,f.name+reason+(seats13?'，按现排班需补 '+seats13+' 个课位':'，安排项目与学生交接'),'schedule','faculty:'+f.id);
   }
 }
 for(const c of v.promises)if(['待兑现','履行中'].includes(c.status)&&c.kind!=='fund'&&!(c.kind==='meeting'&&c.due===v.term))add(c.due,c.name+'的约定到期','finance','ledger');
 if(v.term<50)add(v.term%2?v.term+1:v.term,'春季教职、晋升与年度荣誉评审','league','honors');
 add(v.cycle*10,'本届学科评估封存','ranking');
 if(!entries.length)return '';
 return '<section class="section-card v6-calendar"><div class="section-head"><h2>'+icon('calendar')+'两学期日历</h2></div><div class="v6-dates">'+entries.sort((a,b)=>a.term-b.term).slice(0,5).map(e=>'<button class="v6-date" data-route="'+e.route+'" data-focus="'+esc(e.focus)+'"><small>'+esc(Game.date(e.term))+'</small><span>'+esc(e.label)+'</span></button>').join('')+'</div></section>';
}
function render(){
 const v=Game.view(state);nav(v);main.dataset.page=page;
 if(page==='home'){
       main.innerHTML=home(v)+calendar(v)+'<footer class="foot7"><span>作者 · yizhou_demog</span><span>仅供娱乐</span><span>v1.4 · '+(state.v6Difficulty==='pressure'?'高压':'常规')+'任期 · 第 '+v.term+' / 50 学期</span><button class="link7" data-main="settings">存档与新任期</button></footer>';
}else if(['league','scholarTable','yearAwards'].includes(page))LeagueUI.mount(main,state,v,helpers);
 else if(page==='honors')HonorsUI.mount(main,state,v,helpers);
 else if(page==='ending')HonorsUI.ending(main,state,v,helpers);
 else {
   Panels.mount(main,page,state,v,helpers);
   if(page==='ranking')main.querySelector('.gp-stat-grid')?.insertAdjacentHTML('afterend',schoolTools7(v));
  }
 if(page==='history')main.querySelector('.gp-stat-grid')?.insertAdjacentHTML('afterend',goalLog12());
 if(page==='ending')main.insertAdjacentHTML('beforeend',goalLog12());
 if(page==='ranking'&&v.cycle>1&&!v.ended)main.querySelector('.gp-stat-grid')?.insertAdjacentHTML('afterend',goalRow12(v));
 renderSave();MobilePlay.refresh();
}
function guide(){
 const entries=[
   ...(state.chair8?[['你也是教员','点校园右上角的头像查看本人档案。每学期一格行政固定，另两格可调。栖霞的卓越社会学者称号保留至东岭任内，原校经费不转入。可在存档设置中开关第一轮的任期提示。']]:[]),
   ['上任第一天','你有 25 年、50 个学期，每 10 个学期评估一次。先看「主任待办」，再用「试排课表」比较方案。点「核对并结算」可以先检查风险，确认结算才会推进时间。每学期有 2 次主任介入，不用则作废。'],
   ['办系方向','在首页选择研究侧重和交流方向。无需花费介入次数，选好后自动沿用。三种传统要靠教师的研究与指导时间和博士课程积累。学界地图里可以看各系特色、本土与国际排名，以及同行如何评价你。'],
   ['田野与调查','许老师即将退休，可以先安排一位同事跟他回江湾村。追踪调查每轮耗时四学期，完成后能作为代表作。两学期内续访，可保留原样本。每项操作用一次主任介入。'],
   ['成果与影响','项目处于工作论文阶段时可以选择学术专著或研究报告。专著周期长，质量上限高。报告周转快，利于社会贡献。学术影响主要看本土和国际中较强的一项。'],
   ['校际挑战与竞聘','每轮前两个学期，可挑战一所名次更高或位列前三的院系。封存评估时必须超过对方。前三、四至八名、其余目标分别奖励 7、5、3 单位经费和 3、2、1 点声望。没有超过会减 1 点声望。报名后不可改选，也可不报名。对手会根据师资和短板投资，临近续任线时会在评估前冲刺。招聘报价已考虑竞聘和原校挽留。常规任期中，外校换帅后基础实力提升 0–11.5 点，连续两届排在末两名的学校改为提升 6–10 点。高压任期沿用原来的 4–10 点。换帅时基础实力上限仍为 82，这些变化从下一届起体现。'],
   ['系办信箱','有时会收到校园来信。打开待办即可作答，逾期按信中注明的默认选项办理。部分选择在一至两个学期后才见分晓。历次决定与回信可在「系办动态」的信箱中重读。'],
   ['试排课表','课位不足时，每次最多调整 4 位教师。推进论文、加强指导每次最多各调 2 位。先看变动再应用。课表沿用至改回。可以撤销最近一次单格调整或整批试排。换档、跨学期或锁定冲突后失效，撤销记录只在本次打开游戏期间保留。'],
   ['第一学期怎样安排','核心课有 40 人候补。把陈知远的一格科研改给教学，可以增加 24 个座位，但这篇返修稿也会少一格主笔时间。你可以付费临聘讲师，给返修腾出时间。研究助理只能放大作者已投入的工作。'],
   ['秋季选人，春季看去向','每届三位博士申请人竞争两个资助名额。比较申请材料，决定是否用一次介入面谈，再选择导师。每年秋季可为本届新生确定基础课。在读档案记录课程和指导带来的变化，毕业后仍能翻查录取时的判断。'],
   ['学术求职季','秋季具备条件的学生形成求职论文初稿。春季可把两次主任介入中的一次用于模拟报告，春季结算时查看巡讲、匹配和去向。学位完成后结束资助，已毕业的学术候选人仍可等待签约。政策和业界去向也按本人志向计入培养成绩。'],
   ['师资、声望和承诺','每位教师每学期三格时间，主任有一格固定行政。春季可提名一位业绩达标的青年教师晋升。学系声望影响签约和新一届人才机会，已送达的材料固定。挖角与捐赠会送进主任待办，选择前可查看未来薪资、课表和逾期处理方式。'],
   ['学者排名与引才','在「师资与引才」按科研、教学或指导查看个人排名。想补眼前的短板，可以向外校教师开出安家费和期薪；想培养新人，秋季先看应届博士的材料，春季再开教职报价。两种招聘与常规应聘共用 12 个岗位，签约后下学期到岗。'],
   ['退休与交接','讲师、助理教授和副教授在 60 岁退休，教授和系主任在 63 岁退休。获得「卓越社会学者」后可以任职到 65 岁，「国际社会学会会士」到 70 岁；同一人按最高适用年龄退休。教师在达龄的学期完成最后一次教学和指导，学期末离岗。可提前在排班页安排论文接手人，在博士生档案里更换导师。'],
   ['年度人才荣誉','每年春季结算时评出青年、资深和会士三个层级的学术荣誉。历届得主与获奖学校都可查阅，东岭获得的声望与专项拨款会进入系里的账目。'],
   ['志向、成就和离任交接','在「成就与结局」里，可以置顶一条办系路线。八项经营成就之外，新任期另有一项隐藏成就；五届任满后，根据真实的人事、论文、教学和财务记录结算十二种圆满题词。同局可获得多项。原样重开保留主任、情景、难度、上任任务和开局种子。换个目标只改置顶志向。《这次从榜单上面找》仅限弱系重建。'],
   ['五年一次续任评估','点开代表作可试算新成果替换第三席后的总分变化。博士培养的规模系数在读人数达到 7 人时封顶，每名在读博士每学期资助 1 单位。20 个系按代表作 30%、博士发展 20%、本科教学 15%、学术影响 15%、学术传承 10%、社会贡献 10% 排名。常规任期前 15 名入围。高压任期五届续任线为 15、15、14、14、13 名。财务缺口长期无法偿付也可能提前离任。'],
   ['新稿与去向','自动立项的新稿仍从领域期刊起步。系办每学期最多推荐一篇，点「采纳建议」才会改变去向。可在工作论文的项目卡比较五种选择。最快日期沿用当前排班，录用仍有风险。跨届成果算在录用的那一届。工作论文阶段的助理只加快本期写作。等返修通知到了，再决定是否为返修配助理。投稿时同时采用跨方法合作与双向对话的稿件，从第 11 学期起返修系数提高到 80%。跨届稿件按各学期分别计算，进度达到 95 后交回终审。建议可暂停两学期，截止提醒仍会保留。'],
   ['五年目标','第二届起，续任时可选一件想做的事。也可以先关掉窗口，到系务总览的「学科评估」里晚些再选。目标按整届计算，选定或明确跳过后本届不再更改。报告与专著按录用时间、调查按入库时间、博士按毕业和首份工作中较晚的时间计入。只记录进度，不增加奖励或续任条件。连续两届完成自选目标后，可在下一届展开进阶挑战。每届只能选一项，进阶和常规目标不能同时选。'],
   ['历届纪要','在「评估与学界」的历届纪要中，可翻看五年目标的实际成果和师生近况。有些稿子会迟到。跨届后才获录用的目标稿件会在原计划旁续记，原有成绩保持不变。旧存档保留已有成绩，本届目标会从现有记录中读取进度。'],
 ];
 guide11(entries);
}
// Intervention surfaces share the same candidates and the same consequence text.
// Only probe copies are passed to an action, never the active career.
function assetOptions11(v) {
  const a=state.soc?.assets;
  if(!a||v.ended||state.prologue8)return [];
  const opts=[];
  const probe=(id,index)=>{
    const copy={...state,interventions:2,cash:state.cash+1000,frozenSince:0,actionsLog:[],soc:{...state.soc,assets:clone7(a)}};
    if(!SocAssets.act(copy,id).ok)return;
    const fee=Math.round(state.cash+1000-copy.cash),x=a.sites[index],survey=id==='survey';
    const lead=x&&v.faculty.find(f=>f.id===x.lead),heir=x&&v.faculty.find(f=>f.id===copy.soc.assets.sites[index].heir);
    const renewal=survey&&a.waves>0&&v.term-a.last<=2;
    const label=survey?(renewal?'续访原样本':a.waves?'重新抽样':'启动基线调查'):id.startsWith('pass')?'带'+(heir?.name||'接班人')+'回访':x.trust?'回访并恢复信任':'重建联系';
    const due=survey?(renewal?Math.min(47,a.last+2):47):id.startsWith('pass')?Math.min(lead?.retire??50,lead?.departAfter??50):v.term;
    const unavailable=fee&&state.frozenSince?'经费冻结':fee&&v.cash<fee?'机动经费不足':'';
    opts.push({id,label,fee,due,site:x?.name||'追踪调查',reason:unavailable||(!v.interventions?'本期介入已用完':''),unavailable});
  };
  a.sites.forEach((_,i)=>{probe('pass'+i,i);probe('visit'+i,i);});
  probe('survey');
  return opts;
}
function retention11(s,f) {
  if(!f||s.ended||s.frozenSince||s.retainedTerm===s.term||!['观望','思迁'].includes(f.retention?.status))return [];
  return ['raise','relief'].filter(choice=>{
    const c={...s,faculty:[clone7(f)],promises:[],interventions:2,actionsLog:[]};
    return ChairOffice.retain(c,f.id,choice).ok;
  });
}
function reliefText11(f) {
  if(!f)return '下学期起，连续 2 学期锁定一格科研。';
  const i=f.slots.indexOf('teach')<0?1:f.slots.indexOf('teach'),from={mentor:'博士指导',teach:'本科教学',research:'科研',admin:'行政',service:'系务'}[f.slots[i]]||'原安排';
  return '下学期起，第 '+(i+1)+' 格'+(from==='科研'?'保留科研':('由'+from+' → 科研'))+'，锁定 2 学期。';
}
function issueFee11(q,c) {
  if(!q||!c)return 0;
  if(q.type==='poach')return q.v6&&c.id!=='release'?1:0;
  return Number(state.office?.issue?.options?.find(x=>x.id===c.id)?.fx?.time||0);
}
function activeMeetings11(v){
  return v.promises.filter(p=>p.kind==='meeting'&&p.status==='待兑现'&&p.due===v.term&&
    (v.students.some(d=>d.id===p.person)||Careers.pending(state,p.person)));
}
function officeItems11(v){
 if(v.ended)return [];
 const out=[],q=v.office?.issue,meetings=activeMeetings11(v),available=v.interventions>0;
 const add=(group,title,desc,action,priority)=>{
   const ico=action==='data-main="office"'?'mail':action.includes('yearAwards')?'trophy':group==='risk'?'clock':'graduation-cap';
   out.push({group,title,desc,action,priority,ico});
 };
 if(q){
   const threat=q.type==='poach',charged=q.choices.some(c=>issueFee11(q,c));
   const cost=charged?(available?(threat?'挽留需 1 次介入。':'部分答复需 1 次介入。'):(threat?'介入已用完，无法挽留。':'介入已用完，仍可选其他答复。')):'无需介入。';
   add(threat?'risk':'opportunity',threat?(q.person+'收到外校聘约'):q.title,'本期未答复，默认选择“'+q.defaultLabel+'”。'+cost,'data-main="office"',threat?1:10);
 }
 for(const p of meetings) {
   const onFile=v.students.some(d=>d.id===p.person);
   add('risk',p.name+'的辅导约定到期',(available?'兑现需 1 次介入。':'介入已用完。')+'失约将影响求职准备、信任与学系声望。',onFile?route7('students','current:'+p.person):'data-main="interventions11"',2);
 }
 const board=v.scholars?.awardBoard;
 if(v.term%2===0&&board?.candidates.length&&!board.chosen)
   add('opportunity','春季荣誉推举',board.candidates.length+' 人符合条件，均会自动参评。'+(available?'额外推举 1 人需 1 次介入。':'介入已用完，无法额外推举。'),route7('yearAwards'),14);
 const market=v.careers.market.filter(d=>!d.coached&&!meetings.some(p=>p.person===d.id));
 if(v.term%2===0&&market.length){
   const who=market[0].name+(market.length>1?'等 '+market.length+' 人':'');
   add('opportunity',who+'可演练求职报告',(available?'每人需 1 次介入。':'介入已用完，无法安排演练。')+'春季末按实际进展匹配岗位。',route7('students','market'),13);
 }
 for(const p of v.promises.filter(p=>p.kind==='meeting'&&p.status==='待兑现'&&p.due===v.term+1))
   add('info',p.name+'下学期有辅导约定','请为下学期预留 1 次介入。',route7('students','current:'+p.person),23);
 return out;
}
function interventionRows11(v) {
  if(v.ended||!state||state.prologue8)return [];
  const rows=[], meets=activeMeetings11(v), spring=v.term%2===0, board=v.scholars?.awardBoard;
  const row=(kind,title,items,rank,hint,nav,due=v.term,reason='')=>{
    if(!items.length)return;
    rows.push({kind,title,items,rank,hint,nav,due,reason});
  };
  const named=list=>list.map(({id,name})=>({id,name}));
  const q=v.office.issue;
  if(q){
    const q2=v.interventions?q:ChairOffice.view({...state,interventions:2}).issue;
    const paid=q2?.choices.filter(c=>issueFee11(q,c)&&c.enabled)||[];
    row('officeChoice',q.type==='poach'?q.person+'的挽留':'来信 · '+q.title,paid.map(c=>({id:c.id,name:c.label})),q.type==='poach'?0:4,'仍可选不占介入的答复','office');
  }
  for(const p of meets)row('coach','兑现辅导约定',[{id:p.person,name:p.name}],1,'失约影响学系声望和学生信任','meeting');
  for(const op of assetOptions11(v)) {
    const urgent=op.due<=v.term;
    const weight=op.id.startsWith('pass')?(urgent?2:12):op.id==='survey'?(urgent?3:17):13;
    row('asset',op.site+' · '+op.label,[{id:op.id,name:op.site}],weight,
      (op.fee?'经费 −'+op.fee:'不花经费')+(op.id==='survey'?' · 需 4 学期':''),'assets',op.due,op.unavailable);
  }
  if(spring&&!board?.chosen)row('marketNominate','春季荣誉推举',named(board?.candidates||[]),5,'最多推举 1 人，合资格者自动参评','awards');
  const market=spring?v.careers.market.filter(d=>!d.coached&&!meets.some(p=>p.person===d.id)):[];
  row('coach','求职模拟报告',named(market),6,'本季匹配之前可演练一次','market');
  if(v.admissionOpen&&!v.finance.frozen&&v.admissionSeats?.remaining)
    row('assessApplicant','博士招生面谈',named(v.applicants.filter(a=>a.status==='open'&&!a.assessed)),7,'缩小能力区间，录取本身不占介入','applicants');
  const staff=v.faculty.filter(f=>retention11(state,f).length);
  row('marketRetention','主动挽留',named(staff),8,'本期最多 1 人，需承担调薪或排班承诺','retain');
  const marketView=v.interventions?v.mobility:AcademicMarket.view({...clone7(state),interventions:2});
  row('marketScout','应聘教师面谈',named(marketView.applicants.filter(x=>x.canScout)),10,'了解教师能力与聘约条件','applicantJobs');
  row('marketScout','考察应届博士',named(marketView.fresh.filter(x=>x.canScout)),11,'核实能力与潜质，春季可报价','freshJobs');
  row('marketOffer','在职引才邀谈',named(marketView.external.filter(x=>x.needsVisit&&!x.blocked)),12,'首次邀谈并报价时扣除，另需签约经费','transfers');
  if(!v.discount)row('coordinate','协调代课费',[{id:'coordinate',name:'临聘讲师'}],14,'本期代课费从 6 降至 4，聘用另计经费','teaching');
  row('coach','博士生个人辅导',named(v.students.filter(d=>d.coached!==v.term&&!market.some(x=>x.id===d.id)&&!meets.some(p=>p.person===d.id))),15,'与模拟报告共用每人每学期一次的机会','students');
  return rows.sort((a,b)=>a.due-b.due||a.rank-b.rank);
}
function conflict11(v,kind,id,list) {
  if(v.interventions!==1)return '';
  const next=list.find(r=>!r.reason&&(r.kind!==kind||(!['marketNominate','marketRetention','officeChoice','coordinate'].includes(kind)&&!r.items.some(a=>a.id===id))));
  if(!next)return '';
  if(next.nav==='awards')return '本期将无法额外推举，自动参评照常。';
  if(next.nav==='meeting')return '将无法兑现与'+next.items[0].name+'的约定。';
  if(next.nav==='office')return '本期将无法'+(v.office.issue.type==='poach'?'挽留'+v.office.issue.person:'亲自处理来信')+'。';
  return '本期将无法安排'+next.title+'。';
}
function interventionText11(v,kind,id='',list) {
  if(!v.interventions)return '需 1 次介入 · 本期已用完';
  const caution=v.interventions===1?conflict11(v,kind,id,list||interventionRows11(v)):'';
  return '1 次介入 · 用后余 '+(v.interventions-1)+' 次'+(caution?'。'+caution:'');
}
function interventionHint11(v,kind,id='') {
  return '<small class="ic11-cost">'+esc(interventionText11(v,kind,id))+'</small>';
}
function openInterventions11(){
  const v=Game.view(clone7(state)),left=v.interventions;
  if(v.ended)return;
  const rows=interventionRows11(v);
  const item=r=>{
    const names=r.items.map(a=>a.name),multi=r.items.length>1;
    const who=multi?(names.slice(0,2).join('、')+(names.length>2?'等 '+names.length+(r.nav==='office'?' 项':' 人'):'')):names[0];
    const term=r.due===v.term?'本期结算前':Game.date(r.due)+'结算前可办';
    const reason=r.reason||(!left?'本期介入已用完':'');
    const line=[r.nav==='assets'||r.kind==='coordinate'?'':who,r.hint].filter(Boolean).join(' · ');
    const value=reason?'需 1 次 · '+reason:'1 次'+(multi&&!['officeChoice','marketNominate','marketRetention'].includes(r.kind)?' / 人':'')+' · 用后余 '+(left-1)+' 次';
    const summary='<span class="ic11-copy"><b>'+esc(r.title)+'</b><small>'+esc(line)+'</small><small>'+esc(term)+'</small></span>'+
      '<span class="ic11-meta'+(reason?' ic11-muted':'')+'">'+esc(value)+'</span>'+icon('chevron-right');
    const attrs=a=>'data-main="ic11-go" data-ivnav="'+esc(r.nav)+'" data-id="'+esc(a.id)+'"';
    if(!multi||['office','assets'].includes(r.nav))return '<button class="ic11-item" '+attrs(r.items[0])+'>'+summary+'</button>';
    return '<details class="ic11-fold"><summary class="ic11-item">'+summary+'</summary><div class="ic11-people">'+r.items.map(a=>'<button type="button" '+attrs(a)+'>'+esc(a.name)+'</button>').join('')+'</div></details>';
  };
  const board=v.scholars.awardBoard;
  const done=[v.discount?'已协调代课费':'',board?.chosen?'已推举'+board.chosen.name:'',state.retainedTerm===v.term?'已主动挽留':'',...v.applicants.filter(a=>a.assessed&&v.admissionOpen).map(a=>'已面谈'+a.name),...[...v.students,...v.alumni].filter(d=>d.coached===v.term).map(d=>'已辅导'+d.name)].filter(Boolean);
  const header='<div class="ic11-head"><strong>剩余 '+left+' / 2 次</strong><span>'+(left?'点开查看办理页面，查看不扣次数。':'仍可查看事项。下学期恢复为 2 次。')+'</span></div>';
  const free='<div class="ic11-free"><b>无需主任介入</b><span>排班、博士资助录取、青年教师晋升提名、合资格学者自动参评。研究助理另需 2 单位经费。</span></div>';
  openModal('本学期主任介入',header+'<div class="ic11-list">'+(rows.map(item).join('')||'<p>本期暂无其他可安排事项。</p>')+'</div>'+(done.length?'<p class="ic11-done">'+esc(done.join(' · '))+'</p>':'')+free+'<div class="dialog-actions"><button class="btn btn-primary" data-main="close">返回</button></div>');
}
function interventionGo11(b){
  const id=b.dataset.id,nav=b.dataset.ivnav;
  if(nav==='office')return openOffice();
  let target;
  if(nav==='assets'){
    socAssets();target=[...modal.querySelectorAll('[data-asset]')].find(x=>x.dataset.asset===id);
  }else if(nav==='teaching'){
    Panels.focus('schedule','teaching');navigate('schedule');target=main.querySelector('[data-op="coordinate"]');
  }else if(['market','students','meeting','applicants'].includes(nav)){
    const tab=nav==='applicants'?'applicants':nav==='market'||(nav==='meeting'&&Careers.pending(state,id))?'market':'current';
    Panels.focus('students',tab,id);navigate('students');
    target=[...main.querySelectorAll('[data-op="coach"],[data-op="assessApplicant"]')].find(x=>x.dataset.id===id);
  }else if(nav==='awards'){
    LeagueUI.allNominees11();navigate('yearAwards');
    target=[...main.querySelectorAll('[data-league-action="nominate"]')].find(x=>x.dataset.id===id);
  }else{
    LeagueUI.focus(({applicantJobs:'applicants',freshJobs:'rookies',transfers:'transfers',retain:'team'})[nav]||'team');navigate('league');
    if(nav!=='retain')return LeagueUI.offer11?.(id);
    target=[...main.querySelectorAll('[data-league-action="retain"]')].find(x=>x.dataset.id===id);
  }
  if(target){
    target.scrollIntoView({block:'center',behavior:'instant'});
    target.focus({preventScroll:true});
    target.classList.add('ic11-target');
  }
}
// Decorate only controls actually present on this screen. No preview spends a point.
function decorateInterventions11(node,v){
  const options=node.querySelectorAll('button:is([data-cost11],[data-asset],[data-op="coordinate"],[data-op="coach"],[data-op="assessApplicant"],[data-op="interview"],[data-league-action="scout"],[data-league-action="nominate"],[data-league-action="raise"],[data-league-action="relief"],[data-league-action="send"],[data-main="office-choice"])');
  if(!state||!options.length||state.prologue8||state.ended)return;
  v=v||Game.view(clone7(state));
  let list;
  for(const b of options){
    const d=b.dataset,id=d.id||d.asset||d.choice||'';
    if(b.querySelector('.ic11-cost'))continue;
    let kind=d.cost11||d.op||({scout:'marketScout',nominate:'marketNominate',raise:'marketRetention',relief:'marketRetention',send:'marketOffer'})[d.leagueAction];
    if(kind==='interview')kind='marketScout';
    if(d.asset)kind='asset';
    if(d.main==='office-choice'){
      const q=v.office.issue,c=q?.choices.find(c=>c.id===d.choice);
      if(!issueFee11(q,c)){
        if(c)b.insertAdjacentHTML('beforeend','<span class="ic11-freechoice">无需介入</span>');
        continue;
      }
      kind='officeChoice';
    }
    if(kind==='marketOffer'&&!v.mobility.external.some(x=>x.id===id&&x.needsVisit))continue;
    if(b.disabled&&(v.interventions||/本期已安排|已完成面谈|已演练|已协调教务处|已访谈推荐人/.test(b.textContent)||kind==='assessApplicant'&&(!v.admissionOpen||v.finance.frozen||!v.admissionSeats?.remaining||!v.applicants.some(a=>a.id===id&&a.status==='open'))))continue;
    if(!d.asset&&d.main!=='office-choice'&&b.childElementCount===0)b.textContent=b.textContent.replace(/\s*·\s*(1 次介入|介入 1 次)/,'');
    const cost=v.interventions?'1 次介入 · 用后余 '+(v.interventions-1)+' 次':d.asset?'需 1 次介入':'1 次介入 · 本期已用完';
    const warn=v.interventions===1?conflict11(v,kind,id,list||(list=interventionRows11(v))):'';
    b.classList.add('ic11-priced');
    b.insertAdjacentHTML('beforeend','<span class="ic11-cost">'+esc(cost)+'</span>'+(warn?'<span class="ic11-warn">'+esc(warn)+'</span>':''));
  }
}

function openOffice(){
 const issue=Game.view(state).office.issue;
 if(!issue){closeModal();return}
 const choices=issue.choices.map(c=>{
    if(issue.type==='poach'&&c.id==='relief')return {...c,detail:reliefText11(state.faculty.find(f=>f.id===issue.facultyId))};
    const detail=c.detail.replaceAll('声望','学系声望');
    if(issueFee11(issue,c))return {...c,detail:detail.replace(/^主任介入 −1[，。]?/,'')||'亲自办理。'};
    return {...c,detail};
 }).map(c=>'<button class="office-choice" data-main="office-choice" data-issue="'+esc(issue.id)+'" data-choice="'+esc(c.id)+'" '+(c.enabled===false?'disabled':'')+'><strong>'+esc(c.label)+'</strong><span>'+esc(c.detail)+'</span>'+(c.enabled===false&&c.reason?'<small>'+esc(c.reason)+'</small>':'')+'</button>').join('');
 openModal(issue.title,(issue.type==='rare'?'<div class="fine7">校园来信 · '+esc(issue.category)+'　'+esc(Game.date(issue.due))+'</div>':'')+'<p>'+esc(issue.body)+'</p><div class="office-choices">'+choices+'</div><p class="muted tiny">'+esc(Game.date(issue.due))+'结算前有效。逾期处理为「'+esc(issue.defaultLabel)+'」。</p>');
}
// v1.4  One source for the desk, project cards, and the pre-close check.
// Assist previews use a throwaway career, so rounding and joint supervision
// always follow the simulation's actual paperGains implementation.
function revisions11(v, snapshot=state){
 const term=v.term;
 return v.papers.filter(p=>p.stage==='返修'&&p.deadline<=term).map(p=>{
  const expected=Math.min(100,p.progress+p.plannedGain),noSlots=p.authorSlots<=0;
  const risk=noSlots||expected<95, assisted=p.assisted===term;
  let afterAssist=null;
  if(risk&&!noSlots&&!assisted&&v.cash>=2&&snapshot&&snapshot.term===term&&!v.ended){
   const sim=clone7(snapshot);
   if(Game.act(sim,'assist',{id:p.id}).ok){
    const after=Game.view(sim).papers.find(x=>x.id===p.id);
    if(after)afterAssist=Math.min(100,after.progress+after.plannedGain);
   }
  }
  return {p,expected,risk,noSlots,assisted,afterAssist,canAssist:afterAssist!==null,missing:Math.max(0,95-expected)};
 }).sort((a,b)=>Number(b.risk)-Number(a.risk)||a.p.deadline-b.p.deadline||b.missing-a.missing);
}
window.revisions11=revisions11;
function paperHelp11(r,v){
 if(!r.risk)return '预计 '+fmt(r.expected)+' / 95，可按时交回。录用仍需终审。';
 if(r.noSlots)return '主笔没有科研时间。'+(r.assisted?'已配助理也无法推进。':'')+'先调整排班。';
 const base='预计 '+fmt(r.expected)+' / 95，';
 if(r.assisted)return '已配助理，'+base+'仍差 '+fmt(r.missing)+' 点。请增加科研时间。';
 if(r.canAssist)return base+'配助理后 '+fmt(r.afterAssist)+'，经费 '+fmt(v.cash)+' → '+fmt(v.cash-2)+(r.afterAssist<95?'。仍差 '+fmt(95-r.afterAssist)+' 点，需调课。':'。可交回，录用须终审。');
 return base+(v.cash<2?'经费不足 2 单位，':'')+'请增加主笔科研时间。';
}
function revisionTarget11(r){
 return r.noSlots||(r.risk&&(!r.canAssist||r.afterAssist<95))?route7('schedule','faculty:'+r.p.leadId):route7('schedule','paper:'+r.p.id);
}
function deskItems11(v){
 if(v.ended)return [];
 const a=state.soc.assets, out=[...officeItems11(v)], rev=revisions11(v);
 const put=(group,priority,title,desc,action,ico,topic)=>out.push({group,priority,title,desc,action,ico,topic});
 const risks=rev.filter(r=>r.risk);
 for(const r of risks){
   put('risk',0,r.p.leadName+'的返修将逾期', '《'+r.p.title+'》 · '+paperHelp11(r,v),revisionTarget11(r),'file-text','paper');
   if(r.canAssist&&r.afterAssist>=95)out[out.length-1].rescue13=r.p.id;
 }
 const safe=rev.filter(r=>!r.risk);
 if(safe.length)put('info',20,safe.length+' 篇返修可按时交回',safe.map(r=>r.p.leadName+' '+r.expected+' 点').join('、')+'。交回后仍须终审。',revisionTarget11(safe[0]),'check-circle','paper');
 const next=v.papers.filter(p=>p.stage==='返修'&&p.deadline<=50&&p.deadline===v.term+1&&!(p.authorSlots>0&&p.progress+p.plannedGain>=95));
 if(next.length)put('info',21,next.length+' 篇返修下期截止',next.map(p=>p.leadName).join('、')+' · 预留主笔科研时间。',route7('schedule','paper:'+next[0].id),'file-text');
 for(const p of v.papers.filter(p=>p.assisted===v.term&&!p.authorSlots&&['返修','工作论文'].includes(p.stage)&&!risks.some(r=>r.p.id===p.id)))
  put('risk',2,p.leadName+'的助理无法推进工作','主笔科研为零。请调课或撤回助理经费。',route7('schedule','paper:'+p.id),'file-text');
 if(v.finance.frozen||v.finance.balance+v.finance.net<0)
  put('risk',2,v.finance.frozen?'财务整改中':'期末可能出现缺口','预计期末余额 '+fmt(v.finance.balance+v.finance.net)+' 单位。核查合同和固定开支。',route7('finance','ledger'),'wallet');
 const field='data-soc="assets"',cost=v.interventions?'介入 1 次':'本期介入已用尽';
 for(const x of a.sites){
  const f=v.faculty.find(y=>y.id===x.lead), g=v.faculty.find(y=>y.id===x.heir);
  const until=f?Math.min(f.retire??Infinity,f.departAfter??Infinity):Infinity;
  if(x.trust&&until<50&&until<=v.term+1&&!g){
   const now=until===v.term;
   put(now?'risk':'opportunity',now?1:11,x.name+'待交接',f.name+(now?'本期末':'下期末')+'离任。提前共同回访可保护信任 · '+cost,field,'users','field');
  }else if(g&&x.trust)put('info',22,x.name+'已有接班人',g.name+'已随访，交接将在负责人离任时完成。',field,'check-circle','field');
  else if(x.trust<=25&&x.visited!==v.term)put(x.trust?'risk':'opportunity',x.trust?4:14,x.name+(x.trust?'信任偏低':'联系中断'),'信任 '+fmt(x.trust)+' · '+(x.trust?'回访需 2 单位经费':'可尝试重建联系，需 4 单位经费')+' · '+cost,field,'flag','field');
 }
 if(!a.left&&a.waves&&v.term-a.last<=2&&v.term<=47){
  const last=Math.min(47,a.last+2),due=v.term===last;
  put(due?'risk':'opportunity',due?3:12,due?'原样本续访最后一期':'追踪调查可以续访',(last===47?'最迟第 47 学期启动，之后任期不足四学期。':'本期在内还剩 '+(last-v.term+1)+' 学期，错过需重新抽样。')+'经费 4 · '+cost,field,'calendar-days','survey');
 }
 if(v.waitlist)put('opportunity',10,'核心课还有 '+v.waitlist+' 人候补','每班 24 人，还差 '+Math.ceil(v.waitlist/24)+' 班。'+(v.lecturer?'已临聘 1 人，仅本期有效。':v.term===1?'比较调课与临聘的代价。':'试排补课，或临聘一学期。'),v.term===1?'data-main="class8"':route7('schedule','teaching'),'book-open','class');
 else put('info',25,'本学期课位充足',v.capacity+' 个课位 · '+v.undergrads+' 名学生。',route7('schedule','teaching'),'check-circle');
 if(admissionsAvailable(v))put('opportunity',12,'秋季博士招生',v.admissionSeats.remaining+' 个资助名额，'+v.applicants.filter(a=>a.status==='open').length+' 份申请。本期末截止，录取无需介入。',route7('students','applicants'),'graduation-cap','admission');
 if(v.term%2===0){
  if(v.term<50&&v.mobility.fresh.some(p=>p.status==='open'&&!p.blocked)&&v.faculty.length+v.pendingHires.length<12)
    put('opportunity',17,'春季教职市场','查看应届博士，签约后下学期到岗。',route7('league','rookies'),'briefcase','market');
  if(v.promotions.cases.some(c=>c.canNominate))put('opportunity',15,'青年教师晋升评审','本期可提名一人，不消耗主任介入。',route7('people','promotions'),'award','promotion');
 }else if(v.students.some(d=>d.joined===v.term)&&!state.cohortCourses?.[v.term])put('opportunity',16,'新生基础课','本期结算后锁定培养方向。',route7('students','courses'),'book-open','course');
 if(v.pendingHires.length)put('info',24,'下学期新教师到岗',v.pendingHires.map(f=>f.name).join('、')+' · 到岗后可调整分工。',route7('league','team'),'briefcase');
 for(const f of v.faculty.filter(f=>v.term<50&&Math.min(f.retire,f.departAfter??Infinity)===v.term)){
  const papers=v.papers.filter(p=>p.leadId===f.id&&p.stage!=='录用'&&!p.successorId),students=v.students.filter(s=>s.mentorId===f.id);
  if(!papers.length&&!students.length)continue;
  const found=out.find(i=>i.topic==='field'&&i.group==='risk'&&i.desc.startsWith(f.name));
  const more=[papers.length?papers.length+' 篇主笔稿':'',students.length?students.length+' 名博士':''].filter(Boolean).join('、');
  if(found)found.desc+='。另有 '+more+' 需接续。';
  else put('risk',5,f.name+'本期末离任',more+' 需接续。未指定时将自动处理。',papers.length?route7('schedule','paper:'+papers[0].id):route7('students','current:'+students[0].id),'users','departure');
 }
 const order={risk:0,opportunity:1,info:2};
 return out.sort((a,b)=>order[a.group]-order[b.group]||a.priority-b.priority);
}
function taskCards11(v){
 const all=deskItems11(v), primary=all.filter(a=>a.group!=='info'), more=primary.slice(3), info=all.filter(a=>a.group==='info');
 const row=t=>{const text=line7(t.action,t.ico||t.icon||'calendar-days',t.group==='risk'?'red7':t.group==='info'?'teal7':'blue7',t.title,t.desc,{risk:'到期风险',opportunity:'本期机会',info:'进展知会'}[t.group]);
   return t.rescue13?'<div class="r13-deadline">'+text+'<button type="button" class="btn btn-small" data-r12="assist" data-id="'+esc(t.rescue13)+'">配助理 · 经费 −2</button></div>':text;
 };
 const n=more.filter(t=>t.group==='risk').length;
 const group=(arr,title,kind='')=>!arr.length?'':'<details class="extra7 '+kind+'"><summary>'+title+' '+icon('chevron-down')+'</summary>'+arr.map(row).join('')+'</details>';
 const rev=all.filter(t=>t.topic==='paper'&&t.group==='risk').length;
 const notice=rev?v.papers.filter(p=>p.stage==='返修'&&p.deadline<=v.term).length+' 篇返修本期截止，'+rev+' 篇将逾期':!primary.some(x=>x.group==='risk')?'本期暂无到期风险':'';
 return (notice?'<div class="context11 '+(rev?'urgent11':'')+'">'+icon(rev?'clock':'check-circle')+notice+'</div>':'')+primary.slice(0,3).map(row).join('')+
  group(more,(n?'另有 '+n+' 项风险':'')+(n&&more.length>n?' · ':'')+(more.length>n?'其余 '+(more.length-n)+' 项机会':''),n?'urgent11':'')+
  group(info,'进展知会 · '+info.length+' 项');
}
function interventionBtn11(v){
 return '<button type="button" class="actcount7" data-main="interventions11" aria-haspopup="dialog" aria-label="主任介入，剩余 '+v.interventions+' 次，查看用途">主任介入 <b>'+v.interventions+' / 2</b>'+icon('chevron-right')+'</button>';
}
function confirmAdvance(){
 const v=Game.view(state);if(v.ended)return ending();
 const closing=v.term%10===0, all=deskItems11(v);
 const due=revisions11(v), late=due.filter(r=>r.risk);
 const risks=all.filter(x=>x.group==='risk'&&x.topic!=='paper');
 const choices=all.filter(x=>x.group==='opportunity'&&!['class','market'].includes(x.topic));
 const unavailable=choices.filter(x=>!v.interventions&&(x.topic==='field'||x.topic==='survey'||x.action.includes('yearAwards')||x.action.includes('data-focus="market"')));
 const other=choices.filter(x=>!unavailable.includes(x));
 const block=x=>'<button class="checkrow11" '+x.action+'><span><strong>'+esc(x.title)+'</strong><small>'+esc(x.desc)+'</small></span>'+icon('chevron-right')+'</button>';
 const revisions=late.map(r=>'<section class="checkpaper11"><strong>'+esc(r.p.leadName)+' · 《'+esc(r.p.title)+'》</strong><p>'+esc(paperHelp11(r,v))+'</p><div>'+
  (r.canAssist&&r.afterAssist>=95?'<button class="btn btn-small" data-main="assist11" data-id="'+esc(r.p.id)+'">配助理 · 经费 −2</button>':'')+
  '<button class="text-btn" '+route7('schedule','paper:'+r.p.id)+'>查看稿件</button><button class="text-btn" '+route7('schedule','faculty:'+r.p.leadId)+'>调整排班</button></div></section>').join('');
 const m=activeMeetings11(v).find(p=>(v.students.find(d=>d.id===p.person)||Careers.pending(state,p.person))?.coached!==v.term);
 const quick=m&&v.interventions?'<button class="btn btn-small" data-main="coach11" data-id="'+esc(m.person)+'" data-cost11="coach">兑现与'+esc(m.name)+'的约定 · 介入 1 次</button>':'';
 const n=late.length+risks.length;
 const note=due.length?'<p class="rcheck11">'+due.length+' 篇返修本期截止，'+(late.length?late.length+' 篇将逾期。':'全部达到交回条件，录用仍须终审。')+'</p>':'';
 openModal(closing?'提交五年评估':'核对并结算','<div class="headcheck11"><strong>'+esc(v.termLabel)+'</strong>'+interventionBtn11(v)+'</div>'+
 '<div class="term-grid"><div>核心课候补<b>'+fmt(v.waitlist)+' 人</b></div><div>机动经费<b>'+fmt(v.cash)+'</b></div><div>预计本期结余<b>'+delta7(v.finance.net)+'</b></div></div>'+
 (closing?'<p class="notice">本期末封存五年成绩。续任需进入前 '+v.cutoff+' 名，当前预测第 '+v.rank+' 名。</p>':'')+
 '<div class="checklist11 '+(n?'hasrisk11':'')+'"><h3>'+icon(n?'clock':'check-circle')+(n?'到期风险 · '+n+' 项':'本期暂无到期风险')+'</h3>'+note+revisions+risks.map(block).join('')+quick+'</div>'+
 (unavailable.length?'<details class="checkextras11"><summary>介入已用完 · '+unavailable.length+' 项本期无法办理</summary>'+unavailable.map(block).join('')+'</details>':'')+
 (other.length?'<details class="checkextras11" '+(n<=1?'open':'')+'><summary>本期机会 · '+other.length+' 项，可略过</summary>'+other.map(block).join('')+'</details>':'')+
 '<div class="dialog-actions"><button class="btn" data-main="close">继续安排</button><button class="btn btn-primary" data-main="commit">'+(closing?'封存并评估':n?'仍要结算':'确认结算')+'</button></div>');
}

function reportDelta7(old,v){
 const now=v.history.at(-1),prev=v.history.at(-2);
 if(!now)return '';
 const swing=prev?prev.rank-now.rank:0,closed=now.term%10===0;
 const marks=[['quality','代表作质量'],['phd','博士发展'],['teaching','本科教学'],['influence','学术影响'],['heritage','学术传承'],['service','社会贡献']];
 const shifts=prev?marks.map(([k,name])=>({name,change:Math.round((now[k]-prev[k])*10)/10}))
   .filter(x=>Number.isFinite(x.change)&&x.change!==0).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)).slice(0,2):[];
 const basis=prev?.term%10===0?'本届预测较上届封存':closed?'封存分较上期预测':'分项较上期';
 return '<div class="term-grid"><div>'+(closed?'封存':'本期')+'排名<b>第 '+now.rank+' 名'+(swing?' '+(swing>0?'↑':'↓')+Math.abs(swing):'')+'</b></div><div>'+(closed?'封存总分':'评估预测')+'<b>'+fmt(now.score)+'</b></div><div>期末账面余额<b>'+fmt(now.cash)+'</b></div></div>'+
 (shifts.length?'<div class="shifts11"><span>'+basis+'</span>'+shifts.map(x=>'<b class="'+(x.change<0?'down':'up')+'">'+x.name+' '+delta7(x.change)+'</b>').join('')+'</div>':'');
}
const departure11=f=>Math.min(f?.departAfter??Infinity,f?.retire??Infinity);
const departing11=(v,last)=>v.faculty.filter(f=>f.id!=='f2'&&departure11(f)>=v.term&&departure11(f)<=last&&departure11(f)<50).sort((a,b)=>departure11(a)-departure11(b));
const exitLabel11=f=>Game.date(departure11(f))+'末'+(f.departAfter<=f.retire?'转任':'退休');
function staffEffect11(v,f){
 const chairs=f.slots.filter(x=>x==='teach').length*24;
 const drafts=v.papers.filter(p=>p.leadId===f.id&&p.stage!=='录用');
 const pupils=v.students.filter(d=>d.mentorId===f.id);
 return {chairs,drafts,pupils};
}
function briefStaff11(v){
 if(v.ended||v.term<=1||v.term>=50)return '';
 const leaving=departing11(v,v.term+1);
 if(!leaving.length)return '';
 const link=(label,page,where)=>'<button class="link7" '+route7(page,where)+'>'+esc(label)+'</button>';
 const lines=leaving.map(f=>{
   const {chairs,drafts,pupils}=staffEffect11(v,f);
   const site=state.soc?.assets?.sites?.find(x=>x.lead===f.id&&x.trust);
   return '<div class="succession11"><div><strong>'+esc(f.name)+'</strong> · '+esc(exitLabel11(f))+'<small>'+(chairs?'按现排班，离任后每期减少 '+chairs+' 个课位':'本期未排课')+' · 在研 '+drafts.length+' 篇 · 在带 '+pupils.length+' 人</small></div>'+
      (drafts.length?'<div><span>主笔稿件</span>'+drafts.map(p=>link('《'+p.title+'》'+(p.successorId?' · 已指定接手人':''),'research','paper:'+p.id)).join(' ')+'</div>':'')+
      (pupils.length?'<div><span>改派导师</span>'+pupils.map(d=>link(d.name,'students','current:'+d.id)).join(' ')+'</div>':'')+
      (site?'<div><span>田野接班</span><button class="link7" data-soc="assets">'+esc(site.name)+' · '+(site.heir?'已安排回访':'查看接班人')+'</button></div>':'')+
     '</div>';
 }).join('');
 return '<section class="panel7 staffbrief11">'+heading7('users','近期人事交接',route7('league','market'),'补聘教师')+lines+
 '<p>交接只转移现有工作。'+(v.pendingHires.length?'已签约 '+v.pendingHires.length+' 人将在下学期到岗。':'签约后最快下学期到岗。')+'</p></section>';
}
function briefCapture11(v){
 const slots=state.baseline?.slots||[];
 const base=slots.reduce((n,[,k])=>n+k.filter(t=>t==='teach').length,0)*24;
 const relevant=v.papers.filter(p=>p.stage!=='录用');
 return {term:v.term,year:v.year,season:v.season,faculty:v.faculty,papers:relevant,
   sites:(state.soc?.assets?.sites||[]).map(x=>({...x})),focus:state.soc?.focus,
   promises:v.promises.map(p=>({...p})),assets:state.soc?.assets?.waves||0,
   people:[...v.students,...v.alumni.filter(d=>d.awaitingMarket||d.coached===v.term)].map(d=>({id:d.id,mentorId:d.mentorId,coached:d.coached})),
   base:slots.length?base:v.capacity,baseline:slots,waitlist:v.waitlist,requiredSeats:v.requiredSeats,
   capacity:v.capacity,lecturer:v.lecturer,finance:v.finance,admitted:v.admissionOpen?v.applicants.filter(a=>a.status==='admitted'):[],
   hires:v.pendingHires.map(f=>f.name),actions:[...(state.actionsLog||[])]};
}
function renewal11(v,a){
 const staff=departing11(v,a.term+10);
 const line=a.table[(a.cutoff||15)-1],difference=a.score-line.score;
 const gap=Math.abs(difference)<.05?'与本届续任线同分':(difference>0?'高于':'低于')+'本届续任线 '+fmt(Math.abs(difference))+' 分';
 const intro=gap+'。下一届须进入前 '+v.cutoff+' 名。';
 if(staff.length){
   return {title:'下一届 · 师资接续',text:intro+staff.map(f=>f.name+'将于'+exitLabel11(f)).join('，')+'。'+legacyWork12(v,staff),attrs:route7('league','market'),label:'查看招聘市场'};
 }
 const concerns=[
   ['phd','博士梯队','现有 '+v.students.length+' 名在读博士，留意毕业后的导师余量。','students','applicants','查看招生'],
   ['teaching','本科课务','现在有 '+v.waitlist+' 人候补，核对下届课表。','schedule','teaching','核对课位'],
   ['quality','代表作','新一届将重新累计成果，先核对手上的返修和在审稿。','research','paper','查看项目'],
   ['service','社会贡献','盘点田野联系和调查续访期限。',null,'data-soc="assets"','田野与调查'],
   ['influence','学术影响','核对在研项目的交流方向。',null,'data-soc="route"','查看办系方向'],
   ['heritage','学术传承','核对三处田野点的信任与接班安排。',null,'data-soc="assets"','查看田野点']
 ];
 const [,name,detail,page,focus,label]=v.students.length<7?concerns[0]:concerns.sort((x,y)=>a[x[0]]-a[y[0]])[0];
 return {title:'下一届 · '+name,text:intro+detail,attrs:page?route7(page,focus):focus,label};
}
function nextBrief11(v,a){
 if(v.ended)return null;
 if(a)return renewal11(v,a);
 const next=(text,attrs,label)=>({title:'下学期先看',text,attrs,label});
 if(v.finance.frozen||v.finance.balance+v.finance.net<0)
   return next('按新学期的安排，预计期末余额 '+fmt(v.finance.balance+v.finance.net)+'。'+(v.finance.frozen?'财务整改期间暂停新增资助和招聘。':''),route7('finance','ledger'),'核对收支');
 const urgent=typeof window.revisions11==='function'?window.revisions11(v).find(x=>x.risk):null;
 if(urgent)return next('《'+urgent.p.title+'》开学后当期截止。'+(urgent.noSlots?'主笔没有科研格。':'预计 '+fmt(urgent.expected)+' / 95，需补足进度。'),route7('research','paper:'+urgent.p.id),'检查返修');
 const appointment=v.promises.find(p=>p.kind==='meeting'&&p.due===v.term&&p.status==='待兑现');
 if(appointment)return next(appointment.name+'的辅导约定到期，记得留 1 次介入。',route7('students',(v.students.some(d=>d.id===appointment.person)?'current:':'market:')+appointment.person),'查看约定');
 const site=(state.soc?.assets?.sites||[]).find(x=>x.trust&&!x.heir&&v.faculty.some(f=>f.id===x.lead&&departure11(f)===v.term)&&v.term<50);
 if(site)return next(site.name+'负责人即将离任。提前安排共同回访，可避免仓促交接。','data-soc="assets"','安排交接');
 if(v.office.issue)return next('「'+v.office.issue.title+'」等待答复。未回复将默认选择“'+v.office.issue.defaultLabel+'”。','data-main="office"','打开来信');
 const dep=departing11(v,v.term)[0];
 if(dep)return next(dep.name+'将于'+exitLabel11(dep)+'。'+legacyWork12(v,[dep]),route7('league','market'),'查看补聘');
 if(v.waitlist>0)return next('按现排班，核心课仍有 '+v.waitlist+' 人候补，需要再开 '+Math.ceil(v.waitlist/24)+' 班。',route7('schedule','teaching'),'核对课位');
 const asset=state.soc?.assets;
 if(asset?.waves&&!asset.left&&v.term-asset.last<=2&&v.term<=47)return next('追踪调查可继续访问原样本，最迟在'+Game.date(Math.min(47,asset.last+2))+'启动。','data-soc="assets"','查看调查');
 if(v.admissionOpen&&v.students.length<7)return next('目前在读 '+v.students.length+' 人。新一轮申请已到，招生窗口在秋季结束。',route7('students','applicants'),'查看申请');
 return null;
}
function reportItems(events,old,v,assessment){
 const entries=[],t=old.term,sites=state.soc?.assets?.sites||[];
 const add=(weight,title,text,kind='')=>entries.push({weight,title,text,kind});
 const people=[...v.students,...v.alumni];
 const name=id=>[...old.faculty,...v.faculty].find(f=>f.id===id)?.name;
 const depart=new Set();
 const financial=events.find(e=>e.startsWith('到期审查仍有')||e.startsWith('刚性支出出现缺口')||e.startsWith('完成财务整改'));
 if(financial)add(110,'财务审查',financial,'warn');
 for(const p of v.promises){
   const before=old.promises.find(x=>x.id===p.id);
   if(p.status==='失约'&&before?.status==='待兑现')add(105,'未兑现辅导约定',p.name+'未能如约获得辅导，求职准备和信任受损。','warn');
   if(p.status==='已兑现'&&p.due===t&&p.kind!=='meeting'&&p.kind!=='fund')add(80,'承诺已兑现',p.name+' · '+p.text);
 }
 for(const f of old.faculty){
   if(v.faculty.some(n=>n.id===f.id))continue;
   depart.add(f.id);
   const associated=old.sites.filter(a=>a.lead===f.id&&a.trust>0);
   const transfer=associated.map(a=>{
     const x=sites.find(n=>n.name===a.name);if(!x)return '';
     const who=name(x.lead),prior=a.trust,passed=x.passed&&a.heir===x.lead;
     const work=f.slots.includes('research'),mentor=f.slots.includes('mentor');
     const usual=!work&&!mentor?-4:(work&&mentor)||[1,3].includes(old.focus)?1:-1;
     const daily=Math.min(100,Math.max(0,prior+usual))-prior,extra=x.trust-prior-daily;
     const story=!x.trust?a.name+'联系中断。':passed?'共同回访后，'+who+'接过了'+a.name+'的回访本。':a.name+'由'+(who||'新负责人')+'临时接手。';
     return story+'信任 '+prior+' → '+x.trust+'（日常 '+delta7(daily)+'，交接 '+delta7(extra)+'）。';
   }).join('');
   const pupils=v.students.filter(d=>old.people.some(o=>o.id===d.id&&o.mentorId===f.id));
   const papers=old.papers.filter(p=>p.leadId===f.id).map(p=>v.papers.find(x=>x.id===p.id&&x.stage!=='录用')).filter(Boolean);
   const detail=(pupils.length?pupils.length+' 名博士生转由'+pupils[0].mentorName+'指导。':'')+
     (papers.length?'《'+papers[0].title+'》'+(papers.length>1?'等 '+papers.length+' 篇稿件':'')+'由'+[...new Set(papers.map(p=>p.leadName))].join('、')+'接手。':'');
   const outcome=f.departAfter<=t?'转任'+(f.departTo||'外校'):'退休';
   add(associated.length?108:94,f.name+outcome,transfer+detail||'本学期完成离任交接。原排班每期承担 '+f.slots.filter(x=>x==='teach').length*24+' 个课位。',associated.some(a=>!a.heir)?'warn':'');
 }
 for(const a of old.sites){
   if(!a.trust||depart.has(a.lead))continue;
   const x=sites.find(n=>n.name===a.name);if(!x)continue;
   if(!x.trust||(a.trust>25&&x.trust<=25))add(100,a.name+(x.trust?'需要回访':'联系中断'),'信任 '+a.trust+' → '+x.trust+'。'+(v.ended?'':'可在田野与调查里'+(x.trust?'回访。':'重建联系。')),'warn');
   else if(x.heir&&old.actions.some(s=>s.includes('共同回访'+a.name)))add(84,a.name+'交接准备',name(x.heir)+'已与'+name(x.lead)+'共同回访。离任时再完成交接。');
 }
 for(const p of old.papers){
   const after=v.papers.find(x=>x.id===p.id);if(!after)continue;
   const title='《'+p.title+'》',aid=p.assisted===t?'已配助理。':'';
   if(p.stage==='返修'){
     const gain=Math.min(100,p.progress+p.plannedGain);
     const outcome=after.stage==='录用'?'按时交回，终审录用，质量 '+after.quality+'。':
       after.stage==='工作论文'?(gain>=95&&p.authorSlots>0?'已按时交回，终审退稿，可以改投。':(p.authorSlots?'进度不足 95。':'主笔没有科研时间。')+'返修逾期，已退回工作论文。'):'';
     if(outcome)add(outcome.includes('逾期')?101:aid?86:64,p.leadName+'的返修稿',title+' '+aid+'进度 '+fmt(p.progress)+' → '+fmt(gain)+'。'+outcome,outcome.includes('逾期')?'warn':'');
   }else if(p.stage==='在审'&&after.stage==='工作论文')add(53,'外审退稿',title+'回到工作论文阶段，可重新选择投稿目标。');
   else if(p.stage==='工作论文'&&after.stage==='在审')add(aid?71:41,'稿件已送审',title+' '+aid+'进入《'+after.submittedJournal+'》外审。');
 }
 for(const d of people){
   const coached=d.coached===t,placed=d.placement?.term===t,grad=d.term===t&&v.alumni.includes(d);
   if(!coached&&!placed&&!grad)continue;
   const training=coached?(d.development||[]).find(n=>n.term===t&&n.text.includes('让准备度从'))?.text:'';
   const spot=d.placement;
   const text=(training||'')+(grad?'已毕业，结束在读资助。':'')+(placed?'去向为'+spot.destination+'。'+(spot.reason||''):grad&&d.awaitingMarket?'春季继续参加求职。':!grad?'培养进度达到 '+fmt(d.progress)+'%。':'');
   const kept=v.promises.some(p=>p.kind==='meeting'&&p.person===d.id&&p.due===t&&p.status==='已兑现');
   add(kept?95:coached&&placed?91:coached?79:placed?66:54,d.name+(kept?' · 如约辅导':placed?' · 岗位匹配':grad?' · 博士毕业':' · 亲自辅导'),text);
 }
 if(old.base!==old.capacity||old.lecturer){
   const prev=Math.max(0,old.requiredSeats-old.base);
   const paused=old.papers.find(p=>['工作论文','返修'].includes(p.stage)&&p.authorSlots===0&&old.baseline.some(([id,slots])=>id===p.leadId&&slots.includes('research')));
   const change=old.faculty.filter(f=>old.baseline.some(([id,slots])=>id===f.id&&slots.filter(x=>x==='teach').length<f.slots.filter(x=>x==='teach').length));
   const labels=[...change.map(f=>f.id==='f2'?'你':f.name),...(old.lecturer?['临聘讲师']:[])];
   add(81,'本期课务调整',(labels.length?labels.join('、')+'增开课程。':'')+'与开学原课表相比，课位 '+old.base+' → '+old.capacity+'，候补 '+prev+' → '+old.waitlist+' 人。'+(paused?'《'+paused.title+'》本期暂停。':'')+(old.lecturer?'临聘讲师只负责本期，支出 '+fmt(old.finance.lecturer)+'。':''));
 }
 const wave=events.find(e=>e.startsWith('《家庭与社会变迁调查')&&e.includes('已入库'));
 if(wave)add(85,'追踪调查',wave);
 if(old.hires.length&&old.hires.every(n=>v.faculty.some(f=>f.name===n)))add(74,'新教师到岗',old.hires.join('、')+'已加入新学期的排班。');
 if(old.admitted.length)add(70,'博士招生',old.admitted.map(a=>a.name).join('、')+'接受了录取。本期新增资助支出 '+old.admitted.length+' 单位。');
 const letter=v.office.history.find(e=>e.term===t&&e.choiceLabel&&e.summary&&!old.faculty.some(f=>depart.has(f.id)&&f.name===e.person));
 if(letter)add(60,letter.title,letter.summary);
 add(10,'本科课务与收支','本期提供 '+old.capacity+' 个课位，'+(old.waitlist?old.waitlist+' 人仍在候补。':'选课需求全部满足。')+'经常性收支 '+delta7(old.finance.net)+'。');
 const next=nextBrief11(v,assessment);
 const top=entries.sort((a,b)=>b.weight-a.weight).slice(0,next?2:3);
 if(next)top.push({...next,kind:'next'});
 const rows=top.map(row=>'<div class="impact11 '+(row.kind||'')+'"><b>'+esc(row.title)+'</b><div>'+esc(row.text)+(row.attrs?' <button class="text-btn" '+row.attrs+'>'+esc(row.label)+' ›</button>':'')+'</div></div>').join('');
 return '<div class="brief11" aria-label="本期重点">'+rows+'</div>'+
 (events.length?'<details class="more-report full-report11"><summary>完整系务纪要 · '+events.length+' 条</summary><ul>'+events.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></details>':'');
}

function honorsNotice(v,term){
 if(term%2)return '';
 const winners=v.scholars.history.filter(r=>r.year===term/2);
 const ours=winners.filter(r=>r.school===v.boardName);
 const announcement=ours.length?ours.map(r=>r.name+'获「'+r.label+'」').join('，')+'。':'本年度共有 '+winners.length+' 位学者获选。';
 return '<p class="notice">'+esc(announcement)+' <button class="text-btn" data-route="league" data-focus="honors">查看本届人才荣誉</button></p>';
}
function progressNotice(v,assessment){
 const h=v.honors, pinned=h.endings.find(x=>x.id===h.pinned);
 const earned=h.recent.map(x=>x.title).join('、');
 return (earned?'<div class="notice">新成就 · '+esc(earned)+' <button class="text-btn" data-route="honors">查看获称事由</button></div>':'')+(assessment&&pinned?'<div class="notice">'+esc(pinned.title)+' · '+esc(pinned.progress)+'</div>':'')+(assessment?assessmentNote(assessment):'');
}
function assessmentNote(a){
 const line=a.cutoff||15, boundary=a.table[line-1];
 const scores=[['代表作质量',a.quality],['学术影响',a.influence],['学术传承',a.heritage],['社会贡献',a.service],['博士发展',a.phd],['本科教学',a.teaching]].sort((a,b)=>b[1]-a[1]);
 const near=a.table.filter(r=>!r.self&&Math.abs(r.rank-a.rank)<=1).slice(0,2).map(r=>r.name);
 return SocLegacy.html(a.socioReview)+'<p>续任线第 '+line+' 名 · 与分界线相差 '+fmt(a.score-boundary.score)+' 分。'+(near.length?'相邻院系有'+esc(near.join('、'))+'。':'')+'本届最高分项为'+scores[0][0]+'（'+fmt(scores[0][1])+'），最低为'+scores.at(-1)[0]+'（'+fmt(scores.at(-1)[1])+'）。</p>';
}
function commit(){
 undo7=null;
 const before=Game.view(state);
 if(before.ended)return ending();
 const old=briefCapture11(before),r=act('advance',{});
 if(!r.ok){closeModal();return toast(r.message)}
 const v=Game.view(state),rep=v.reports.at(-1),assessment=rep?.assessment;
 const grade=assessment?'<div class="grade11"><span class="report-grade">'+esc(assessment.grade)+'</span><b>第 '+assessment.cycle+' 届评估 · '+(v.ended?esc(v.ending):'成功续任')+'</b><span>续任线为前 '+assessment.cutoff+' 名</span></div>':'';
 const endingNote=!assessment&&v.ended?'<p class="notice">'+esc(v.ending)+'</p>':'';
 const hints=progressNotice(v,assessment);
 const offer12=assessment&&!v.ended&&Plans12.status(state)==='open';
 const closed12=assessment?.plan12||rep?.plan12;
 const current12=Plans12.active(state);
 const hit12=current12?.evidence.some(x=>x.term===rep.term);
 const plan12=hit12?goalRecord12(current12,true):'';
 const summary=reportItems(rep?.events||[r.message],old,v,assessment);
 openModal('第 '+old.year+' 学年'+old.season+' · 学期结算',
 reportDelta7(old,v)+grade+endingNote+(closed12?sealedPlan12(closed12):"")+
 (offer12?'<button class="jump12" data-main="jump12">'+icon('flag')+'为下一届选个五年目标 <span>可跳过</span>'+icon('chevron-down')+'</button>':'')+
 summary+plan12+memory12(rep)+
 honorsNotice(v,old.term)+socSummary(state)+hints+(offer12?goalChooser12():'')+
 '<div class="dialog-actions"><button class="btn" data-route="history">查看任期档案</button><button class="btn btn-primary" data-main="'+(v.ended?'ending':'close')+'">'+(v.ended?'查看最终履历':'进入下一学期')+'</button></div>');
}

function ending(){navigate(state.ended?'ending':'honors')}
function publicPlayUrl(loc){
 if(loc.protocol!=='https:'&&loc.protocol!=='http:')return '';
 return loc.origin+loc.pathname.replace(/index[.]html$/i,'');
}
const webGameUrl=publicPlayUrl(window.location);
document.querySelector('meta[property="og:url"]').content=webGameUrl;
if(webGameUrl)document.querySelector('meta[property="og:image"]').content=new URL('./campus.png',webGameUrl).href;
const gameShare = {
 title:document.querySelector('meta[property="og:title"]').content,
 text:document.querySelector('meta[property="og:description"]').content,
 url:webGameUrl
};
function shareCopyText(){
 return '《这个社会学系，交给你了》｜许老师明春退休，江湾村的田野做了三十年。校长的五年规划只有一句话，国际发文翻番。换你当系主任，第一学期怎么排？\n点开就能玩 '+gameShare.url;
}
function openShare(){
 const canShareLink=typeof navigator.share==='function' && (!navigator.canShare || navigator.canShare(gameShare));
 const credits='<p class="share-game-title">《'+esc(gameShare.title)+'》</p><p class="game-credit">作者：<b>yizhou_demog</b></p><p class="game-disclaimer">本游戏仅供娱乐。游戏中的院校、人物、人才称号和评估规则均为虚构。</p>';
 const online=gameShare.url?'<section><h3>分享游戏 · v1.4</h3><label class="share-label" for="play-link">试玩链接</label>'+
  '<input id="play-link" class="share-link" type="text" readonly value="'+esc(gameShare.url)+'">'+
  '<div class="share-buttons">'+(canShareLink?'<button type="button" class="btn btn-primary" data-main="system-share">分享链接</button>':'')+
  '<button type="button" class="btn '+(canShareLink?'':'btn-primary')+'" data-main="copy-link">复制链接</button>'+
  '<button type="button" class="btn" data-main="copy-post">复制微博文案和链接</button></div>'+
  '<textarea id="post-copy" aria-label="微博文案和链接" readonly rows="4" style="width:100%;margin-top:12px;padding:10px;line-height:1.65;border-radius:10px;border:1px solid var(--line);background:#f5f8ff;color:var(--ink)">'+esc(shareCopyText())+'</textarea>'+
  '<p>每个人的进度都保存在自己的浏览器里。分享链接不包含存档。</p></section>':'';
 const offline='<section id="mobile-offline-panel"><h3>把离线版发给朋友</h3><p data-mobile-status role="status"></p><p data-mobile-tip></p><div class="share-buttons" data-mobile-buttons></div></section>';
 const sections=online+offline;
 openModal('邀请朋友来当系主任','<div class="mobile-share">'+credits+sections+'</div>');
 MobilePlay.show(document.querySelector('#mobile-offline-panel'));
}
async function copyPlayLink(post=false){
 const field=document.getElementById(post?'post-copy':'play-link');
 if(!field)return;
 const copied=post?'微博文案和链接已复制':'试玩链接已复制';
 if(navigator.clipboard?.writeText){
  try{await navigator.clipboard.writeText(field.value);toast(copied);return;}catch{}
 }
 if(!field.isConnected)return;
 field.focus();field.select();field.setSelectionRange(0,field.value.length);
 try{if(document.execCommand('copy')){toast(copied);return;}}catch{}
 toast('已选中，请长按复制');
}
async function systemShare(){
 try{await navigator.share(gameShare)}
 catch(error){if(error?.name!=='AbortError')toast('可复制链接或微博文案分享')}
}
function settings(){openModal('存档与任期 · v1.4','<p class="game-credit">作者：yizhou_demog · 仅供娱乐</p><p>进度保存在当前浏览器。可导入 v1、v1.1、v1.2 和 v1.3 的社会学系版 JSON 存档。换浏览器、移动文件或清理缓存前，请先导出存档。</p><details class="manual11 edition12-notes"><summary>v1.4 更新说明</summary><p><b>第二届起，跨方法团队返修更快。</b>投稿时已开展跨方法合作、同时选择双向对话的稿件，从第 11 学期起，返修进度系数由 74.82% 提至 80%。写作速度、交回线、审稿概率和续任规则不变。</p><p><b>跨届分开算。</b>第 10 学期完成的工作保留原值，第 11 学期的返修按新规则推进。助理只在付费当期生效。</p><p><b>任期末和交接前。</b>查看项目可核对剩余时间和配助理能否赶上。同一主笔有多篇稿件时，本期录用带来的科研提升从下学期起影响其他稿件的进度。</p></details><div class="settings-list">'+(state.chair8?'<button class="btn" data-main="dossier8">我的档案</button><button class="btn" data-main="toggle8">'+(state.quiet8?'开启任期提示':'关闭任期提示')+'</button>':'')+'<button class="btn" data-main="title8">返回主菜单</button><button class="btn" data-main="export">导出存档</button><button class="btn" data-main="import">导入存档</button><button class="btn danger" data-main="new">开始新任期</button></div><input id="load-file" type="file" accept=".json,application/json" hidden>')}
function resetDialog(){Start8.create(false)}
function exportSave(){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify({format:1,state,honorsArchive:HonorsUI.exportArchive()})],{type:'application/json'}));a.href=u;a.download=gameShare.title+'-v1.4-主任任期-第'+Game.view(state).term+'学期.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2500);toast('存档已导出')}
let imported=null,importedArchive=null;
async function readFile(file){try{if(!file||file.size>8000000)throw Error();const j=JSON.parse(await file.text());if(j.format===5){toast("这是另一版本的存档。请从社会学系版的「存档设置」导出 JSON。");return;}if(j.state&&j.state.game!=='socio-1'){toast('仅支持社会学系版的 JSON 存档，原有进度未更改。');return;}if(j.format!==1||!valid(j.state))throw Error();imported=j.state;importedArchive=j.honorsArchive;const v=Game.view(imported);openModal('载入这份存档？','<p>第 '+v.year+' 学年'+esc(v.season)+'，已完成 '+v.reports.length+' 个学期。确认后将替换当前进度。</p>'+(!v.ended?'<p class="muted tiny">保留原有进度和已封存的成绩。第 11 学期起，符合跨方法与双向对话条件的稿件按 v1.4 规则返修。</p>':'')+'<div class="dialog-actions"><button class="btn" data-main="close">取消</button><button class="btn btn-primary" data-main="load">确认载入</button></div>')}catch{toast('无法读取该存档，请选择从游戏导出的 JSON 文件。')}}
document.addEventListener('click',e=>{const score=e.target.closest('[data-score11]');if(score)return toggleScore11(score);
 const route=e.target.closest('[data-route]');if(route){
 let id=route.dataset.route,focus=route.dataset.focus;
 if(id==='people'){LeagueUI.focus(focus==='market'?'applicants':focus||'team');id='league';}
 else if(id==='league'&&focus){
   if(focus==='honors')id='yearAwards';else if(focus==='ranking')id='scholarTable';else LeagueUI.focus(focus);
 }else if(id==='league')LeagueUI.focus('team');
 if(focus&&!['league','people'].includes(route.dataset.route)&&window.Panels?.focus)Panels.focus(id,focus.split(':')[0],focus.split(':')[1]);
 return navigate(id);
}
const btn=e.target.closest('[data-main]');if(!btn)return;if(btn.dataset.main==='close')return closeModal();switch(btn.dataset.main){
 case 'title8':return Start8.home();
 case 'goals12':return openGoal12();
 case 'jump12':case 'pick12':case 'choose12':return handleGoal12(btn);
 case 'dossier8':return dossier8();
 case 'class8':return firstClass8();
 case 'addClass8':return addClass8(btn.dataset.id,btn.dataset.confirm11==='yes');
 case 'dismiss8':state.tipDismiss8=state.term;save();return render();
 case 'toggle8':state.quiet8=!state.quiet8;save();render();return settings();
 case 'planner7':return planner7();
 case 'try7':return try7(+btn.dataset.idx,btn.dataset.confirm11==='yes');
 case 'undo7':return undoPlan7();
 case 'letters7':return letters7();
 case 'race7':return openRace7(btn.dataset.id);
 case 'raceSign7':if(act('challenge7',{id:btn.dataset.id}).ok)closeModal();return;
 case 'interventions11':return openInterventions11();
 case 'ic11-go':return interventionGo11(btn);
 case 'office':openOffice();break;case 'office-choice':{
 const result=act('officeChoice',{id:btn.dataset.issue,choice:btn.dataset.choice});
 if(result.ok){closeModal()}else{openOffice()}break;
}case 'more':more();break;case 'share':openShare();break;case 'system-share':systemShare();break;case 'copy-link':copyPlayLink();break;case 'copy-post':copyPlayLink(true);break;case 'guide':guide();break;case 'settings':settings();break;case 'new':resetDialog();break;case 'advance':case 'work-advance':confirmAdvance();break;case 'commit':commit();break;case 'assist11':case 'coach11':{const ans=act(btn.dataset.main==='assist11'?'assist':'coach',{id:btn.dataset.id});if(ans.ok)confirmAdvance();return;}case 'ending':ending();break;case 'export':exportSave();break;case 'import':document.querySelector('#load-file').click();break;case 'load':if(imported){if(state)HonorsUI.remember(state);Start8.leave();undo7=null;state=imported;imported=null;if(importedArchive)HonorsUI.importArchive(importedArchive);importedArchive=null;save();navigate('home');toast('已载入存档')}break}});
document.addEventListener('change',e=>{if(e.target.id==='opponent7')return openRace7(e.target.value);if(e.target.id==='load-file')readFile(e.target.files[0]);if(e.target.id==='mission')resetMission=e.target.value});
modal.addEventListener('click',e=>{if(e.target===modal)closeModal()});
document.addEventListener('keydown',e=>{if(modal.hidden)return;if(e.key==='Escape')return closeModal();if(e.key==='Tab'){const items=[...modal.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not([hidden]):not(:disabled),textarea,summary,a[href]')].filter(el=>el.getClientRects().length);if(!items.length)return;if(e.shiftKey&&(document.activeElement===items[0]||document.activeElement===modal.querySelector('.dialog'))){e.preventDefault();items.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus()}}});
window.addEventListener('storage',e=>{if(e.key===key){const newer=restore();if(newer){undo7=null;state=newer;if(Start8.active())return;closeModal();render();toast('已同步其他标签页的进度')}}});
document.querySelector('#crest').innerHTML='<svg viewBox="0 0 42 46" fill="none" aria-hidden="true"><path fill="#3454ba" d="M2 5L21 1 40 5v15q0 15-19 25Q2 35 2 20Z"/><path d="M6 8l15-3 15 3v12q0 12-15 20Q6 32 6 20Z" stroke="#7791e8" stroke-width=".9"/><path d="M9 16l12-6 12 6-12 6Z" fill="#ffda87"/><path d="M12 20v8l9 5 9-5v-8l-9 5z" fill="white"/><path stroke="#4464c3" stroke-width="1.6" d="M21 24v10"/><path d="M32 16v8" stroke="#ffda87" stroke-width="1.5"/></svg>';
// The prologue replays a separate, fixed spring on each visit. No career, archive
// or random number from the live Dongling game is read or stored here.
const Practice8 = (() => {
  function run(profile, step=0) {
    const s=Game.create('qixia-1'); s.prologue8=true;
    const [author,chair]=s.faculty, student=s.students[0], paper=s.papers[0];
    s.term=10;
    s.cash=40;
    s.reputation=95;
    s.undergradCohorts=[60,60,60,60];
    // Nine terms of sealed teaching, PhD performance and already accepted work.
    s.ledger.n=9;
    s.ledger.phd=9*93.6;
    s.ledger.teaching=9*90.5;
    s.ledger.works=[96,94,92,91,88,81,79,77].map((quality,i)=>({id:'q'+i,title:'前期成果 '+(i+1),quality}));
    s.previous=[96,90,94,91];
    const former=s.rivals.find(r=>r.name==='栖霞大学');
    if(former)Object.assign(former,{name:'东岭大学',scores:[65,56,61,64],anchor:62});
    Object.assign(chair,{name:profile.name,field:profile.field,role:'副系主任',slots:['admin','research','research']});
    Object.assign(author,{name:profile.name==='顾嘉宁'?'乔静宜':'顾嘉宁',role:'副教授'});
    Object.assign(paper,{title:'离村以后，谁还算村里人？',leadName:author.name,progress:55,target:'top',deadline:10});
    s.papers=[paper];
    s.students.forEach(d=>{const f=s.faculty.find(x=>x.id===d.mentorId);d.mentorName=f.name;d.field=f.field;});
    Object.assign(student,{name:profile.name==='夏时雨'?'方思齐':'夏时雨',progress:96,marketDraft:{term:9,paper:81},prep:44});
    function act(op,data){
      const res=Game.act(s,op,data);
      if(!res.ok)throw Error(res.message);
      return res;
    }
    if(step>=1)act('slot',{id:chair.id,index:2,kind:'teach'});
    if(step>=2)act('assist',{id:paper.id});
    if(step>=3)act('coach',{id:student.id});
    const view=Game.view(s), manuscript=view.papers[0];
    const details={wait:view.waitlist,teach:view.teachingScore,cash:view.cash,interventions:view.interventions,
      author:author.name,paper:paper.title,progress:manuscript.progress,gain:manuscript.plannedGain,
      student:student.name,prep:student.prep};
    const result=step>=4?act('advance').report.assessment:view;
    const {score,rank,grade,quality,influence,heritage,service,phd,teaching}=result;
    const destination=s.alumni.find(d=>d.id===student.id)?.destination||'';
    return {...details,score,rank,grade,quality,influence,heritage,service,phd,teaching,accepted:paper.stage==='录用',destination};
  }
  return {run};
})();

function portraitDesk8(v){
 if(!state.chair8)return '';
 const p=Profile8.normalize(state.chair8),f=v.faculty.find(x=>x.id==='f2');
 return '<button class="cast8" data-main="dossier8" title="查看我的学术档案" aria-label="我的学术档案，'+esc(p.name)+'">'+(f?FaceCard.avatar(state,f,'faculty'):Profile8.avatar(p,65))+'<span>'+esc(p.name)+'<small>我的档案</small></span>'+icon('chevron-right')+'</button>';
}
function dossier8(){
 const v=Game.view(state),p=Profile8.normalize(state.chair8),f=v.faculty.find(x=>x.id==='f2');
 const row=v.scholars.rows.find(x=>x.id==='f2'),age=f?People.profile(state,f,'faculty').age:65;
 const mine=v.papers.filter(x=>x.leadId==='f2'),ds=v.students.filter(x=>x.mentorId==='f2');
 const old=(state.office?.history||[]).filter(x=>x.story8);
 const letters=old.toReversed?old.toReversed():[...old].reverse();
 const pub=mine.filter(a=>a.stage==='录用').length;
 const person='<div class="mybio8">'+Profile8.avatar(p,age)+'<div><strong>'+esc(p.name)+'</strong>　'+age+' 岁 · '+esc(p.gender)+'<p>'+esc(p.field)+' · '+SocPeople.labels[p.method??0]+'　·　'+esc(row?.honor||'卓越社会学者')+'</p></div></div>';
 const past=state.honorBook?.awards?.qixia;
 openModal('我的学术档案',person+
  '<p>曾任栖霞大学社会学系副主任，先后入选青年社会学者和卓越社会学者。40 岁回到母校东岭。'+(past?'第 '+Math.ceil(past.term/2)+' 学年，你带东岭在正式评估中超越了栖霞。':'')+'</p>'+
  '<div class="term-grid"><div>学者综合排名<b>'+(row?'第 '+row.rank+' 名':'已离任')+'</b></div><div>主笔录用<b>'+pub+' 篇</b></div><div>在带博士<b>'+ds.length+' 人</b></div></div>'+
  (f?'<h3>本学期时间</h3><p>'+f.slots.map(x=>({admin:'行政（固定）',teach:'教学',research:'科研',mentor:'指导',service:'讲席工作'})[x]||'履约').join('　/　')+'</p>':'')+
  (mine.length?'<h3>主笔项目</h3>'+mine.map(x=>'<button class="office-choice" '+route7('research','paper:'+x.id)+'><strong>《'+esc(x.title)+'》</strong><span>'+esc(x.stage)+(x.stage==='录用'?' · 质量 '+fmt(x.quality):' · 进度 '+fmt(x.progress))+'</span></button>').join(''):'')+
  (ds.length?'<h3>指导中的博士生</h3><p>'+ds.map(d=>esc(d.name)+'（'+esc(d.stage)+'）').join('、')+'</p>':'')+
  (letters.length?'<h3>故人来信</h3>'+letters.map(x=>'<details class="letter7"><summary>'+esc(x.person)+' · '+esc(x.title)+'</summary><p>'+esc(x.body)+'</p><p class="fine7">'+esc(x.summary)+'</p></details>').join(''):'')+
  '<div class="dialog-actions"><button class="btn" data-route="scholarTable">学者排名</button><button class="btn btn-primary" data-route="schedule" data-focus="faculty:f2">我的排班</button></div>');
}
function prompts8(v){
 if(!state.chair8||state.quiet8||v.ended||v.term>10||state.tipDismiss8===v.term)return '';
 if(v.term===2&&v.pendingHires.length&&state.soc.assets.sites[0].heir||v.term===4&&v.scholars?.awardBoard?.chosen||v.term===9&&!v.papers.some(p=>p.stage!=='录用')&&!v.students.some(d=>d.stage==='求职'))return '';
 const line=v.term===1&&v.waitlist?['开学第一课','课表会一直沿用。只想临时加一班，可以比较临聘与调课。','比较安排','data-main="class8"']:
 v.term<=2&&state.soc.assets.sites[0].heir==null&&v.interventions>0?['许老师的田野笔记','退休前一起回江湾村，能让接班人少走些弯路。','安排交接','data-soc="assets"']:
 v.term===1&&admissionsAvailable(v)&&!v.admissionSeats.used?['秋季招生','申请人的方向和导师对口，指导就更有效。本期最多录取两人。','查看申请',route7('students','applicants')]:
 v.term===1?['结算前核对','可以先检查逾期风险，确认结算才会进入春季。','核对安排','data-main="advance"']:
 v.term===2?['许老师要退休了','新教师签约后下学期到岗。先看看接班人的条件，留意长期薪酬。','春季招聘',route7('league','rookies')]:
 v.term===3?['形成传统','看一眼三种传统的趋势。选好办系方向，下学期会自动沿用。','选择方向','data-soc="route"']:
 v.term===4&&v.interventions&&v.scholars?.awardBoard?.candidates?.length?['春季人才评审','符合条件的老师会自动参评。用一次主任介入，还可以推举一人。','查看荣誉',route7('yearAwards')]:
 v.term===5?['看一眼长账','聘人之前先看未来五年的收支。短期补贴到期后，工资还得照发。','查看预算',route7('finance','ledger')]:
 v.term===6?['看看对手','找出最接近的院系，比较六个分项。下一轮前两学期可以发起挑战。','对比实力','data-main="race7"']:
 v.term===7?['看看同行','本土同行和国际同行，对东岭的看法一致吗？','学界地图','data-soc="peers"']:
 v.term===9?['评估倒计时','还有两个学期。先检查论文期限和博士生的求职准备。','查看论文',route7('research','paper')]:
 v.term===10?['第一次独立评估','本学期结算后封存成绩。进入前 '+v.cutoff+' 名才能通过本轮评估。','看分项',route7('ranking')]:null;
 if(!line)return '';
 return '<aside class="hintbar8"><div><strong>'+esc(line[0])+'</strong> <span>'+esc(line[1])+'</span></div><button class="link7" '+line[3]+'>'+line[2]+icon('chevron-right')+'</button><button class="mute8" data-main="dismiss8" aria-label="收起本学期提示" title="收起本学期提示">'+icon('x')+'</button></aside>';
}
function firstClass8(){
 const v=Game.view(state);
 if(v.ended||v.term!==1||!v.waitlist)return planner7();
 const opts=[];
 const row=(title,action,params,after,note,risk='',short=false)=>{
   const delta=(k,label)=>'<span>'+label+'<b>'+fmt(v[k])+' → '+fmt(after[k])+'</b></span>';
   return '<button class="office-choice sch-class11" data-main="'+action+'" '+params+'><strong>'+esc(title)+'<small>'+ (short?'仅本期':'课表沿用至改回')+'</small></strong><span class="sch-metrics11">'+delta('waitlist','候补人数')+delta('cash','机动经费')+delta('teachingScore','本科教学分')+'</span><span>'+esc(note)+'</span>'+(risk?'<span class="sch-risk11">'+esc(risk)+'</span>':'')+'</button>';
 };
 for(const id of ['f2','f1','temp']){
  const f=v.faculty.find(x=>x.id===id),sim=clone7(state),idx=f?.slots.findIndex((k,i)=>k==='research'&&!f.lockedSlots.includes(i));
  if(id==='temp'?state.lecturer:!f||idx<0)continue;
  const action=f?'slot':'lecturer',params=f?{id,index:idx,kind:'teach'}:{};
  let res=Game.act(sim,action,params);
  if(!res.ok){opts.push('<p class="fine7">临聘讲师 · '+esc(res.message)+'</p>');continue}
  const after=Game.view(sim),papers=after.papers.filter(x=>x.leadId===id&&['工作论文','返修'].includes(x.stage));
  const cost=f?'第 '+(idx+1)+' 格科研 → 教学'+papers.map(p=>' · 本期'+(p.stage==='返修'?'返修':'论文')+' +'+fmt(p.plannedGain)).join(''):'临聘增加 24 个课位，不占用教师的科研或指导时间';
  opts.push(row(f?(id==='f2'?'我来上':f.name+'来上'):'临聘讲师','addClass8','data-id="'+id+'"',after,cost,Panels.scheduleRisk11(state,v,after).join('，'),!f));
 }
 drafts7=[plan7(v,'teach')];
 const whole=drafts7[0];
 if(whole.changes.length){
  const note=whole.changes.map(a=>a.name+' · '+labels7[a.from]+' → 教学').join('，');
  opts.push(row(whole.after.waitlist?'全系试排 · 增开 '+whole.changes.length+' 班':'全系试排 · 补足课位','try7','data-idx="0"',whole.after,note,whole.risk));
 }
 openModal('谁来多开一班？还差 '+Math.ceil(v.waitlist/24)+' 班','<p class="fine7">每班 24 个课位。点选即可安排，涉及风险会再确认。</p><div class="office-choices sch-classes11">'+opts.join('')+'</div><div class="dialog-actions"><button class="btn" data-route="schedule" data-focus="faculty:f2">自己排班</button><button class="btn btn-primary" data-main="planner7">试排全系课表</button></div>');
}
function addClass8(id,confirmed=false){
 const v=Game.view(state),f=v.faculty.find(x=>x.id===id),index=f?.slots.findIndex((k,i)=>k==='research'&&!f.lockedSlots.includes(i));
 if(state.term!==1||state.ended)return;
 if(id==='temp'){closeModal();if(!state.lecturer)act('lecturer');}
 else if(index>=0){
   const change={id,index,kind:'teach'},sim=clone7(state);
   if(!Game.act(sim,'slot',change).ok)return firstClass8();
   const risk=Panels.scheduleRisk11(state,v,Game.view(sim));
   if(!confirmed&&risk.length)return askSchedule11(risk.join('，'),'addClass8',{id});
   closeModal();act('slot',change);
 }
}
function former8(v){
 const c=v.mobility.external.find(x=>x.id==='league-r18-1'&&x.school==='栖霞大学'&&x.status==='open');
 return c&&v.office.history.some(r=>r.code==='colleague8')?'<button class="office-choice" data-route="league" data-focus="transfers"><strong>'+esc(c.name)+' · 在职引才</strong><span>这位栖霞旧同事目前仍可联系。查看竞聘条件。</span></button>':'';
}

// The prologue is a separate rehearsal. Only accepting the appointment writes a new career.
const Start8=(()=>{
 const el=document.getElementById('entry8'),dk='socio-chair-draft-v1';
 let draft,part='title',memory=null;
 const $=id=>document.getElementById(id);
 const crest=()=>'<span class="crest8">'+$('crest').innerHTML+'</span>';
 const arrow='<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>';
 const back=(id,label)=>'<button class="back8" data-go8="'+id+'">'+icon('chevron-right')+label+'</button>';
 const btn=(id,label,cl='prim8',ic='')=>'<button type="button" class="'+cl+'" data-go8="'+id+'">'+(ic?icon(ic):'')+label+'</button>';
 const face=(gender,avatar,age)=>Profile8.avatar({gender,avatar,name:'来宾',field:'历史社会学'},age);
 function loadDraft(){
  try{
   let r=JSON.parse(localStorage.getItem(dk));
   if(!r||!Number.isInteger(r.scene)||r.scene<0||r.scene>8||!r.p)return null;
   return {...clean(r),p:Profile8.normalize(r.p),scene:r.scene,seed:+r.seed||newSeed(),done:r.done===true&&r.scene>=1&&r.scene<=3,direct:false};
  }catch{return null}
 }
 function clean(d){
  return {mode:['mentoring','research','teaching'].includes(d.mode)?d.mode:'balanced',scenario:d.scenario==='rebuild'?'rebuild':'standard',difficulty:d.difficulty==='pressure'?'pressure':'standard'};
 }
 function keep(){
  if(part!=='story')return;
  memory=JSON.parse(JSON.stringify(draft));
  try{localStorage.setItem(dk,JSON.stringify(draft))}catch{}
 }
 function leave(){
  el.hidden=true;el.innerHTML='';document.body.classList.remove('intro8');
  main.removeAttribute('aria-hidden');main.removeAttribute('inert');part='game';closeModal();
 }
 function screen(p,html,reset=true){
  part=p;closeModal();document.body.classList.add('intro8');el.hidden=false;
  main.setAttribute('aria-hidden','true');main.setAttribute('inert','');
  el.className='front8 '+p+'8';el.innerHTML=html;
  if(reset){window.scrollTo(0,0);el.focus({preventScroll:true})}
 }
 function home(){
  const r=memory||loadDraft();
  const current=state?Game.view(state):null;
  const name=state?.chair8?.name||'林书衡';
  const info=current?(current.ended?'查看离任履历':'第 '+current.year+' 学年 · '+current.season+'学期'):'';
  const recent=current?btn('continue','<span>继续游戏<small>'+esc(name)+' · '+info+'</small></span>'+arrow,'gold8 recent8'):'';
  const resume=r?btn('resume','<span>继续序章<small>'+esc(r.p.name)+' · '+(r.scene>=6?'东岭的邀请':'离开栖霞之前')+'</small></span>'+arrow,recent?'ghost8 recent8':'gold8 recent8'):'';
  screen('title','<div class="cover8"><div class="shell8"><div class="caph8"><div class="caption8">'+crest()+'<span>东岭大学　社会学系</span></div><div class="nav8">'+btn('import','导入存档','link8','archive')+'<button class="link8" data-main="share">'+icon('share')+'分享</button></div></div>'+
   '<div class="startcol8"><div class="eyebrow8">学术生涯模拟经营</div><h1>这个社会学系，<br><em>交给你了</em></h1><p>三十年的田野笔记，一纸五年聘书。<br>你会把东岭带向何处？</p><div class="choices8">'+recent+resume+
   '<div class="choicepair8">'+btn('create','新的学术生涯'+arrow,recent||resume?'ghost8':'gold8')+btn('direct','直接赴任','simple8')+'</div></div></div>'+
   '<footer><span>yizhou_demog　·　v1.4</span><span>院校及人物均属虚构　仅供娱乐</span></footer></div></div>');
 }
 function create(direct){
  draft={p:Profile8.normalize({name:'林书衡',gender:'男',avatar:0,field:'经济社会学'}),direct,seed:newSeed(),scene:0,done:false,...clean({})};
  editor();
 }
 function portraits(){
  const p=draft.p;
  $('pick8').innerHTML=Array.from({length:12},(_,i)=>'<button type="button" class="portrait8" aria-label="头像 '+(i+1)+'" data-go8="portrait" data-num="'+i+'" aria-pressed="'+(i===p.avatar)+'">'+Profile8.avatar({...p,avatar:i})+'</button>').join('');
 }
 function preview(){
  const p=draft.p;
  $('large8').innerHTML=Profile8.avatar(p);
  $('signature8').textContent=p.name.trim()||'未署名';
  $('discipline8').textContent=p.field;
  $('project8').textContent='《'+Profile8.title(p)+'》';
  el.querySelectorAll('[data-go8=gender]').forEach(b=>b.setAttribute('aria-pressed',b.textContent===p.gender));
  el.querySelectorAll('[data-go8=portrait]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.num===p.avatar));
 }
 function editor(){
  const p=draft.p;
  screen('edit','<div class="frame8"><div class="cap8">'+back('title','主菜单')+'<span>这个社会学系，交给你了</span></div>'+
   '<div class="creator8"><aside class="id8"><div class="camp8"></div><div class="idstamp8">'+crest()+' 栖霞大学 <i>教职工证</i></div><div class="identity8"><div id="large8"></div><div><h2 id="signature8"></h2><p>40 岁　·　教授　·　博士生导师</p><b>社会学系副系主任</b></div></div>'+
   '<div class="study8"><small>研究领域</small><strong id="discipline8"></strong><small>在研论文</small><strong id="project8"></strong></div><div class="idfoot8">FACULTY　/　SOCIOLOGY <i></i></div></aside>'+
   '<section class="form8"><div class="formhead8"><h1>学者档案</h1>'+btn('roll','随机生成','thin8','pen')+'</div>'+
   '<div class="name8"><label>姓名<input id="name8" value="'+esc(p.name)+'" maxlength="12" autocomplete="off" placeholder="输入姓名"></label><div>性别<div class="gen8">'+btn('gender','男','pick8')+btn('gender','女','pick8')+'</div></div></div>'+
   '<div class="label8">头像</div><div id="pick8" role="group" aria-label="选择头像"></div>'+
   '<div class="soc-fields"><label>研究领域<select id="disciplineSelect8">'+Profile8.fields.map(f=>'<option '+(p.field===f?'selected':'')+'>'+esc(f)+'</option>').join('')+'</select></label>'+
   '<label>研究专长<select id="methodSoc">'+SocPeople.labels.map((k,i)=>'<option value="'+i+'" '+(p.method===i?'selected':'')+'>'+k+'</option>').join('')+'</select></label></div>'+
   '<div class="hint8">专长会影响你的研究和指导。系里的方向可以另选。</div>'+
   '<details class="options8"><summary>任期设置 <span id="setting8"></span></summary><div class="setup8">'+
    '<label>上任任务<select id="mode8"><option value="balanced">均衡发展</option><option value="research">研究突破</option><option value="teaching">本科重建</option><option value="mentoring">博士培养</option></select></label>'+
    '<label>接任情景<select id="scenario8"><option value="standard">常规系务</option><option value="rebuild">弱系重建 · 第 18 名</option></select></label>'+
    '<label>续任要求<select id="diff8"><option value="standard">普通 · 前 15</option><option value="pressure">高压 · 最终前 13</option></select></label></div></details>'+
   '<div class="actions8">'+btn(draft.direct?'appoint':'begin', (draft.direct?'直接赴任':'进入序章')+arrow)+btn(draft.direct?'begin':'appoint',draft.direct?'体验序章':'跳过序章','thin8')+'</div>'+
   '<div class="hint8">'+(state?'新任期开始前可保留或导出原存档。':'序章约 3 分钟。两种方式的入职待遇相同。')+'</div></section></div></div>');
  $('mode8').value=draft.mode;$('scenario8').value=draft.scenario;$('diff8').value=draft.difficulty;
  summary();portraits();preview();
 }
 function summary(){
  Object.assign(draft,clean({mode:$('mode8').value,scenario:$('scenario8').value,difficulty:$('diff8').value}));
  $('setting8').textContent=[$('mode8').selectedOptions[0].textContent,draft.scenario==='rebuild'?'重建':'常规',draft.difficulty==='pressure'?'高压':'普通'].join(' · ');
 }
 function check(){
  if(part!=='edit')return true;
  const nm=($('name8').value||'').trim();
  if(!nm){$('name8').focus();toast('请在档案上签个名。');return false}
  if(!nm.replace(/[<>&`"\s]/g,'')){toast('请填写姓名');return false}
  draft.p=Profile8.normalize({...draft.p,name:nm,method:+$('methodSoc').value,field:$('disciplineSelect8').value});
  if(!draft.p.name){toast('请填写姓名');return false}
  summary();return true;
 }
 function start(){
  if(!check())return;
  if(state){
   openModal('确认接任东岭大学社会学系主任？','<p>开始新任期将替换本机当前进度。原有成就保留，想回顾整段任期可以先导出存档。</p><div class="settings-list"><button class="btn" data-main="export">导出原存档</button></div><div class="dialog-actions"><button class="btn" data-main="close">返回</button><button class="btn btn-primary" data-go8="confirm">开始新任期</button></div>');
  }else beginJob();
 }
 function clear(){
  memory=null;try{localStorage.removeItem(dk)}catch{}
 }
 function beginJob(){
  const d=draft;
  const next=Game.create(d.seed,d.mode,{scenario:d.scenario,difficulty:d.difficulty,profile:d.p});
  if(state)HonorsUI.remember(state);
  state=next;undo7=null;clear();leave();save();navigate('home');
 }
 function continueJob(){
  if(!state)return home();
  leave();save();navigate(state.ended?'ending':'home');
 }
 const headers=['离开栖霞之前','空出来的一格','最后一次小修','上场之前','提交学科评估','保住了','两封来信','回去，还是留下？','一把旧钥匙'];
 function story(n,done=false){
  draft.scene=n;draft.done=done;
  const p=draft.p,name=esc(p.name),school=n===8?'东岭大学':'栖霞大学';
  const who=(id)=>{
   let [v,t,about]=id===1?[face('男',7,62),'许承平','东岭大学 · 你的本科老师']:id===2?[Profile8.avatar(p),name,'栖霞大学 · 社会学系副系主任']:[face('男',4,58),'章明远','栖霞大学 · 社会学系主任'];
   return '<div class="speaker8">'+v+'<div><b>'+t+'</b><small>'+about+'</small></div></div>';
  };
  const next=(s='继续')=>btn('next',s+arrow);
  const prev=()=>back(n===0?'edit':'prev',n===0?'修改档案':'上一步');
  let a='',foot='',kind='',art='',subtitle='',whoid=0;
  const practice=n>=1&&n<=4;
  if(n===0){
   subtitle='评估前的最后一个春季';
   a='<div class="prose8"><p>'+name+'教授，坐。</p><p>校长说，这次评估，咱们只管做好自己。</p><p>我问他，什么叫做好自己？他说，跟前两次一样。</p><p>来，最后一个学期你主持。我陪你把这四件事过一遍。</p></div><div class="fine8">你今年 40 岁，是栖霞大学社会学系的副主任，曾入选「青年社会学者」。全系已连续两届排名第一。距离本轮评估，只剩最后一个学期。</div>';
   foot=next('接过课表');
  }else if(practice){
   const i=n-1,d=Practice8.run(p,i+(done?1:0)),old=done?Practice8.run(p,i):d;
   const tab=['排班与科研','研究项目','博士培养','学科评估'];
   const xt=['本科教学　15%','代表作　30%　·　学术影响　15%','博士发展　20%','五年一轮　·　20 个系'];
   const prompt=[
    '《社会调查方法》还有 24 人候补。再不开班，他们就要调查选课制度了。',
    '审稿人问，那些搬走的人怎么想？得有人把三十份回访记录整理出来。',
    '她在工厂待了三年。试讲只有四十分钟，昨天讲到下课，厂门还没进去。',
    '前九学期的成绩已经入账。把这学期的工作交上去，看看咱们守住了没有。'
   ];
   const exp=[
    '在「排班与科研」点选教员的时间格。每格教学增加 24 个课位。你的行政时间固定，另外两格可以在教学、科研和指导之间调配。',
    '到「排班与科研 → 研究项目」配助理。主笔须留科研时间，达到 95 可交回，录用由期刊决定。',
    '在「博士培养」里安排陪练。每学期两次主任介入，过期不累积。博士进展和去向都会影响成绩。',
    '五年里只看最好的三项成果，专著和追踪调查也算。影响看本土和国际，传承与社会贡献各占一成。'
   ];
   const meter=(label,before,after,unit='')=>'<div><small>'+label+'</small><b>'+(before!==after?'<s>'+fmt(before)+'</s> '+arrow:'')+fmt(after)+unit+'</b></div>';
   const stats=(b,c)=>'<div class="meters8">'+b+c+'</div>';
   const cmd=(str)=>btn('apply',str, 'prim8 action8', 'plus');
   const badge=(str)=>'<p class="success8">'+icon('check-circle')+str+'</p>';
   let task='';
   if(i===0){
    task='<div class="paper8">'+Profile8.avatar(p)+'<div><b>'+name+'　·　你</b><small>每学期三格时间</small></div></div><div class="slots8"><span>行政 · 固定</span><span>科研</span>'+(done?'<span class="applied8">教学 ✓</span>':btn('apply','科研 → 教学','target8'))+'</div>'+
     stats(meter('核心课候补',old.wait,d.wait,' 人'),meter('本期本科教学分',old.teach,d.teach))+
     (done?badge('学生全部选上了课。你留给论文的时间只剩一格。'):'<div class="instruction8">点选蓝色时间格，亲自多开一个班。</div>');
   }else if(i===1){
    const gain=x=>Math.min(100,Math.round((x.progress+x.gain)*10)/10);
    task='<div class="article8"><b>《'+esc(d.paper)+'》</b><small>'+esc(d.author)+' 副教授 · 主笔科研 1 格 · 本期截止</small></div>'+
     stats(meter('机动经费',old.cash,d.cash),meter('预计返修进度 · 需 95',gain(old),gain(d)))+
     (done?badge('能赶上截止日了。录用会提升影响，最好的三项成果计入代表作。'):cmd('拨付研究助理经费 · 2 单位'));
   }else if(i===2){
    task='<div class="paper8">'+face('女',2,27)+'<div><b>'+esc(d.student)+'　·　应届博士</b><small>学术求职　/　春季巡讲</small></div></div>'+
     stats(meter('剩余介入',old.interventions,d.interventions,' 次'),meter('求职准备度',old.prep,d.prep))+
     (done?badge('试讲结束了。多出来的二十分钟，终于可以留给提问。'):cmd('安排模拟报告 · 1 次介入'));
   }else{
    task='<div class="review8">'+[['本科教学','24 个新课位'],['论文返修','已安排助理'],['博士培养','完成模拟报告']].map(([k,x])=>'<div>'+icon('check-circle')+k+'<span>'+x+'</span></div>').join('')+'</div>'+btn('assess','提交五年评估'+arrow,'prim8 action8');
   }
   subtitle='春季学期　/　'+tab[i];
   art='<div class="steps8">'+tab.map((t,k)=>'<div class="'+(k===i?'present8':k<i?'finished8':'')+'"><i>'+(k<i?'✓':'0'+(k+1))+'</i>'+t+'</div>').join('')+'</div>';
   kind=' working8';
   a='<p class="line8">'+prompt[i]+'</p><div class="lab8">'+task+'</div><div class="weight8">'+xt[i]+'</div><div class="why8">'+exp[i]+'</div>';
   foot=done?next(n===3?'核对评估材料':'下一项'):'';
  }else if(n===5){
   const d=Practice8.run(p,4);
   subtitle='本轮学科评估结果';
   a='<p class="line8">“不错，保住了。” 他把成绩单推给你。“你以后就会知道，有些地方拿第一，只能叫保住了。”</p>'+
    '<div class="result8"><div><b>第 '+d.rank+' 名 <i>'+esc(d.grade)+'</i></b><span>综合得分　<strong>'+fmt(d.score)+'</strong></span></div>'+
    [['代表作质量',30,d.quality],['博士发展',20,d.phd],['本科教学',15,d.teaching],['学术影响',15,d.influence],['学术传承',10,d.heritage],['社会贡献',10,d.service]].map(([k,w,v],i)=>'<div class="bar7 color7-'+i+'"><span>'+k+' '+w+'%</span><div><i style="width:'+v+'%"></i></div><b>'+fmt(v)+'</b></div>').join('')+'</div>'+
    '<p class="why8">新增的课位消化了全部候补。'+(d.accepted?'返修稿也收到了录用通知。':'返修稿已按期交回。')+(d.destination?esc(d.student)+'的去向是'+esc(d.destination)+'。':'')+'</p>';
   foot=next('查收来信');
  }else if(n===6){
   kind=' mail8';subtitle='暑假第一天　/　收件箱';whoid=-1;
   a='<article class="notice8">'+icon('award')+'<div><strong>入选「卓越社会学者」</strong><small>人才评审委员会　·　08:30</small><p>经同行推荐及专家评议，您已获选。请在五个工作日内提交证明材料，共 17 项。</p></div></article>'+
    '<article class="letter8"><strong>有件事，想听听你的意见</strong><small>许承平　·　东岭大学　·　22:17</small><div class="prose8"><p>'+name+'，恭喜！在名单里看到你，比我自己当年评上还高兴。</p><p>你读本科那年，东岭还排全国前三。如今带你下乡的那几个老师，系里只剩我了。</p><p>明春我退休。学校想请你回来，接任系主任。</p><p>江湾村来电话了。他们问，今年暑假咱们还去不去？</p></div></article>';
   foot=next('去找章主任');
  }else if(n===7){
   subtitle='离开前的那场谈话';
   a='<div class="prose8"><p>东岭的事，我听说了。</p><p>留在栖霞，过几年你大概就能坐到我这个位置。</p><p>去东岭，你得想清楚一件事。十年后，别人提起东岭，会想起你们做过什么研究？</p><p>那趟去江湾的车，还在老站发吗？</p></div>'+
    '<div class="fine8">东岭大学聘书　·　社会学系主任<br>五年一聘，最多五届。个人荣誉随你赴任，原校的评估成绩与经费留在栖霞。</div>';
   foot=next('接受聘任，前往东岭');
  }else{
   kind=' return8';subtitle='第一章　/　秋季开学前一天';whoid=1;
   a='<p class="why8">许老师把三样东西推到你面前。一把钥匙，一摞田野笔记，一份校长签了字的五年规划。</p><div class="prose8"><p>规划里写着，五年内，国际期刊发文量从两篇翻到四篇。</p><p>这摞笔记，记了江湾村三十年。最底下那本，你的字。</p><p class="last8">“明年谁回村，谁出国，谁留下来想问题，得你排班了。”</p></div>';
   foot=btn('appoint','接过钥匙，开始任期'+arrow);
  }
  screen('story','<div class="frame8"><div class="cap8">'+back('title','主菜单')+'<span>'+(n===8?'东岭大学':'序章 · 离开栖霞之前')+'</span>'+(n<8?btn('appoint','跳过序章','thin8'):'')+'</div>'+
   '<section class="scene8'+kind+'"><aside><div class="camp8"></div><div class="tag8">'+crest()+school+'</div><div class="place8"><span>'+subtitle+'</span><h1>'+headers[n]+'</h1>'+art+'</div></aside>'+
   '<section class="text8">'+(whoid<0?'':who(whoid))+a+'<div class="foot8">'+(done?back('undo','撤回操作'):prev())+foot+'</div></section></section></div>');
  keep();
 }
 function go(b){
  switch(b.dataset.go8){
   case 'title':return home();
   case 'create':return create(false);
   case 'direct':return create(true);
   case 'continue':return continueJob();
   case 'import':$('import8').value='';return $('import8').click();
   case 'resume':draft=memory?JSON.parse(JSON.stringify(memory)):loadDraft();return draft?story(draft.scene,draft.done):home();
   case 'edit':return editor();
   case 'roll':{
    let rd=a=>a[Math.floor(Math.random()*a.length)];
    draft.p={name:rd(Array.from('沈顾陆夏程林徐周梁宋江许'))+rd(['慕秋','之南','怀远','明澄','以安','思源','知意','清和','若宁','书怀','允恒','令仪']),gender:rd(['男','女']),avatar:Math.floor(Math.random()*12),field:rd(Profile8.fields)};
    $('name8').value=draft.p.name;$('disciplineSelect8').value=draft.p.field;$('methodSoc').value=draft.p.method;portraits();return preview();
   }
   case 'gender':draft.p.gender=b.textContent;portraits();return preview();
   case 'portrait':draft.p.avatar=+b.dataset.num;return preview();
   case 'begin':if(check())story(0);return;
   case 'appoint':return start();
   case 'confirm':return beginJob();
   case 'next':return story(draft.scene+1);
   case 'prev':return story(draft.scene-1,draft.scene>=2&&draft.scene<=4);
   case 'apply':return story(draft.scene,true);
   case 'undo':return story(draft.scene,false);
   case 'assess':return story(5);
  }
 }
 el.addEventListener('input',e=>{if(e.target.id==='name8'){draft.p.name=e.target.value;preview()}});
 el.addEventListener('change',e=>{if(part!=='edit')return;
  if(e.target.id==='methodSoc'){draft.p.method=+e.target.value;preview()}else if(e.target.id==='disciplineSelect8'){draft.p.field=e.target.value;preview()}else summary();
 });
 $('import8').addEventListener('change',e=>readFile(e.target.files[0]));
 document.addEventListener('click',e=>{const b=e.target.closest('[data-go8]');if(b&&b.isConnected)go(b)});
 return {home,create,leave,clear,active:()=>part!=='game'};
})();

// These are explanations of current evidence, not a second scoring model.
// These displays are read-only. A slot forecast is conditional on acceptance,
// and never replaces the weighted, partially observed forecast used by Game.
const seats13=()=>[...(state.ledger?.works||[])].sort((a,b)=>b.quality-a.quality).slice(0,3);
function third13() { return Number(seats13()[2]?.quality)||0 }
function extra13(q,floor) { return Math.max(0,q-floor)/10 }
function comparison13(r){
 if(!r.within||r.handover)return '';
 const floor=third13(),g=extra13(r.high,floor);
 return ' · '+(g?'若达上限，代表作最多贡献 +'+fmt(g)+' 分':'无法提高当前三席均分');
}
function portfolio13(v){
 const ready=seats13(),floor=third13();
 const rows=[0,1,2].map(i=>{
  const w=ready[i],title=w?(w.kind==='data'?w.title.replace(/^家庭与社会变迁调查 · /,'追踪调查 · '):'《'+w.title+'》'):'空席';
  return '<li'+(!w?' class="vacant13"':'')+'><span>'+['一','二','三'][i]+'</span><span>'+esc(title)+'</span><strong>'+fmt(w?.quality||0)+'</strong></li>';
 }).join('');
 const heading=ready.length===3?'第三席 '+fmt(floor)+' 分':'空缺 '+(3-ready.length)+' 席';
 let extra='';
 if(!v.ended){
   const q=95;
   extra='<div class="estimate13"><label>假设新成果质量 <output>'+q+'</output><input aria-label="假设新成果质量" type="range" min="0" max="100" value="95" data-quality13 data-floor="'+floor+'"></label>'+
   '<span aria-live="polite">总分 <b>+'+fmt(extra13(q,floor))+'</b></span></div>'+
   '<p class="aside13">仅试算替换第三席带来的封存总分变化，其他分项保持不变。</p>';
 }
 return '<div class="seat13"><div><b>本届代表作</b><span>'+heading+'</span></div><ol>'+rows+'</ol>'+extra+'</div>';
}
main.addEventListener('input',e=>{
 const input=e.target.closest('[data-quality13]');if(!input)return;
 const box=input.closest('.estimate13');
 box.querySelector('output').textContent=input.value;
 box.querySelector('b').textContent='+'+fmt(extra13(+input.value,+input.dataset.floor));
});
function horizon13(v){
 const a=state.soc.assets, end=v.cycle*10, t=v.term, pending=a.left>0;
 if(v.ended)return '';
 const latest=end-3, terms=[];
 if(pending){
    const date=t+a.left-1;
    terms.push('第 '+(a.waves+1)+' 轮预计第 '+date+' 学期入库'+(date>end?'，计入下届':''));
    if(date+4<=end)terms.push('紧接着续访，下一轮最早第 '+(date+4)+' 学期入库');
 }else if(t<=latest){
   const renew=a.waves&&t-a.last<=2;
   const when=renew?Math.min(a.last+2,latest):latest;
   terms.push('要计入本届，最迟第 '+when+' 学期'+(renew?'续访原样本':'启动调查'));
   if(renew&&when<latest)terms.push('错过续访仍可重新抽样');
 }else terms.push(end===50?'新调查已赶不上任期结束':'现在启动调查将计入下届');
 return terms.join('。')+'。';
}
function doctorate13(v){
 const n=v.students.length,free=v.admissionSeats?.remaining||0;
 if(v.ended)return '各学期按培养开始时的在读人数计算，7 人时规模系数达到上限。';
 const when=v.admissionOpen?(free?'本期还有 '+free+' 个资助名额。':'本期两个资助名额已用完。'):(v.term<50?'下学期秋招。':'本任招生已结束。');
 const size=n<7?'少于 7 人会影响本期博士发展分。':'规模系数已满，继续扩招需留意指导负担。';
 return size+when+(v.term<50?'每增加 1 人，在读期间每学期多支出 1 单位。':'');
}
function departures13(v){
 const leaving=departing11(v,Math.min(v.term+1,49));
 const people=leaving.map(f=>({f,...staffEffect11(v,f)})).filter(x=>x.chairs>0);
 return people;
}
function teaching13(v){
 if(v.ended)return '';
 return departures13(v).map(({f,chairs})=>f.name+'将于'+exitLabel11(f)+'，若沿用排班且无人补课，此后每期少 '+chairs+' 个课位。').join('');
}
// A single line is shown only when a decision is timely. It opens the
// existing score detail rather than putting a second checklist on the desk.
function signal13(v){
 if(v.ended||v.term<=2||state.quiet8)return '';
 const gap=3-seats13().length,a=state.soc.assets,n=v.students.length,leaving=departures13(v);
 const tag=(k,text)=>'<button type="button" class="signal13" data-insight13="'+k+'">'+icon('info')+'<span>'+esc(text)+'</span>'+icon('chevron-right')+'</button>';
 if(leaving.length){
   const item=leaving[0];
   return tag('teaching',item.f.name+'将于'+exitLabel11(item.f)+'，按现排班需补 '+item.chairs+' 个课位');
 }
 if(n<7&&v.admissionOpen&&v.admissionSeats?.remaining&&v.cash>=1&&!state.frozenSince){
   return tag('phd','在读 '+n+' 人，规模影响培养分。本期还能招 '+v.admissionSeats.remaining+' 人');
 }
 if(gap>0&&v.cycleTerm>=6)return tag('quality','代表作还缺 '+gap+' 席，'+(a.left&&v.cycleTerm+a.left<=11?'本轮调查预计第 '+(v.term+a.left-1)+' 学期入库':'查看本届能赶上的成果'));
 if(v.cycleTerm===1){
   if(n<7)return tag('phd','在读 '+n+' 人，检查近期招生和指导负担');
   const date=a.left?v.term+a.left-1:v.term+3;
   return tag('quality','本届三席重新累计，'+(a.left?'在途调查预计第 '+date+' 学期入库':'从本期启动调查，本届最多入库两轮'));
 }
 return '';
}
main.addEventListener('click',e=>{
 const el=e.target.closest('[data-insight13]');if(!el)return;
 const button=main.querySelector('[data-score11="'+el.dataset.insight13+'"]');
 if(!button)return;
 button.focus({preventScroll:true});
 if(button.getAttribute('aria-expanded')!=='true')toggleScore11(button);
 const panel=main.querySelector('.evidence11');
 if(panel)panel.scrollIntoView({block:'center',behavior:'instant'});
});

function evidence11(v,key){
 const a=state.soc.assets,z=state.soc,field='data-soc="assets"',work=state.ledger.works||[],due=revisions11(v), live=v.papers.filter(p=>p.stage!=='录用');
 const ordered=live.filter(x=>!x.rev13?.handover&&x.earliestTerm&&x.earliestTerm<=v.term+10-v.cycleTerm).sort((a,b)=>a.earliestTerm-b.earliestTerm);
 const target=due[0]?.p||ordered[0]||live[0];

 const g=v.students.filter(d=>!v.faculty.find(f=>f.id===d.mentorId)?.slots.includes('mentor'));
 const smallIntake=!v.ended&&v.students.length<7&&v.admissionOpen&&v.admissionSeats?.remaining&&!state.frozenSince&&v.cash>=1;
 const seeking=v.students.filter(d=>d.stage==='求职'),r=live.find(p=>p.target==='report'),free=live.find(p=>p.stage==='工作论文');
 const follow=live.filter(p=>p.stage!=='工作论文').length;
 const values={
  quality:['按本届前三项成果的平均质量计分，空席按 0 分计。封存前的预测还参考上届表现。',v.ended?'本任的成果记录已封存。':('按现排班，'+ordered.length+' 篇在研稿有机会赶上本届。'+horizon13(v)),target?'查看'+(v.faculty.find(f=>f.id===target.leadId)?.name||target.leadName||'主笔')+'的稿件':'查看调查进度',target?route7('schedule','paper:'+target.id):field],
  phd:['本届综合各学期的培养进展、在读规模和毕业去向，规模加成在 7 人时达到上限。','在读 '+v.students.length+' 人，求职阶段 '+seeking.length+' 人。'+(g.length?g.length+' 人本期缺少指导时间。':'')+doctorate13(v),g.length?'给'+(v.faculty.find(f=>f.id===g[0].mentorId)?.name||'导师')+'调课':smallIntake?'查看秋季招生':seeking.length?'检查求职准备':v.admissionOpen?'查看秋季招生':'查看在读档案',g.length?route7('schedule','faculty:'+g[0].mentorId):route7('students',smallIntake?'applicants':seeking.length?'current:'+seeking[0].id:v.admissionOpen?'applicants':'current')],
  teaching:['五年本科教学分综合各学期的课位供给与教学质量。','本期 '+v.capacity+' 个课位，'+v.waitlist+' 人候补，本期本科教学分 '+fmt(v.teachingScore)+'。'+teaching13(v),v.waitlist?'试排补足课位':departures13(v).length?'查看离任教师排班':'查看课务安排',v.waitlist?'data-main="planner7"':route7('schedule',departures13(v).length?'faculty:'+departures13(v)[0].f.id:'teaching')],
  influence:['本土与国际影响中，较强的一项占 72%，另一项占 28%。','本土 '+fmt(v.local)+'，国际 '+fmt(v.world)+'。'+follow+' 篇稿件已锁定本次投稿方向，调整方向只影响后续工作。','比较办系方向','data-soc="route"'],
  heritage:['传统的深度与广度、系内凝聚力、田野延续和追踪调查共同计分。','定量 '+fmt(z.trad[0])+' · 质性 '+fmt(z.trad[1])+' · 理论 '+fmt(z.trad[2])+'。凝聚力 '+fmt(z.cohesion)+'，持续联络 '+a.sites.filter(x=>x.trust>0).length+' 处。','检查田野交接',field],
  service:['研究报告、追踪调查、本土工作与田野联系都会积累社会贡献。','任内已有 '+(z.reports||0)+' 份报告、'+a.waves+' 轮调查。'+(r?'《'+r.title+'》正在推进。':a.left?'下轮调查还需 '+a.left+' 学期。':free?'工作论文可比较改投报告的代价。':'暂时没有可以改投的稿件。'),r?'看在研报告':free?'比较报告与期刊':'查看追踪调查',r||free?route7('schedule','paper:'+(r||free).id):field]
 };
 return values[key];
}
function toggleScore11(el){
 const key=el.dataset.score11,v=Game.view(state),expanded=el.getAttribute('aria-expanded')==='true';
 main.querySelectorAll('.evidence11').forEach(x=>x.remove());
 main.querySelectorAll('[data-score11]').forEach(b=>b.setAttribute('aria-expanded','false'));
 if(expanded)return;
 const data=evidence11(v,key);if(!data)return;
 const [source,now,label,action]=data;
 el.setAttribute('aria-expanded','true');
 const card=el.closest('.gp-subcard');
 const host=card?.lastElementChild||el;
 host.insertAdjacentHTML('afterend','<div role="region" aria-label="分项依据和建议" class="evidence11"><p>'+esc(source)+'</p>'+(key==='quality'?portfolio13(v):'')+'<p>'+esc(now)+'</p><button class="link7" '+(v.ended?route7('history'):action)+'>'+esc(v.ended?'查阅任期纪要':label)+icon('chevron-right')+'</button></div>');
 const panel=host.nextElementSibling;
 if(panel.getBoundingClientRect().bottom>window.innerHeight-80)panel.scrollIntoView({block:'center',behavior:'instant'});
}
function socDesk(v){
 const z=state.soc,a=SocAssets.view(state),s=z.assets;
 const item=(id,symbol,title,note,sub,k='')=>'<button data-soc="'+id+'" class="'+k+'"><i>'+icon(symbol)+'</i><span><b>'+esc(title)+'</b><small>'+esc(note)+'</small><small class="socMore11">'+esc(sub)+'</small></span>'+icon('chevron-right')+'</button>';
 const renewal=s.waves&&!s.left&&v.term-s.last<=2&&v.term<=47&&!v.ended;
 const note=a.due==='追踪调查可续访'&&renewal?'续访剩 '+(Math.min(s.last+2,47)-v.term+1)+' 学期':a.due||(a.sites+' 个点 · '+(a.survey?'还需 '+a.left+' 学期':a.waves+' 轮调查'));
 return '<section class="soc-desk" aria-label="社会学系">'+
 item('route','flag',v.ended?'同行印象':'办系方向',v.ended?v.niche:Soc.fm[z.focus]+' · '+Soc.rm[z.reach],['定量','质性','理论'].map((x,i)=>x+' '+fmt(z.trad[i])).join(' · '))+
 item('assets','calendar-days','田野与调查',note,s.sites.map(x=>x.name.slice(0,2)+' '+fmt(x.trust)).join(' · '),a.due?'due':'')+
 item('peers','landmark','学界地图','本土第 '+v.localRank+' · 国际第 '+v.worldRank,'同行印象 · '+v.niche)+'</section>';
}
function guide11(entries){
 const due=revisions11(Game.view(state));
 const rows=[
 ['候补怎么办','每班增加 24 个课位。试排可以比较调课的损失，临聘只管本期。','data-main="planner7"'],
 ['返修差一点','95 点且主笔有科研时间才能交回。先调课，再看助理能否补足。',due.length?revisionTarget11(due[0]):route7('schedule','paper')],
 ['谁来接田野','负责人离任前共同回访，提前确定接班人。','data-soc="assets"'],
 ['为什么掉名次','同时对照本系六项分数和第 '+Game.view(state).cutoff+' 名的得分变化。',route7('ranking')]
 ];
 const sections=[['home','系务总览',[0,1,18,2,6]],['schedule','排班与科研',[4,17,7,8,3]],['students','博士培养',[9,10]],['league','师资与引才',[12,13,14]],['finance','财务与声望',[11]],['ranking','评估与履历',[16,18,5,19,15]]];
 const current=['scholarTable','yearAwards'].includes(page)?'league':archivePages.includes(page)?'ranking':page;
 const byTitle=entries.filter(x=>x[0]!=='你也是教员');
 if(entries[0][0]==='你也是教员')byTitle.unshift(entries[0]);else byTitle.unshift(null);
 const intro=rows.map(([title,note,act])=>'<button class="helpLink11" '+(state.ended?route7('history'):act)+'><strong>'+esc(title)+icon('chevron-right')+'</strong><span>'+esc(note)+'</span></button>').join('');
 const text=sections.map(([id,name,ids])=>'<details class="manual11" '+(id===current?'open':'')+'><summary>'+name+'</summary>'+ids.map(i=>byTitle[i]).filter(Boolean).map(([t,b])=>'<h4>'+esc(t)+'</h4><p>'+esc(b)+'</p>').join('')+'</details>').join('');
 openModal('新主任上任手册','<div class="guideGrid11">'+intro+'</div>'+text+'<p class="muted tiny">进度保存在当前浏览器。换设备或移动文件前，请先导出存档。</p><div class="dialog-actions"><button class="btn btn-primary" data-main="close">返回游戏</button></div>');
}

function socSummary(s){return '<div class="soc-note"><b>'+Soc.fm[s.soc.focus]+' · '+Soc.rm[s.soc.reach]+'</b><small>'+String(s.soc.note||'').split('　').map(x=>'<span>'+esc(x)+'</span>').join('')+'</small></div>'}
const socFoot=(label,first,second='data-main="close"',yes='完成')=>'<div class="dialog-actions"><button class="btn" '+first+'>'+label+'</button><button class="btn btn-primary" '+second+'>'+yes+'</button></div>';
let socDraft=null;
function socRoute(){
 const z=state.soc;
 socDraft={focus:z.focus,reach:z.reach};
 const group=(key,names)=>'<div class="soc-options" role="group" aria-label="'+(key==='focus'?'研究侧重':'学术交流')+'">'+names.map((t,i)=>'<button type="button" data-soc="choose" data-key="'+key+'" data-i="'+i+'" aria-pressed="false">'+t+'</button>').join('')+'</div>';
 openModal('办系方向','<div class="soc-route"><div class="soc-kicker">'+esc(Soc.player(state).niche)+'<span>当前特色 · 随积累变化</span></div>'+
 '<h3>研究侧重</h3>'+group('focus',Soc.fm)+'<div class="s-hint" id="s-focus"></div>'+
 '<h3>学术交流</h3>'+group('reach',Soc.rm)+'<div class="s-hint" id="s-reach"></div>'+
 (state.term<=10?'<div class="s-legend">校长寄望 · 国际期刊 '+(z.international||0)+' / 4 篇　不影响续任资格</div>':'')+
 '<div id="s-outlook"></div>'+
 '<details><summary>什么会改变学系的特色？</summary><p>教师专长、科研与指导时间、博士课程都会逐渐改变三种传统。保持强项也需要人手。跨方法合作要求至少两个方向各有 1 格有效投入，且凝聚力不低于 45。科研、指导、教学每格分别折算 1、0.48、0.18。</p><p>定量调查完成后，定量写作加快。至少两处田野点且平均信任达到 60，质性研究进度加快。理论传统达到 68 后，高质量理论成果可形成原创概念。侧重理论时最快每 3 学期产生一个，其他方向要 5 学期。可在研究项目里选择学术专著或研究报告。</p><p>本土和国际影响分别积累，长期疏于经营会回落。投稿后，方法和交流方向随稿件锁定，退稿后可重选。研究侧重对团队当期工作速度的影响持续生效。跨方法合作与双向对话同时生效的稿件，首届返修系数为 74.82%，第二届起为 80%。跨届时按实际返修的学期分段计算。</p></details></div>'+
 socFoot('取消','data-main="close"','data-soc="apply"','采用并沿用'));
 socPreview();
}
function socPreview(){
 const {focus:k,reach:h}=socDraft,z=state.soc;
 for(const b of modal.querySelectorAll('[data-soc="choose"]'))b.setAttribute('aria-pressed',String(socDraft[b.dataset.key]===+b.dataset.i));
 const hints=['定量项目推进更快。追踪调查能形成连续数据，也要预留续访经费。','质性项目推进更快。田野点更容易维持，交接前记得带新人回访。','理论项目推进更快。适合写专著、提出新概念，需要给作者留足时间。',Soc.mixed(state)?'合作提升凝聚力和成果质量。团队需要协调，写作和返修较慢。':'合作条件不足。先让两个方向各有 1 格有效投入，凝聚力达到 45。'];
 const aim=['本土影响和社会贡献增长较快，国际联系会逐渐减弱。','优先积累国际影响，本土联系需要靠田野与报告维持。','两边都能积累影响，单边增幅小，写作和返修约慢 13%。'];
 document.getElementById('s-focus').textContent=hints[k];
 document.getElementById('s-reach').textContent=k===3&&h===2&&Soc.mixed(state)?
   '兼顾本土与国际影响。两种方向同时生效时，写作按 74.82% 推进。'+(state.term<11?'返修首届也按 74.82%，第 11 学期起提高到 80%。':'第二届起，返修按 80% 推进。'):aim[h];
 const sim={...state,soc:{...JSON.parse(JSON.stringify(z)),...socDraft},ledger:{...state.ledger,works:[...state.ledger.works]}};
 SocAssets.tick(sim,[]);Soc.tick(sim,[]);
 const next=sim.soc;
 const names=['定量','质性','理论','本土','国际'],after=[...next.trad,next.local,next.world];
 document.getElementById('s-outlook').innerHTML='<div class="s-legend"><b>按现排班预计</b> 未计新录用与来信</div><div class="s-preview">'+[...z.trad,z.local,z.world].map((x,i)=>'<div>'+names[i]+'<b>'+fmt(x)+'</b><small class="'+(after[i]<x?'down':'')+'">'+delta7(after[i]-x)+'</small></div>').join('')+'</div><div class="s-legend">凝聚力 '+fmt(z.cohesion)+'　·　另有 '+Soc.crowd(state,k)+' 系侧重'+Soc.fm[k]+'</div>';
}
function socPeers(sort='rank'){
 const v=Game.view(state),x=state.soc;
 const sKeys=[['rank','综合'],['localRank','本土'],['worldRank','国际']];
 const rows=[...v.rankings].sort((a,b)=>a[sort]-b[sort]);
 const box='<div class="soc-atlas"><b>东岭 · '+esc(v.niche)+'</b><p>本土第 '+v.localRank+'　国际第 '+v.worldRank+'　综合第 '+v.rank+'</p>'+
 '<div class="soc-options">'+sKeys.map(([k,t])=>'<button data-soc="peers" data-sort="'+k+'" aria-pressed="'+(sort===k)+'">'+t+'排名</button>').join('')+'</div>'+
 '<details><summary>竞争和评估如何计算？</summary><p>同方向有 7 个或更多对手时，招聘该类学者的门槛增加 1 点。最多 3 个对手时，门槛降低 0.5 点，成果质量略有提升。自身传统达到 80，门槛再降低 0.5 点。换届落选的对手会转向竞争较少的方向。</p><p>学术影响取本土和国际中较高一项的 72%，加另一项的 28%。传承取决于传统强度、凝聚力、田野点和历轮调查。田野、追踪、研究报告与专著有利于社会贡献。正式续任看综合排名。</p></details>'+
 '<div class="soc-ranking"><div><span>名次</span><span>院系 / 特色</span><span>本土</span><span>国际</span><span>综合</span></div>'+
 rows.map(r=>'<div class="'+(r.self?'here':'')+'"><strong>'+r[sort]+'</strong><span>'+esc(r.name)+'<small>'+esc(r.niche)+'</small></span><span>'+fmt(r.local)+'</span><span>'+fmt(r.world)+'</span><span>'+fmt(r.score)+'</span></div>').join('')+'</div></div>';
 openModal('学界地图',box+socFoot('同行印象','data-soc="goals"'));
}
function socAssets(){
 const a=state.soc.assets;
 let body=SocAssets.html(state,Game.view(state));
 if(state.term===47&&a.waves&&!a.left&&state.term-a.last<=2)body=body.replace(/续访期限还剩 [0-9]+ 学期。错过需重新抽样。/,'本期是任内最后一次续访机会。');
 openModal('田野与追踪调查',body);
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-soc],[data-asset]');if(!b||!state)return;
 const x=b.dataset;
 if(x.asset){
  const old=modal.querySelector('.sheet-scroll')?.scrollTop||0;
  const r=Game.act(state,'asset',{id:x.asset});
  if(r.ok){save();render();socAssets();const body=modal.querySelector('.sheet-scroll');if(body)body.scrollTop=old;}
  toast(r.message);return;
 }
 switch(x.soc){
  case 'assets':socAssets();
   if(x.wave13)modal.querySelector('.sa-panel')?.scrollIntoView({block:'center',behavior:'instant'});
   return;
  case 'route':if(!state.ended)return socRoute();return openModal('同行印象',SocLegacy.goals(state)+socFoot('学界地图','data-soc="peers"'));
  case 'choose':socDraft[x.key]=+x.i;return socPreview();
  case 'apply':closeModal();return act('direction',socDraft);
  case 'peers':return socPeers(x.sort);
  case 'goals':return openModal('同行印象',SocLegacy.goals(state)+socFoot('学界地图','data-soc="peers"'));
 }
});

tplIcons(document);state=restore();Start8.home();
})();
