/* Department decisions are tied to a named faculty member, an open term and a dated contract. */
(function (root) {
  "use strict";

  function book(s) {
    if (!s.office) s.office = {issue:null, history:[], reputationLog:[], poolInfo:null};
    return s.office;
  }

  function adjustReputation(s, delta, source) {
    const before = s.reputation;
    const balance = Math.round(Math.max(0, Math.min(100, before + delta)) * 100) / 100;
    const change = Math.round((balance - before) * 100) / 100;
    if (change) book(s).reputationLog.push({term:s.term, source, change, balance});
    s.reputation = balance;
    return change;
  }

  function hashDraw(seed, key) {
    let h = 2166136261;
    for (const c of String(seed) + "/" + key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  }

  function sample(s, choices, key) {
    return choices[Math.floor(hashDraw(s.seed, key) * choices.length)];
  }

  function freezePool(s) {
    const reputation = s.reputation;
    const chance = Math.max(.04, Math.min(.8, (reputation - 12) / 110));
    function apply(list, kind) {
      // Choose the outreach slot before drawing its outcome. Slot identity is not a quality signal.
      const person = sample(s, list, kind + "-outreach-slot-" + s.term);
      if (!person) return null;
      const attracted = hashDraw(s.seed, kind + "-outreach-draw-" + s.term) < chance;
      person.poolBonus = attracted ? 5 + Math.floor(5 * hashDraw(s.seed, person.id + "-pool")) : 0;
      return person.id;
    }
    book(s).poolInfo = {
      reputation,
      boostedFacultyId:apply(s.candidates.filter(c => !c.alumId), "faculty"),
      boostedApplicantId:apply(s.applicants, "student")
    };
  }

  function fiscalDate(term) {
    return "第" + Math.ceil(term / 2) + "学年" + (term % 2 ? "秋" : "春") + "季";
  }

  function dutyLocked(f, term, index) {
    const duty = f.serviceDuty;
    return !!duty && duty.start <= term && term <= duty.end && duty.index === index;
  }

  function canPledge(s, f, duration) {
    return !!f && f.id !== "f2" && !f.departAfter && f.retire >= s.term + duration
      && f.reliefUntil <= s.term && (!f.serviceDuty || f.serviceDuty.end <= s.term)
      && s.term + duration <= 50;
  }

  function reviewRetention(s) {
    for(const f of s.faculty){
      if(f.id==="f2"||f.retire<=s.term)continue;
      const last=f.retention;
      if(last?.term===s.term)continue;
      const honor=root.Scholars.honours(s,f.scholarId||f.id).length>0;
      const benchmark=(f.role==="教授"?5:f.role==="副教授"?4:2)+(honor?1:0);
      const focus=f.skill.indexOf(Math.max(...f.skill));
      const reasons=[];
      if((f.promotionPay?.amount||f.salary)+1<benchmark)reasons.push("期薪低于同职级学者参考薪资 "+benchmark+" 单位");
      if(focus!==0&&f.slots.every(k=>k==="teach"))reasons.push("本期承担三格授课，专长方向缺少时间");
      if(s.promises.some(p=>p.person===f.id&&p.kind==="relief"&&p.due>=s.term&&!f.slots.includes("research")))reasons.push("本期承诺的研究时间没有兑现");
      const streak=reasons.length?(last?.term===s.term-1?last.streak:0)+1:0;
      const openness=streak>=2?"思迁":streak===1?"观望":"稳固";
      f.retention={term:s.term,status:openness,streak,reason:reasons.join("，")||"目前薪资与分工符合岗位预期",benchmark};
    }
  }

  function retain(s,id,choice) {
    const f=s.faculty.find(f=>f.id===id), issue=book(s).issue;
    if(s.ended||s.frozenSince||!f||s.term>=50||!s.interventions||s.retainedTerm===s.term||!["观望","思迁"].includes(f.retention?.status)||f.retire<=s.term+1||f.departAfter||issue?.facultyId===id) return {ok:false,message:"这项主动挽留当前不可用。"};
    if(choice==="raise"){
      if(f.promotionPay)return {ok:false,message:"已有待生效的调薪。"};
      f.promotionPay={from:s.term+1,amount:f.salary+1};
      s.promises.push({id:"retain-salary-"+s.term+"-"+id,kind:"office-raise",person:id,name:f.name,due:s.term+1,status:"履行中",text:"下学期起期薪增加 1 单位"});
    }else if(choice==="relief"&&canPledge(s,f,2))bindDuty(s,f,"research",reliefSlot(f),2);
    else return {ok:false,message:"现有合同无法容纳这项承诺。"};
    s.retainedTerm=s.term;s.interventions--;
    const message="已与"+f.name+"谈妥"+(choice==="raise"?"调薪":"两学期研究时间")+"，在下一次结算复核留任意愿。";
    s.actionsLog.push(message);return {ok:true,message};
  }

  function findPoach(s, history) {
    const people = s.faculty.filter(f => canPledge(s, f, 2) && f.retention?.status==="思迁"
      && !history.some(x => x.type === "poach" && x.facultyId === f.id && s.term-x.term < 10));
    if(!people.length)return null;
    const f = sample(s, people, "poach-person-" + s.term), compensation=root.AcademicMarket.compensation(f,s.term);
    const allowance=3+compensation+2*(f.salary+1);
    const rivals=s.rivals.filter(r=>r.staff<12&&r.cash>=allowance);
    if(!rivals.length)return null;
    const oldDept=s.chair8&&rivals.find(r=>r.id==="r18");
    const r=oldDept && hashDraw(s.seed,"alma/"+s.term)<.28 ? oldDept : sample(s,rivals,"poach-rival-"+s.term);
    const school8=!!(s.chair8&&r.id==="r18");
    return {type:"poach",story8:school8,title:school8?"栖霞的来电":"竞争院校发来聘约",facultyId:f.id,person:f.name,compensation,signingFee:3,v6:true,
      rivalId:r.id,rival:r.name,defaultChoice:"release",defaultLabel:"同意下学期转任"};
  }

  function findDonation(s) {
    const donors = s.alumni.filter(a => !a.academic && a.matched && a.destination);
    if (s.reputation < 55 && !donors.length) return null;
    const alum = sample(s, donors, "donor-" + s.term);
    const possible = s.faculty.filter(f => canPledge(s, f, 3) && ["副教授","教授"].includes(f.role));
    if (!possible.length) return null;
    const ordered = possible.sort((a,b) => hashDraw(s.seed, a.id + "-chair-" + s.term)
      - hashDraw(s.seed, b.id + "-chair-" + s.term));
    return {type:"donation", title:"系友捐赠意向书", person:alum ? alum.name : "东岭社会学系校友会",
      sponsor:alum?.destination || "", facultyIds:ordered.slice(0,2).map(f => f.id),
      defaultChoice:"small", defaultLabel:"接受无附加条件的 5 单位捐赠"};
  }


  // Campus mail is separate from the regular retention/donation calendar.
  // Roll once at term opening. IDs, quoted choices and reply dates survive export.
  function openTerm(s) {
    openRoutine(s);
    const o=book(s), t=s.term;
    if(s.ended || t<2 || t>48 || o.issue)return;
    // No story draws in legacy saves or in the tutorial.
    if(s.chair8 && !s.prologue8){
      const xu=s.faculty.find(f=>f.id==="f8" && f.retire===t && !f.departAfter);
      const seenCode=code=>o.history.some(r=>r.code===code);
      const start=(code,person,title,body,plans)=>{
        const options=plans.map(([label,fx],i)=>({id:"pick"+i,label,fx})),last=options.at(-1);
        o.issue={story8:true,id:code+"-"+t,type:"rare",code,person,category:person,title,body,options,due:t,
          defaultChoice:last.id,defaultLabel:last.label};
      };
      if(xu && !seenCode("xu8")){
        start("xu8","许承平","许老师的最后一课",
          "许老师来还钥匙，口袋里还装着一截粉笔。“这学期就退了。想拿江湾的老笔记，给大一的学生上一课。教务处说，退休纪念课也得写教学目标。”他把空表推到你面前。",
          [["亲自和他合上一课",{time:1,fid:"f2",teach:1}],
           ["把老讲义印给新生",{cash:-1,rep:1}],
           ["填上「让学生敢于问第二个问题」",{}]]);
        return;
      }
      // One invitation at most. Use the ordinary archive, deadline and default-choice rules.
      if(t>=11 && t<=15 && !seenCode("zhang8") && hashDraw(s.seed,"zhang8/"+t)<.13){
        const draft=s.papers.find(p=>p.leadId==="f2" && p.stage==="工作论文" && p.progress<44);
        start("zhang8","章明远","附件「最后一稿_最终版_3」",
          "章明远发来一份你们在栖霞没写完的手稿。“当初说等不忙了再接着写。当年我们把不再返乡的人都算成了失访。现在想想，最该研究的恰恰是他们。”"+
          (draft?"旧数据恰好能用在你主笔的《"+draft.title+"》里。":"他想约你和东岭的年轻老师一起读一读。"),
          [[draft?"核对原始数据，补进自己的工作论文":"和章老师重查失访名单",
             draft?{time:1,pid:draft.id,progress:12}:{time:1,fid:"f2",research:1}],
           ["请他到东岭讲讲研究的弯路",{cash:-2,rep:1.5}],
           ["建议把文件改名为「初稿」",{}]]);
        return;
      }
    }
    const seen=o.history.filter(x=>x.type==="rare");
    const gap=t-(seen.at(-1)?.term||0);
    if(gap<2 || seen.some(x=>x.due===t))return;
    const chance=gap>=7?.36:.22;
    if(hashDraw(s.seed,"mail/open/"+t)>=chance)return;
    const pool=campusMail(s).filter(x=>!seen.some(y=>y.code===x.code));
    const fieldMail=pool.filter(x=>x.code.startsWith("soc-"));
    const selectField=fieldMail.length&&(!seen.some(x=>x.code?.startsWith("soc-"))||hashDraw(s.seed,"soc-mail/"+t)<.42);
    const letter=sample(s,selectField?fieldMail:pool,"mail/topic/"+t);
    if(!letter)return;
    const last=letter.options.at(-1);
    o.issue={...letter,id:"mail-"+t,type:"rare",due:t,person:letter.category,
      defaultChoice:last.id,defaultLabel:last.label};
  }

  function campusMail(s){
    const mail=[], t=s.term;
    const chooseOne=(arr,k)=>sample(s,arr,"mail/"+k+"/"+t);
    const C=(label,fx={},later=null)=>({label,fx,later});
    const L=(delay,chance,yes,yNote,no={},nNote="未获批准。")=>({delay,chance,yes,yNote,no,nNote});
    const E=(code,category,title,body,...options)=>mail.push({code,category,title,body,
      options:options.map((c,i)=>({...c,id:"pick"+i}))});
    const faculty=chooseOne(s.faculty.filter(f=>f.retire>t+1&&!f.departAfter),"faculty");
    const teacher=chooseOne(s.faculty.filter(f=>f.retire>t+1&&f.slots.includes("teach")&&f.skill[0]<98),"teacher");
    const draft=chooseOne(s.papers.filter(p=>p.stage==="工作论文"&&p.progress<44),"draft");
    const rev=chooseOne(s.papers.filter(p=>p.stage==="返修"&&p.progress<94&&p.deadline<50),"rev");
    const review=chooseOne(s.papers.filter(p=>p.stage==="在审"),"review");
    const junior=chooseOne(s.students.filter(d=>!d.marketDraft&&d.progress<70),"junior");
    const senior=chooseOne(s.students.filter(d=>d.progress>=65&&d.prep<90),"senior");
    const alum=chooseOne(s.alumni.filter(a=>a.matched&&a.destination),"alum");


    if(s.soc){
      E("soc-chair","江湾村","村里也要一份",
        "村支书收到一篇英文论文，问能不能换成中文。村里上次读到自己的故事，还是在县志的自然灾害篇。",
        C("带回村里逐段讨论",{time:1,local:3},L(2,75,{qual:3},"村民改了十四处。最要紧的一处，两个化名其实是同一个人。",{local:1},"没谈成。大家忙着帮隔壁村修桥。")),
        C("印双语小册寄回去",{cash:-2,local:1,world:2}),
        C("先寄一份中文摘要"));
      E("soc-denom","调查中心","消失的夜班工人",
        "园区白天入户，发现全体居民都上白班。厂里的人事主管建议把调查员留到晚上八点再看看。",
        C("补做夜间抽样",{cash:-2,quan:3,local:1}),
        C("亲自跟一班夜车",{time:1,qual:2},L(1,70,{local:3},"夜班工人的通勤地图让园区多开了一班车。",{},"夜车没等你。司机比问卷更准时。")),
        C("收窄结论，注明调查时段"));
      E("soc-gloss","国际专刊","人情该怎么译",
        "编辑把“人情”全改成了“交换”。作者的姑妈听完说，真要算交换，她早就跟这家人断交了。",
        C("另写一篇概念辨析",{time:1,theory:3},L(2,60,{world:4},"概念专栏收了。新一轮争论是姑妈该不该署名。",{},"编辑赞同全文，建议浓缩成一条脚注。")),
        C("请译者并列整理各地用法",{cash:-2,local:2,world:1}),
        C("保留拼音，附原话"));
      E("soc-defense","博士培养","谁能解释沉默",
        "定量老师说样本太小，质性老师说访谈太浅，理论老师说问题太大。开题两小时，博士生还没说过话。",
        C("请学生主持下一场方法对谈",{time:1,theory:2,qual:1}),
        C("给学生一笔预调查经费",{cash:-1,quan:2}),
        C("散会前先听学生讲完"));
      E("soc-history","校档案馆","全票通过的秘密",
        "三十年的会议纪要，无一例反对。老秘书说，反对意见都在会前吃面时讲完了。",
        C("访谈当年的办事员",{cash:-2,qual:3}),
        C("追踪决议在会前如何形成",{time:1,theory:2},L(2,70,{local:3},"校史馆增设了口述史专柜。第一件展品是菜单。",{},"面馆拆了，几位受访人对汤底的记忆各不相同。")),
        C("给档案补一条来源说明"));
      E("soc-open","资料归档","全县唯一的匿名者",
        "合作期刊要求开放访谈全文。第一位匿名受访者的介绍是“本县唯一一位会修风琴的女牧民”。",
        C("重做脱敏，设限查阅",{cash:-2,world:2,qual:2}),
        C("和当事人共同划定公开范围",{time:1,local:3}),
        C("撤回附件，申请豁免"));
      E("soc-repeat","国际合作","一个人住算不算独居",
        "跨国问卷上只有“是”和“否”。受访者说，老伴去世三年，女儿每天来吃饭，外孙周末在这里睡。",
        C("保留共用题，另加照料模块",{cash:-3,quan:2,world:2,local:1}),
        C("召集圆桌，重新界定家庭",{time:1,theory:3},L(1,65,{world:2},"另外三国也想改题。会议延长到了下一轮调查。",{},"双方同意，先定义什么叫定义。")),
        C("按原题记录，另存访谈备注"));
      E("soc-map","城市调查","地图之外的摊位",
        "城管的点位图上没有夜市。卖馄饨的大姐说，他们每天跟着末班地铁走，一晚能换三个区。",
        C("绘制流动摊位时段图",{cash:-2,quan:2,local:2}),
        C("跟摊记录一晚的迁移",{time:1,qual:3}),
        C("先把固定摊位四个字写进图题"));
      E("soc-classic","学术出版","迟到三十年的新概念",
        "海外来稿提出一个全新的社区概念。系里老刊三十年前就讨论过。两篇文章甚至举了同一口井的例子。",
        C("整理旧文，重开本土论争",{time:1,local:2,theory:2}),
        C("资助旧文英译",{cash:-2,world:1},L(2,65,{world:3,theory:2},"译文入选国际读本。编者特地注明，井比两篇论文都老。",{local:1},"译文未入选，老刊在国内加印了一次。")),
        C("给双方作者各寄一份对照表"));
      E("soc-return","田野回访","他不认那一章",
        "书里的“留守老人”在扉页签了名，又在旁边补了一句，“我花了十年才把孩子们全送出去。”",
        C("邀请他写再版后记",{cash:-1,local:2,qual:1}),
        C("把留守与主动选择放进研讨课",{time:1,theory:2,qual:1}),
        C("征得同意后附上批注"));
      E("soc-sample","人口研究","追到国外的样本",
        "追踪调查第十年，一批受访者搬去了海外。按原方案，他们叫样本流失。隔壁系管这叫跨国移民研究。",
        C("联络海外团队续访",{cash:-2,world:2},L(2,65,{quan:3,world:1},"补访完成。老问卷里那道‘离家有几站’终于改了。",{},"只有一位愿意继续。她问，十年后你们还在吗？")),
        C("回村访谈留在家里的人",{time:1,local:2,qual:2}),
        C("单列迁出人群，报告失访偏差"));
      E("soc-papers","评估办公室","破除唯论文",
        "学校征集多元成果。申报系统支持专著、口述史、调查数据库。每项都要先填期刊卷号。",
        C("拿村志和数据库做示范申报",{time:1,local:2},L(1,70,{cash:3},"校方设立了田野资料整理基金。申请表请另行下载。",{rep:1},"材料没进系统，倒上了校报头版。")),
        C("资助数据库说明文档英译",{cash:-2,world:2,quan:1}),
        C("把系统截图存入组织研究案例库"));
    }

    E("lift","行政后勤","一部只到三楼的电梯",
      "社会学系在四楼。新电梯的验收报告说，项目已解决了 75% 的问题。基建处问你是否愿意联合申报最后一层。",
      C("联名申请补建",{time:1},L(2,65,{rep:2,cash:2},"电梯到了四楼。访学基金也终于找到门了。",{},"申请被转交四楼办公室，尚无人签收。")),
      C("资助无障碍通行方案",{cash:-2,rep:1.5}),
      C("先把公开课移到一楼"));
    E("meeting","行政后勤","关于减少会议的会议",
      "校办要开三场会，讨论如何少开两场会。若能提交书面建议，社会学系可以免去一次汇报。",
      C("交一份会议成本测算",{time:1,rep:1},L(1,75,{cash:2},"校办采纳了测算，把节省的会务费拨给了你们。",{},"校办决定再开一次会核实测算。")),
      C("把会议室借给校办",{cash:1,rep:-.5}),
      C("请把会议纪要抄送给我"));
    E("naming","对外合作","冠名到小数点后两位",
      "一家咨询公司想冠名计量实验室，条件是每张回归表的脚注里都要出现它的名字。财务说，至少这回赞助是显著的。",
      C("只给实验室门牌冠名",{time:1,cash:2}),
      C("同意脚注冠名",{cash:4,rep:-2}),
      C("谢绝赞助"));
    E("invoice","财务审查","一张跨越两任主任的发票",
      "旧档案里掉出一张盖齐了章的报销单。报销事由是“购置档案盒”。附件中缺的正是那只盒子。",
      C("循着编号追查",{time:1},L(1,70,{cash:3},"找到了盒子，也找到了三笔尚未入账的退款。",{},"盒子里还有一张购买档案盒的发票。")),
      C("交给档案馆作校史展品",{rep:.5}));
    E("media","公共讨论","结论先到，采访随后",
      "记者发来题为《社会学家发现年轻人不讲人情了》的专访清样，问系里哪位老师有空接受采访。",
      C("请记者访谈几个年轻人",{time:1,rep:1.5}),
      C("承办付费人情世故讲座",{cash:3,rep:-1.5}),
      C("婉拒这次采访"));
    E("survey","行政后勤","匿名满意度调查",
      "问卷开头郑重承诺匿名。第二页只有一道必答题，要求填写本系唯一的主任工号。",
      C("亲自重做随机化问卷",{time:1,rep:1},L(2,60,{cash:3},"新版问卷拿到教改经费。匿名建议里有一条“别再调查了”。",{},"新版问卷被退回，理由是无法逐人确认匿名意愿。")),
      C("委托第三方调查",{cash:-2,rep:1.5}),
      C("建议改为自愿填写"));
    E("forecast","对外合作","去年出生人口预测大赛",
      "主办方把年份印错了。消息传开，报名人数创下新高，去年未能预测到这一点的组委会邀请你接手。",
      C("改办样本外预测赛",{cash:-2,rep:1},L(2,70,{cash:4,rep:1},"预测全错。复盘报告却成了畅销教材。",{},"冠军模型输给了“和去年一样”，赞助人决定明年再说。")),
      C("出租场地，赛务自理",{cash:1}));
    E("coffee","行政后勤","咖啡机的遗嘱",
      "老咖啡机吐出最后一杯热水后，屏幕上留下四个字“请联系我”。设备处翻遍台账，发现它比本系还老。",
      C("修好它，办一场茶歇募捐",{cash:-1},L(1,65,{cash:4},"校友争相认领自己当年欠下的咖啡钱。",{},"到场校友一致认为，味道和当年一样糟。")),
      C("将它拍卖给校友",{cash:1}));
    E("library","科研资源","请证明你读过它",
      "图书馆要停订全校最贵的数据库，因为没有下载记录。老师们解释，供应商从来没让人成功登录过。",
      C("联合其他院系重新议价",{time:1},L(1,80,{cash:2,rep:1},"合同终于按成功登录次数计费。第一张账单是零。",{},"议价会议要求先登录数据库预约。")),
      C("开放共享本系整理的资料",{cash:-2,rep:2}),
      C("接受停订"));
    E("prize","学术声誉","年度终身成就奖",
      "一封贺信通知全系荣获“终身成就奖”，并附上下年度的续费链接。",
      C("把来信做成防骗教学案例",{time:1,rep:1.5}),
      C("订购一页获奖广告",{cash:-1},L(1,45,{cash:4},"一位校友看见广告，寄来一笔不署名的捐款。",{rep:-1},"学生查到，隔壁打印店也拿到了同一个奖。")),
      C("退订邮件"));
    if(t%2===1)E("orientation","本科教学","第一堂社会分层课",
      "新生见面会只够坐一半人。等排在最前面的学生进场，才发现前两排早就贴好了名字。",
      C("出资增开第二场",{cash:-2,rep:1.5}),
      C("亲自录制导览课",{time:1},L(1,80,{rep:2},"导览课成了热门视频。最受欢迎的是最后八秒的食堂路线。",{rep:.5},"观看量不多，好在每位新生都找到了教室。")),
      C("分批入场，缩短见面时间"));
    if(t%2===0)E("graduation","毕业季","毕业致辞限时九十秒",
      "学校临时通知，每个系只能保留九十秒。去年主任讲到“首先”，背景音乐就响了。",
      C("把时间交给毕业生",{rep:1}),
      C("播放企业校招短片",{cash:2,rep:-.5}),
      C("提前九十秒散会",{rep:.5}));
    if(s.cash<8||s.frozenSince)E("audit","财务审查","零预算示范单位",
      "学校拟将本系列为节约典型。你仔细看了看，评选依据是账户余额。",
      C("携账本申请周转补助",{time:1,cash:3}),
      C("接受牌匾和奖金",{cash:2,rep:-1}),
      C("申请复核评选标准"));
    if(s.reputation>=55)E("ranking","学术声誉","榜单中的平行宇宙",
      "一份新榜单把东岭排到了全国第一。注脚里写着“仅统计校名以东岭开头的大学”。",
      C("公开拆解排名算法",{time:1,rep:2}),
      C("接受庆功会赞助",{cash:3,rep:-1.5}),
      C("把榜单放进茶水间"));
    if(alum)E("reunion","校友来信","迟到的样本",
      alum.name+"从"+alum.destination+"来信，提议只请事业有成的同届同学，拍一部名为《我们这一届》的纪录片。",
      C("补贴差旅，邀请全班",{cash:-2,rep:1},L(2,75,{cash:4,rep:1},"纪录片获奖。评委说终于见到一个普通的社会学系毕业生了。",{},"拍摄花掉了整整一年，片名改为《还在等大家有空》。")),
      C("由校友承担费用并选角",{cash:2,rep:-1}),
      C("改拍口述史，开放自荐",{rep:.5}));
    if(teacher){
      const f=teacher.name, fid=teacher.id;
      E("slides","本科教学","永不过时的幻灯片",
        f+"在课件里发现一行批注：“下学期换掉这个过时的例子。”批注日期是十二年前。",
        C("拨款重做整套案例",{cash:-2,fid,teach:3}),
        C("和老师一起改最老的一章",{time:1,fid,teach:2,rep:.5}),
        C("列入历史社会学书单"));
      E("exam","本科教学","考题泄露了，答案没有",
        f+"发现一张往年试卷在学生群里流传。题目没变，过去三年的标准答案倒是变了两回。",
        C("改考政策变化的原因",{time:1,fid,teach:2,rep:1}),
        C("资助建设开放题库",{cash:-3,fid,teach:3,rep:.5}),
        C("启用备用卷"));
    }
    if(faculty){
      const f=faculty.name,fid=faculty.id;
      E("visitor","学术交流","嘉宾还在机场",
        "讲座即将开始，嘉宾从机场发来消息：“我到了。”照片上的机场在另一座同名的城市。"+f+"已经打开了备用课件。",
        C("支持"+f+"即兴报告",{cash:-1,fid,research:1}),
        C("亲自接通远程连线",{time:1,rep:1},L(1,60,{cash:2},"对方学校退回差旅费，还寄来了正确的城市地图。",{},"嘉宾讲得很好，一直到机场广播通知登机。")),
        C("改期，按规定退回赞助",{rep:-.5}));
      E("mentor","博士培养","如何指导导师",
        f+"收到一封措辞极其委婉的来信。博士生们想办一场“如何给出比‘再想想’更具体的意见”的工作坊。",
        C("从系里支付培训费",{cash:-2,fid,mentor:3}),
        C("亲自主持案例讨论",{time:1,fid,mentor:2,rep:.5}),
        C("请大家先写一份建议"));
    }
    if(draft){
      const pid=draft.id, p="《"+draft.title+"》";
      E("replicate","科研现场","只有旧电脑知道答案",
        p+"的代码在全系只有一台电脑能跑通。那台电脑今天贴上了报废标签。",
        C("抢救硬盘并重建环境",{cash:-2,pid,progress:16}),
        C("组织复现马拉松",{time:1,pid,progress:8,rep:.5}),
        C("先用旧机跑完最后一轮"));
      E("null","科研现场","一颗星也没有",
        p+"的结果很稳定。换了十五种设定，每一种都不显著。合作者第一次在群里全员保持沉默。",
        C("支持撰写零结果报告",{time:1,pid,progress:10,rep:1}),
        C("申请重复验证资助",{cash:-1},L(2,65,{cash:4,rep:1.5},"资助通过。评委认为你的零结果显著地减少了重复劳动。",{},"申请被拒，评审说选题“没有明显效果”。")),
        C("保留现有分析，照常推进"));
      E("appendix","科研现场","附录开始引用正文",
        p+"的附录长到了 187 页。为了节约篇幅，正文决定把引言也搬进去。",
        C("雇人重整材料",{cash:-1,pid,progress:9}),
        C("亲自精简论证",{time:1,pid,progress:14}),
        C("先按现有目录整理"));
    }
    if(rev){
      const pid=rev.id,p="《"+rev.title+"》";
      E("r2","期刊来信","二号审稿人改主意了",
        p+"收到补充意见。二号审稿人希望恢复上一轮应他要求删掉的章节。编辑愿意考虑延期。",
        C("致信编辑申请延期",{time:1,pid,extension:1}),
        C("请助理找回旧版本",{cash:-2,pid,progress:13}),
        C("按原定期限自行处理"));
      E("page","期刊来信","最后一个小问题",
        "编辑要求"+p+"在不增加字数的前提下，再解释四个机制。好消息是，参考文献可以用小五号字。",
        C("申请技术性延期",{time:1,pid,extension:1}),
        C("购买专业编辑服务",{cash:-1,pid,progress:8}),
        C("由作者自行压缩"));
    }
    if(review)E("referee","期刊来信","请推荐一位活跃的审稿人",
      "负责《"+review.title+"》的编辑联系了八位专家，唯一的回复是一封三年前设置的休假自动邮件。",
      C("整理一份回避名单和专家库",{time:1,rep:.5},L(1,80,{rep:2},"六位专家愿意审稿。其中五位是被第一位推荐的。",{},"最新自动回复显示，专家们将在本世纪内陆续返岗。")),
      C("请编辑继续物色"));
    if(junior){
      const d=junior.name,did=junior.id;
      E("missing","博士培养","失踪的受访者",
        d+"研究人口流动，追访时发现样本全搬走了。答辩委员说，这至少证明研究问题真实存在。",
        C("补贴异地追访",{cash:-2,did,methods:5}),
        C("一起研究样本流失",{time:1,did,originality:4,methods:2}),
        C("整理失访日志",{did,feedback:1}));
      E("reader","博士培养","读书会的第一位读者",
        "读书会开到第七周，"+d+"读完了原文。大家发现，过去六周一直在批评作者从未说过的话。",
        C("请学生主持下一轮",{time:1,did,feedback:4,prep:6}),
        C("购买复现数据",{cash:-1,did,methods:3}),
        C("把更正写进纪要",{did,originality:1}));
      E("thesis","博士培养","终于有人做过",
        d+"在一本旧书里找到了自己的论文核心结论。书页边上还有导师当年写的“很有新意”。",
        C("陪同重写研究问题",{time:1,did,originality:5}),
        C("资助跨校访学",{cash:-2,did,methods:3,originality:3}),
        C("先补好文献综述",{did,feedback:1}));
    }
    if(senior){
      const d=senior.name,did=senior.id;
      E("talk","求职季","还剩一分钟",
        d+"的试讲用了二十九分钟介绍文献。第一位听众举手问：“请问今天能讲到你自己的部分吗？”",
        C("主任亲自扮演急性子听众",{time:1,did,prep:14,feedback:2}),
        C("资助参加校外模拟会",{cash:-2,did,prep:12}),
        C("把计时器借给学生",{did,prep:2}));
      E("flight","求职季","面试在同一天",
        d+"收到两场面试邀请，分别在两座相距千里的城市。两边都要求候选人解释时空约束。",
        C("资助改签交通",{cash:-2,did,prep:15}),
        C("亲自协调远程面试",{time:1,did,prep:10,rep:1}),
        C("请学生自行取舍",{did,prep:1}));
    }
    return mail;
  }

  // Preview and application share the same caps and the same resource checks.
  const fmtDelta=n=>(n>0?"+":"")+n;
  const scaled=n=>Math.round(n*100)/100;
  const socMailLabels={local:"本土影响",world:"国际影响",quan:"定量传统",qual:"质性传统",theory:"理论传统"};
  function effectText(fx){
    const labels={cash:"经费",rep:"声誉",...socMailLabels};
    return Object.keys(labels).filter(k=>fx[k]).map(k=>labels[k]+" "+fmtDelta(fx[k])).join("，")||"无额外变化";
  }
  function effect(s,fx,title,apply=false){
    const parts=[];
    const f=fx.fid&&s.faculty.find(x=>x.id===fx.fid);
    const d=fx.did&&s.students.find(x=>x.id===fx.did);
    const p=fx.pid&&s.papers.find(x=>x.id===fx.pid);
    const available=s.cash-s.reserved-(s.lecturer?(s.discount?4:6):0);
    let reason="";
    if(fx.fid&&!f||fx.did&&!d||fx.pid&&!p)reason="相关人员或论文已不在本系";
    if(fx.time>s.interventions)reason="本学期主任介入次数不足";
    if(fx.cash<0&&scaled(available+fx.cash)<0)reason="可用经费不足";
    function add(k,obj,key,label,max=100){
      if(!fx[k]||!obj)return;
      const before=obj[key]||0, after=scaled(Math.min(max,before+fx[k]));
      const delta=scaled(after-before);
      parts.push(label+(delta?" "+fmtDelta(delta):"已达上限"));
      if(apply&&!reason)obj[key]=after;
    }
    if(fx.time){
      parts.push("主任介入 −"+fx.time);
      if(apply&&!reason)s.interventions-=fx.time;
    }
    add("cash",s,"cash","经费",Infinity);
    if(s.soc){
      for(const key of ["local","world"])add(key,s.soc,key,socMailLabels[key]);
      ["quan","qual","theory"].forEach((key,i)=>add(key,s.soc.trad,i,socMailLabels[key]));
    }
    if(fx.rep){
      const delta=scaled(Math.max(0,Math.min(100,s.reputation+fx.rep))-s.reputation);
      parts.push("声誉"+(delta?" "+fmtDelta(delta):"已达边界"));
      if(apply&&!reason)adjustReputation(s,fx.rep,title);
    }
    if(f){
      add("teach",f.skill,0,f.name+"教学能力");
      add("research",f.skill,1,f.name+"科研能力");
      add("mentor",f.skill,2,f.name+"指导能力");
    }
    if(p){
      add("progress",p,"progress","论文进度");
      add("extension",p,"deadline","返修期限",50);
      if(fx.extension)parts[parts.length-1]+=" 学期";
    }
    if(d){
      const start=parts.length;
      add("methods",d.traits,"methods",d.name+"方法");
      add("originality",d.traits,"originality",d.name+"构想");
      add("feedback",d.traits,"feedback",d.name+"反馈");
      add("prep",d,"prep",d.name+"求职准备");
      if(apply&&!reason)d.development.push({term:s.term,text:title+"，"+parts.slice(start).join("，")+"。"});
    }
    return {reason,detail:parts.join("，")||"按原计划进行，无额外变化"};
  }
  function laterText(t,L){
    return fiscalDate(t+L.delay)+"，"+L.chance+"% 机会"+effectText(L.yes)+"，否则"+effectText(L.no)+"。";
  }
  function rareView(s,issue){
    const {options,...plain}=issue;
    const choices=options.map(c=>{
      const result=effect(s,c.fx,issue.title);
      return option(c.id,c.label,result.detail+"。"+(c.later?laterText(s.term,c.later):""),result.reason);
    });
    return {...plain,choices};
  }
  function rareChoice(s,issue,choice,automatic){
    const o=book(s), plan=issue.options.find(x=>x.id===choice.id);
    const result=effect(s,plan.fx,issue.title,true);
    if(result.reason)return {ok:false,message:result.reason};
    const summary=(automatic?"到期默认 · ":"")+choice.label+"。"+choice.detail;
    const entry={type:"rare",code:issue.code,title:issue.title,body:issue.body,category:issue.category,
      term:s.term,person:issue.person,choice:choice.id,choiceLabel:choice.label,summary,automatic};
    if(plan.later){
      entry.due=s.term+plan.later.delay;
      (o.pending||=[]).push({term:s.term,code:issue.code,title:issue.title,due:entry.due,
        detail:laterText(s.term,plan.later),plan:plan.later});
    }
    if(issue.story8)entry.story8=true;
    o.history.push(entry);
    o.issue=null;
    s.actionsLog.push(issue.title+" · "+summary);
    return {ok:true,message:choice.label+"。"+result.detail+"。"+(plan.later?"后续结果将另行来信。":"")};
  }
  function resolveLater(s,events){
    const o=book(s);
    if(!o.pending?.length)return;
    for(const reply of o.pending.filter(x=>x.due<=s.term)){
      const L=reply.plan;
      const good=hashDraw(s.seed,"mail/reply/"+reply.code+"/"+reply.term)<L.chance/100;
      const award=effect(s,good?L.yes:L.no,reply.title+" · 回信",true);
      const text=(good?L.yNote:L.nNote)+award.detail+"。";
      const rec=o.history.find(x=>x.term===reply.term&&x.code===reply.code);
      if(rec){rec.followup=text;rec.summary+=" 回信："+text;}
      events.unshift("开学回信 · "+reply.title+"："+text);
    }
    o.pending=o.pending.filter(x=>x.due>s.term);
  }

  function openRoutine(s) {
    if (s.ended || s.term < 3 || s.term > 47) return;
    const office = book(s);
    if (office.issue) return;
    const block = Math.floor((s.term-3)/5);
    const scheduled = 3 + 5*block + Math.floor(3*hashDraw(s.seed, "event-window-" + block));
    if (s.term !== scheduled) return;
    const last = office.history.filter(x=>x.type!=="rare" && x.type!=="story").at(-1);
    if (last && s.term-last.term < 3) return;
    const types = last?.type === "poach" ? ["donation","poach"] : ["poach","donation"];
    for (const type of types) {
      if (office.history.some(x => x.type === type && s.term-x.term < 6)) continue;
      const issue = type === "poach" ? findPoach(s,office.history) : findDonation(s);
      if (!issue) continue;
      office.issue = {...issue, id:type+"-"+s.term, due:s.term};
      break;
    }
  }

  function downstream(s, f) {
    const students = s.students.filter(d => d.mentorId === f.id);
    const papers = s.papers.filter(p => p.leadId === f.id && p.stage !== "录用");
    const example = [students[0]?.name, papers[0] ? "《"+papers[0].title+"》" : ""].filter(Boolean).join("、");
    return students.length + " 位博士生、" + papers.length + " 篇在研论文需要交接" + (example ? "，包括" + example : "") + "。";
  }

  function option(id, label, detail, reason="") {
    return {id, label, detail, enabled:!reason, reason};
  }

  function describe(s, issue) {
    if (!issue) return null;
    if (issue.type==="rare") return rareView(s,issue);
    let body, choices;
    if (issue.type === "poach") {
      const f = s.faculty.find(x => x.id === issue.facultyId);
      if (!f) return null;
      body = (issue.story8?"栖霞的老同事说，他们只是想请人来讲一场。第二天，讲座邀请里又多了一份劳动合同。":"")+ issue.rival + "向" + f.name + "发出下学期到岗的聘约。" + (issue.v6?"对方支付安家费 "+issue.signingFee+" 和原校补偿 "+issue.compensation+"。"+f.retention.reason+"。":"") + downstream(s,f);
      choices = [
        option("raise","匹配薪酬", "从下学期起，期薪由 " + f.salary + " 增至 " + (f.salary+1) + "。",
          s.frozenSince ? "财务整改期间暂停新增薪资承诺" : issue.v6&&!s.interventions ? "本期主任介入已用完" : ""),
        option("relief","承诺连续两学期减课","从下学期起，将第 " + (reliefSlot(f)+1) + " 格固定为研究，连续 2 学期。",
          canPledge(s,f,2)&&(!issue.v6||s.interventions>0) ? "" : "请检查剩余介入或合同期限"),
        option("release","同意转任", "本学期照常履职，下学期释放 " + f.salary + " 单位期薪，可提前指定论文接手人。")
      ];
    } else {
      body = (issue.sponsor ? "在"+issue.sponsor+"工作的系友" : "") + issue.person + "愿意资助学系。接受讲席资助需要一位教师连续三个学期主持项目汇报。";
      choices = [option("small","接受自由捐赠","立即到账 5 单位，系内可自由使用。")];
      for (const id of issue.facultyIds) {
        const f = s.faculty.find(x => x.id === id);
        if (f) choices.push(option("chair:"+id,"由"+f.name+"主持讲席",
          "立即到账 12 单位，"+f.name+"从下学期起连续 3 学期将第 3 格用于讲席服务。",
          canPledge(s,f,3) ? "" : "教师的在岗时间或现有合同不足以履约"));
      }
    }
    return {...issue, body, choices};
  }

  function reliefSlot(f) {
    const teaching = f.slots.indexOf("teach");
    return teaching >= 0 ? teaching : 1;
  }

  function bindDuty(s,f,kind,index,duration) {
    const start = s.term+1, end = s.term+duration;
    const dutyName = kind === "service" ? "主持捐赠讲席的课题汇报" : "保留一格研究时间";
    // Pending contracts begin after the current one has settled at the end of this term.
    f.nextOfficeDuty = {kind,index,start,end};
    s.promises.push({id:"office-"+kind+"-"+s.term+"-"+f.id, kind:"office-duty",
      name:f.name,person:f.id,text:fiscalDate(start)+"至"+fiscalDate(end)+"，每学期"+dutyName,due:end,status:"履行中"});
  }

  function choose(s,id,selected,automatic=false) {
    const office=book(s), issue=office.issue;
    if (!issue || issue.id!==id || issue.due!==s.term) return {ok:false,message:"这件急件已处理或到期。"};
    const shown=describe(s,issue);
    const choice=shown?.choices.find(x=>x.id===selected);
    if (!choice?.enabled) return {ok:false,message:choice?.reason || "此项处理方式暂不可用。"};
    if (issue.type==="rare") return rareChoice(s,issue,choice,automatic);
    let summary;
    if (issue.type==="poach") {
      const f=s.faculty.find(x=>x.id===issue.facultyId);
      if(issue.v6 && selected!=="release")s.interventions--;
      if (selected==="raise") {
        f.promotionPay={from:s.term+1,amount:f.salary+1};
        summary=f.name+"接受续聘。"+fiscalDate(s.term+1)+"起期薪增加 1 单位。";
        s.promises.push({id:"office-raise-"+s.term+"-"+f.id,kind:"office-raise",name:f.name,
          person:f.id,text:"从下学期开始期薪增加 1 单位",due:s.term+1,status:"履行中"});
      } else if (selected==="relief") {
        bindDuty(s,f,"research",reliefSlot(f),2);
        summary=f.name+"留任。未来两个学期各保留一格研究时间。";
      } else {
        if(issue.v6){
          const dest=s.rivals.find(r=>r.id===issue.rivalId);
          if(!dest||dest.staff>=12||dest.cash<issue.signingFee+issue.compensation+2*(f.salary+1)){
            office.issue=null;
            summary=issue.rival+"的空缺或经费已经改变，聘约未成交。";
            s.actionsLog.push(summary);return {ok:true,message:summary};
          }
          dest.cash-=issue.signingFee+issue.compensation;s.cash+=issue.compensation;
          dest.staff++;f.moveSeatReserved=true;f.movePaid=true;
        }
        f.departAfter=s.term; f.departTo=issue.rival; f.departRivalId=issue.rivalId;
        summary=f.name+"接受"+issue.rival+"的聘约，学期结束后转任。";
      }
    } else if (selected==="small") {
      s.cash+=5; summary=issue.person+"的 5 单位自由捐赠已到账。";
    } else {
      const f=s.faculty.find(x=>"chair:"+x.id===selected);
      bindDuty(s,f,"service",2,3);
      s.cash+=12;
      summary=issue.person+"捐赠 12 单位。"+f.name+"将主持三学期的讲席汇报。";
    }
    if (automatic) summary="到期按默认方案处理。"+summary;
    office.history.push({type:issue.type,term:s.term,title:issue.title,person:issue.person,...(issue.story8?{body:shown.body,story8:true}:{}),
      facultyId:issue.facultyId||null,choice:selected,summary});
    office.issue=null;
    s.actionsLog.push(summary);
    return {ok:true,message:summary};
  }

  function settleDefault(s) {
    const issue=s.office?.issue;
    if (issue && issue.due===s.term) choose(s,issue.id,issue.defaultChoice,true);
  }

  function applyTerms(s,events) {
    resolveLater(s,events);
    for (const f of s.faculty) {
      if (f.serviceDuty && s.term>f.serviceDuty.end) {
        f.slots[f.serviceDuty.index]=f.serviceDuty.previous;
        delete f.serviceDuty;
      }
      if (f.nextOfficeDuty && s.term===f.nextOfficeDuty.start) {
        const duty=f.nextOfficeDuty;
        f.serviceDuty={...duty,previous:f.slots[duty.index]};
        f.slots[duty.index]=duty.kind;
        delete f.nextOfficeDuty;
        events.push(f.name+"的"+(duty.kind==="service"?"讲席服务":"减课留任")+"安排从新学期生效。");
      }
    }
    for (const p of s.promises) {
      if (p.kind==="office-raise" && p.due===s.term) p.status="已兑现";
    }
  }

  function completeTerms(s) {
    reviewRetention(s);
    for (const p of s.promises) {
      if (p.kind==="office-duty" && p.due===s.term && p.status==="履行中") p.status="已兑现";
    }
  }

  function view(s) {
    const o=s.office;
    return {issue:s.ended?null:describe(s,o?.issue), history:o?.history||[],
      pending:s.ended?[]:(o?.pending||[]).map(({title,due,detail})=>({title,due,detail})),
      reputationLog:o?.reputationLog||[], poolInfo:o?.poolInfo||null};
  }

  root.ChairOffice = {adjustReputation, freezePool, dutyLocked, openTerm, choose, retain,
    settleDefault, applyTerms, completeTerms, view};
})(typeof globalThis!=="undefined"?globalThis:window);

;/* chair module */
/* Stable applicant records and noisy observations. Reading a file never advances the season RNG. */
(function (root) {
  "use strict";

  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

  function draw(seed, id, measure, low, high) {
    let h = 2166136261;
    for (const c of JSON.stringify([String(seed), id, measure])) {
      h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    return low + (h >>> 0) % (high - low + 1);
  }

  function studentTraits(seed, id, bonus=0) {
    return {
      methods: Math.min(100, draw(seed, id, "methods", 48, 96) + bonus),
      originality: Math.min(100, draw(seed, id, "originality", 48, 97) + bonus),
      feedback: Math.min(100, draw(seed, id, "feedback", 48, 97) + bonus)
    };
  }

  function facultySkills(s, c) {
    const ranges = c.role === "讲师" ? [[78, 98], [57, 85], [65, 93]]
      : c.role === "副教授" ? [[69, 96], [74, 98], [69, 95]]
      : [[66, 95], [65, 96], [63, 94]];
    const skills = ranges.map(([low, high], i) => Math.min(100, draw(s.seed, c.id, "faculty" + i, low, high) + (c.poolBonus || 0)));
    const alumnus = c.alumId && s.alumni.find(a => a.id === c.alumId);
    if (alumnus && (alumnus.graduateTraits || alumnus.applicationId)) {
      const t = alumnus.graduateTraits || studentTraits(s.seed, alumnus.applicationId);
      skills[1] = Math.round(.45 * skills[1] + .35 * t.originality + .20 * t.methods);
    }
    return skills;
  }

  // A dossier summarizes a work sample or an interview. The prose describes the
  // observed sample, so it cannot inadvertently give away a hidden trait.
  const studentRubrics = [
    { label: "方法基础",
      file: ["复现附件缺少检验步骤。", "复现结果完整，附有变量说明。", "复现附录逐一核查了识别假设。"],
      interview: ["更换样本后，仍需提示才能选对检验。", "能自行复现并说明标准误的处理。", "限时复现中发现了设定错误，并给出修正。"] },
    { label: "研究构想",
      file: ["计划书延续已有题目，新问题还待厘清。", "计划书提出了可用数据区分的解释。", "用一个反常事实提出了可检验的新机制。"],
      interview: ["面对反例时仍在复述既有解释。", "能针对新材料提出一项可检验的预测。", "为陌生材料提出两个解释，并说明如何区分。"] },
    { label: "吸收反馈",
      file: ["两版习作间的修改集中在表述。", "修改稿回应了关于样本选择的意见。", "修改稿检验了质疑，还解释了取舍。"],
      interview: ["提示后完成了局部修改，尚未改动论证。", "听取反馈后能重做关键一步并解释改动。", "当场重构了研究设计，还指出一项残余局限。"] }
  ];
  const facultyRubrics = [
    { label: "课堂教学",
      file: ["教案信息齐全，对常见误解着墨较少。", "课程样例用实例解释了核心概念。", "课程样例用对照案例逐步拆解了难点。"],
      interview: ["试讲遇到追问时，多次回到讲义原文。", "试讲中换了一个例子回应学生追问。", "试讲中辨认出学生的误解，现场重做了示范。"] },
    { label: "独立研究",
      file: ["工作论文列出了想法，独立贡献仍待说明。", "研究陈述交代了本人负责的识别环节。", "工作论文的附录展示了本人提出的新检验。"],
      interview: ["研讨中对替代解释的回应还需补充。", "能解释识别假设，并提出补充检验。", "研讨中把反例转化为新的可验证预测。"] },
    { label: "博士指导",
      file: ["指导记录以提供书目和修改措辞为主。", "反馈样例把论文问题拆成下一步任务。", "学生修改稿展示了多轮有针对性的指导。"],
      interview: ["模拟指导时给出结论，留给学生的步骤较少。", "能把学生的模糊问题拆成两周内可做的工作。", "模拟指导先找出学生卡点，再引导其独立检验。"] }
  ];

  function observation(seed, id, actual, rubric, inspected) {
    const label = rubric.label;
    const initial = clamp(actual + draw(seed, id, label + "file", -10, 10), 12, 91);
    let low = initial - 16;
    let high = initial + 16;
    let observed = initial;
    if (inspected) {
      observed = actual + draw(seed, id, label + "followup", -4, 4);
      // The second source adds information while retaining the first source.
      low = Math.max(low, observed - 8);
      high = Math.min(high, observed + 8);
    }
    const tier = observed < 69 ? 0 : observed < 84 ? 1 : 2;
    const evidence = (inspected ? rubric.interview : rubric.file)[tier];
    return {label, low: clamp(low, 0, 100), high: clamp(high, 0, 100), evidence};
  }

  function dossier(s, person, kind) {
    const isStudent = kind === "student";
    // Earlier saves have no record tying a signed offer to a measured profile.
    if ((isStudent && person.status === "admitted" && !person.studentId)
        || (!isStudent && person.status === "hired" && !person.hireId)) return null;
    const inspected = Boolean(isStudent ? person.assessed : person.interviewed);
    const traits = isStudent && studentTraits(s.seed, person.id, person.poolBonus || 0);
    const values = isStudent ? [traits.methods, traits.originality, traits.feedback] : facultySkills(s, person);
    const rubrics = (isStudent ? studentRubrics : facultyRubrics).slice();
    const method = root.SocPeople.main(s,person), axis=isStudent?0:1;
    if(method===1)rubrics[axis]={label:rubrics[axis].label,
      file:["只摘录了访谈原话，尚无材料分析。","田野笔记区分了个人观察与受访者叙述。","主动寻找反例，说明进入田野的身份如何影响材料。"],
      interview:["追问多用封闭问题，受访者很难展开。","能用开放问题追问事件的来龙去脉。","用多位当事人的叙述交叉核对了关键细节。"]};
    if(method===2)rubrics[axis]={label:rubrics[axis].label,
      file:["罗列了不少经典著作，核心概念仍不明确。","区分了相近概念，并说明它们各自的适用范围。","从两种解释的分歧中找到了新的理论问题。"],
      interview:["面对新案例仍在重复原文。","能用新案例说明概念之间的联系。","能从反例出发修订自己的解释，并指出适用边界。"]};
    return {
      inspected,
      source: isStudent ? (inspected ? "申请材料与研究面谈" : ["复现作业","田野笔记","理论短评"][method]+"、研究计划与两版习作")
        : (inspected ? "履历、试讲与学术访谈" : "课程样例、工作论文与指导记录"),
      followUp: isStudent ? (inspected ? "研究面谈已归档。" : "面谈将考察方法运用、提出新问题和现场修改的能力。")
        : (inspected ? "试讲与学术访谈已归档。" : "访谈将增加试讲、研究答辩和模拟指导的观察。"),
      observations: values.map((actual, i) => observation(s.seed, person.id, actual, rubrics[i], inspected))
    };
  }

  function admissionSeats(s) {
    const limit = 2;
    const used = s.applicants.filter(a => a.status === "admitted").length;
    return {limit, used, remaining: Math.max(0, limit - used)};
  }

  // IDs in applications, appointments and the public scholar table are different
  // handles for one person. Keep the immutable birth record in the save only once.
  function handle(id) {
    return String(id ?? "").replace(/^(alum-|candidate-)/, "");
  }

  function keys(p) {
    return [p.applicationId,p.alumId,p.scholarId,p.id].filter(Boolean).map(handle);
  }

  function retirementAge(s,p) {
    const id=p.scholarId || (p.alumId ? "alum-"+p.alumId : p.id);
    const base=p.role==="教授" || p.role==="系主任" ? 63 : 60;
    const history=s.scholarWorld?.history || [];
    const key=s.people?.aliases[handle(id)];
    let age=s.chair8 && id==="f2" ? 65 : base;
    for(const h of history) if(h.scholarId===id || (key && s.people.aliases[handle(h.scholarId)]===key)) {
      if(h.tier===3) return 70;
      if(h.tier===2) age=65;
    }
    return age;
  }

  function ageAtEntry(s,p,kind,key) {
    let low=22, high=26, anchor=s.term;
    if(p.role || kind==="candidate" || kind==="scholar") {
      [low,high]=p.role==="教授"?[43,60]:p.role==="副教授"?[34,54]:[27,35];
      if(p.id==="f2") {low=34;high=37;anchor=1;}
    } else if(p.term && !p.applicationId && !p.intakeTerm) {
      low=27;high=32;anchor=p.term;
    } else {
      anchor=p.intakeTerm || p.joined || s.term;
      if(!p.applicationId && (p.stage || p.intakeTerm===1)) {
        const extra=p.term?3:Math.min(4,Math.floor((p.progress||0)/24));
        low+=extra;high+=extra;
      }
    }
    return anchor-2*draw(s.seed,key,"age-at-entry",low,high)-draw(s.seed,key,"birthday-half",0,1);
  }

  function record(s,p,kind,keepDeadline=false) {
    const book=s.people;
    const handles=keys(p);
    const key=handles.map(k=>book.aliases[k]).find(Boolean) || handles[0];
    if(!key) throw new Error("人物档案缺少身份编号");
    if(!book.cards[key]) {
      if(key==="f2" && s.chair8){
        const chair=root.Profile8.normalize(s.chair8);
        book.cards[key]={birthTerm:-80,gender:chair.gender,portraitSeed:chair.avatar};
      } else {
      const birthTerm=keepDeadline && Number.isInteger(p.retire) && p.id!=="f2"
        ? p.retire-2*retirementAge(s,p) : ageAtEntry(s,p,kind,key);
      book.cards[key]={birthTerm,gender:draw(s.seed,key,"gender",0,1) ? "女" : "男",
        portraitSeed:draw(s.seed,key,"portrait",0,0xffffffff)};
      }
    }
    if(s.chair8 && key==="f8")Object.assign(book.cards[key],{gender:"男",portraitSeed:7});
    if(s.chair8 && key==="league-r18-1")Object.assign(book.cards[key],{gender:"女",portraitSeed:9});
    for(const k of handles) book.aliases[k]=key;
    return book.cards[key];
  }

  function align(s,p) {
    if(!p.role) return;
    const bio=record(s,p,"faculty");
    p.retire=bio.birthTerm+2*retirementAge(s,p);
  }

  function link(s,from,to) {
    record(s,from,from.role?"faculty":"student");
    const key=s.people.aliases[handle(from.id)];
    for(const k of keys(to)) s.people.aliases[k]=key;
    if(to.role && !to.status) align(s,to);
  }

  function ensurePeople(s) {
    if(s.people) return;
    s.people={version:1,cards:{},aliases:{}};
    const academics=[...s.faculty,...s.pendingHires,...(s.scholarWorld?.external || [])];
    const students=[...s.students,...s.alumni];
    const graduates=new Set(students.map(d=>d.id));
    // Back-calculate established appointments from known retirement dates. For
    // returning alumni keep their student timeline, except an imminent handover.
    for(const f of academics) {
      const hasStudent=graduates.has(f.alumId || handle(f.scholarId || f.id));
      if(!hasStudent || f.retire<=s.term+2) record(s,f,"faculty",true);
    }
    for(const d of students) record(s,d,"student");
    for(const p of s.applicants) {
      const d=students.find(d=>d.id===p.studentId);
      if(d) link(s,d,p); else record(s,p,"applicant");
    }
    for(const c of s.candidates) {
      const f=academics.find(f=>f.id===c.hireId);
      if(f) link(s,f,c); else record(s,c,"candidate");
    }
    for(const c of s.mobilityOffice?.fresh || []) record(s,c,"candidate");
    for(const f of academics) align(s,f);
    // Preserve the selected portrait. Two faces with the same column and age band
    // otherwise look identical in the opening roster.
    if(s.chair8){
      const used=new Set();
      const byId=id=>s.faculty.find(f=>f.id===id);
      for(const f of [byId('f2'),byId('f8'),...s.faculty.filter(x=>!['f2','f8'].includes(x.id))]){
        if(!f)continue;
        const b=record(s,f,"faculty"),age=Math.floor((s.term-b.birthTerm)/2);
        const group=b.gender+(age<32?0:age<46?1:age<59?2:3);
        for(let i=0;i<12&&used.has(group+"/"+(b.portraitSeed%12));i++)b.portraitSeed=(b.portraitSeed+1)>>>0;
        used.add(group+"/"+(b.portraitSeed%12));
      }
    }
    for(const r of s.rivals) for(const h of r.hirings) {
      const f=s.scholarWorld?.external.find(p=>p.schoolId===r.id && p.id===h.scholarId);
      if(f) h.left=Math.max(1,f.retire-s.term+1);
    }
  }

  function profile(s,p,kind) {
    ensurePeople(s);
    const bio=record(s,p,kind);
    const staff=!!p.role || ["faculty","candidate","scholar","fresh","external"].includes(kind);
    const ref=staff && !p.role ? [...s.faculty,...s.pendingHires,...(s.scholarWorld?.external || []),...s.candidates]
      .find(f=>f.id===p.id || f.scholarId===p.id) || p : p;
    const retireAge=staff ? retirementAge(s,ref) : null;
    return {...bio,age:Math.floor((s.term-bio.birthTerm)/2),retireAge,
      retireTerm:staff ? bio.birthTerm+2*retireAge : null};
  }

  function titleAwarded(s,id) {
    for(const f of [...s.faculty,...s.pendingHires,...s.scholarWorld.external]) {
      const scholarId=f.scholarId || (f.alumId ? "alum-"+f.alumId : f.id);
      if(scholarId!==id) continue;
      align(s,f);
      if(!f.schoolId) continue;
      const hire=s.rivals.find(r=>r.id===f.schoolId)?.hirings.find(h=>h.scholarId===id);
      if(hire) hire.left=f.retire-s.term+1;
    }
  }

  root.People={profile,ensure:ensurePeople,align,link,titleAwarded};
  root.Talent = {studentTraits, facultySkills, dossier, admissionSeats};
})(typeof globalThis !== "undefined" ? globalThis : window);

;/* chair module */
(function (root) {
  "use strict";

  const requiredTerms = 3;
  const isJunior = f => f.role === "讲师" || f.role === "助理教授";

  function initialRecord(s, f) {
    // The old save contains named accepted papers, but no settled teaching or advising loads.
    const papers = s.papers.filter(p => p.leadId === f.id && p.stage === "录用");
    const previous = s.term > 1 && !s.promotionOffice;
    const founder = f.id === "f5" || f.id === "f6";
    return {
      terms: previous && founder ? s.term - 1 : 0,
      teaching: 0, research: 0, mentoring: 0, milestones: 0,
      revisionIds: papers.map(p => p.id),
      submittedIds: papers.map(p => p.id), publishedIds: papers.map(p => p.id),
      lastTerm: 0, legacy: previous
    };
  }

  function criteria(m) {
    return [
      {label:"研究", skill:1, met:m.publications >= 1 || (m.revisions >= 1 && m.research >= 4),
        detail:"录用 " + m.publications + "/1 篇，或获邀返修 " + m.revisions + "/1 篇且投入科研 " + m.research + "/4 格"},
      {label:"培养", skill:2, met:m.mentoring >= 3 && m.milestones >= 2,
        detail:"实际指导 " + m.mentoring + "/3 学期，学生跨过培养节点 " + m.milestones + "/2 次"},
      {label:"教学", skill:0, met:m.teaching >= 6, detail:"已承担教学 " + m.teaching + "/6 格"}
    ];
  }

  function history(s) {
    return s.promotionOffice?.history || [];
  }

  function dossier(s, f, used) {
    const r = s.promotionOffice?.records[f.id] || initialRecord(s, f);
    const metrics = {teaching:r.teaching, research:r.research, mentoring:r.mentoring, milestones:r.milestones,
      submissions:r.submittedIds.length, revisions:r.revisionIds.length, publications:r.publishedIds.length};
    const routes = criteria(metrics);
    const preferred = routes.find(route => route.met);
    const eligible = r.terms >= requiredTerms && !!preferred;
    let reason = "";
    if (s.ended) reason = "本届主任任期已结束";
    else if (f.retire <= s.term) reason = "本学期末退休";
    else if (s.frozenSince) reason = "财务整改期间暂停调薪";
    else if (!eligible) reason = r.terms < requiredTerms ? "还需完成 " + (requiredTerms-r.terms) + " 个在岗学期" : "再完成任一条业绩要求即可申报";
    else if (s.term % 2) reason = "已具备资格，春季开放提名";
    else if (used) reason = "本春季名额已使用，资格保留";
    else reason = "可按" + preferred.label + "业绩提名";
    return {id:f.id, name:f.name, role:f.role, target:"副教授", terms:r.terms, requiredTerms,
      metrics, routes, eligible, canNominate:eligible && !s.ended && f.retire > s.term && !s.frozenSince && s.term % 2 === 0 && !used,
      review:f.developmentContract && r.terms>=6 ? (r.terms===6?"首聘六期复核":"首聘复核后继续任教") : "", reason, salary:f.salary, nextSalary:f.salary+1, route:preferred?.label || "",
      skillBefore:preferred ? f.skill[preferred.skill] : null,
      skillAfter:preferred ? Math.min(100, f.skill[preferred.skill]+6) : null, legacy:r.legacy};
  }

  function view(s) {
    const entries = history(s);
    const used = entries.some(x => x.term === s.term);
    return {cases:s.faculty.filter(isJunior).map(f => dossier(s, f, used)),
      history:entries.map(x => ({...x})), isSpring:s.term % 2 === 0, used};
  }

  function office(s) {
    if (!s.promotionOffice) {
      const records = {};
      for (const f of s.faculty.filter(isJunior)) records[f.id] = initialRecord(s, f);
      s.promotionOffice = {records, history:[]};
    }
    return s.promotionOffice;
  }

  function startTermReview(s) {
    const book = office(s);
    for (const f of s.faculty.filter(isJunior)) {
      if (!book.records[f.id]) book.records[f.id] = initialRecord(s, f);
    }
    return {students:s.students.map(d => ({id:d.id, mentor:d.mentorId, stage:d.stage})),
      inReview:new Set(s.papers.filter(p => p.stage === "在审").map(p => p.id))};
  }

  function recordTerm(s, before) {
    const stages = new Map(s.students.map(d => [d.id, d.stage]));
    for (const a of s.alumni) if (a.term === s.term) stages.set(a.id, "毕业");
    for (const f of s.faculty.filter(isJunior)) {
      const r = s.promotionOffice.records[f.id];
      if (r.lastTerm === s.term) continue;
      r.lastTerm = s.term;
      r.terms++;
      r.teaching += f.slots.filter(k => k === "teach").length;
      r.research += f.slots.filter(k => k === "research").length;
      const advisees = before.students.filter(d => d.mentor === f.id);
      if (f.slots.includes("mentor") && advisees.length) {
        r.mentoring++;
        r.milestones += advisees.filter(d => stages.has(d.id) && stages.get(d.id) !== d.stage).length;
      }
      for (const p of s.papers.filter(p => p.leadId === f.id)) {
        if (p.submitted === s.term && !r.submittedIds.includes(p.id)) r.submittedIds.push(p.id);
        if (before.inReview.has(p.id) && p.stage === "返修" && !r.revisionIds.includes(p.id)) r.revisionIds.push(p.id);
        if (p.accepted === s.term && !r.publishedIds.includes(p.id)) r.publishedIds.push(p.id);
      }
    }
  }

  function nominate(s, id, requestedRoute) {
    const f = s.faculty.find(f => f.id === id);
    if (!f || !isJunior(f)) return {ok:false, message:"请选择仍在本系任职的讲师或助理教授。"};
    const d = dossier(s, f, history(s).some(x => x.term === s.term));
    if (!d.canNominate) return {ok:false, message:d.reason + "。"};
    const route = d.routes.find(x => x.met && (!requestedRoute||x.label===requestedRoute));
    if(!route)return {ok:false,message:"所选晋升路径尚未达到评审要求。"};
    d.skillBefore=f.skill[route.skill];d.skillAfter=Math.min(100,d.skillBefore+6);
    const entry = {id, name:f.name, from:f.role, to:d.target, term:s.term,
      route:route.label, salary:f.salary, nextSalary:d.nextSalary, evidence:{...d.metrics}, terms:d.terms,
      skillBefore:d.skillBefore, skillAfter:d.skillAfter};
    office(s).history.push(entry);
    f.role = d.target;
    root.People.align(s,f);
    f.promotionPay = {from:s.term+1, amount:d.nextSalary};
    f.skill[route.skill] = d.skillAfter;
    const previousReputation = s.reputation;
    root.ChairOffice.adjustReputation(s,1,f.name+"晋升副教授");
    const message = f.name + "凭" + route.label + "业绩晋升副教授，该项能力 " + d.skillBefore + " → " + d.skillAfter + "，学系声望 " + Math.round(previousReputation) + " → " + Math.round(s.reputation) + "。下学期起期薪由 " + entry.salary + " 调至 " + entry.nextSalary + "。";
    s.actionsLog.push(message);
    return {ok:true, message};
  }

  function scheduledRaise(s, term) {
    return s.faculty.reduce((extra, f) => extra + (f.promotionPay && f.promotionPay.from <= term ? f.promotionPay.amount-f.salary : 0), 0);
  }

  function applyRaises(s) {
    for (const f of s.faculty) {
      if (f.promotionPay && f.promotionPay.from <= s.term) {
        f.salary = f.promotionPay.amount;
        delete f.promotionPay;
      }
    }
  }

  root.FacultyPromotion = {view, nominate, startTermReview, recordTerm, scheduledRaise, applyRaises};
})(typeof globalThis !== "undefined" ? globalThis : window);

;/* chair module */
/* Doctoral training, the spring job market and the graduate record. */
(function (root) {
  "use strict";
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const round = n => Math.round(n * 10) / 10;
  const autumn = term => term % 2 === 1 ? term : term - 1;

  // Use People’s stable identity, independent of field and of the simulation RNG.
  const labels=Object.freeze(["定量","质性","理论"]);
  const specialties={
    f1:[94,49,73],f3:[86,76,58],f4:[51,94,72],f5:[52,80,86],
    f6:[78,84,64],f7:[60,70,95],f8:[47,92,76],"league-r18-1":[67,93,74]
  };
  function methods(s,f){
    const handle=String(f?.applicationId||f?.alumId||f?.scholarId||f?.id||f?.name||"").replace(/^(alum-|candidate-)/,"");
    const id=s?.people?.aliases?.[handle]||handle;
    if(id==="f2"||f===s?.chair8){
      const m=s?.chair8?.method??0;
      return [[90,61,68],[60,90,69],[64,65,90]][m].slice();
    }
    if(Object.hasOwn(specialties,id))return specialties[id].slice();
    let n=2166136261;
    for(const c of String(s?.seed??0)+"/method/"+id)n=Math.imul(n^c.charCodeAt(0),16777619);
    n=(n^(n>>>16))>>>0;
    const a=n%3,b=(a+1+((n>>>6)%2))%3, v=[0,0,0];
    v[a]=80+(n>>>8)%18;
    v[b]=61+(n>>>14)%19;
    v[3-a-b]=40+(n>>>21)%21;
    return v;
  }
  function main(s,f){const m=methods(s,f);return m.indexOf(Math.max(...m));}
  const tag=(s,f)=>labels[main(s,f)];
  function summary(s,f){return methods(s,f).map((n,i)=>labels[i]+" "+n).join(" · ");}
  function advisor(s,staff,a){
    function rank(f){
      const t=f.slots.filter(k=>k==="mentor").length;
      const n=s.students.filter(d=>d.mentorId===f.id).length;
      return (f.field===a.field?4:0)+(main(s,f)===main(s,a)?3:0)+(t?2:0)+t/(1+n);
    }
    return staff.slice().sort((u,v)=>rank(v)-rank(u))[0];
  }
  const courseIndex={methods:0,balanced:1,seminar:2};
  root.SocPeople=Object.freeze({labels,methods,main,tag,summary,advisor,course:s=>courseIndex[plan(s).course]??-1});
  const tracks = {
    methods: {name:"定量调查", text:"抽样与问卷分析，方法 +3.2。练习占用少量论文时间。", methods:3.2, originality:0, feedback:0},
    balanced: {name:"质性田野", text:"访谈、回访与笔记互评，方法 +1.2，反馈 +1.6。", methods:1.2, originality:0, feedback:1.6},
    seminar: {name:"理论研讨", text:"用同一案例对读不同解释，构想 +3.2。方法不足 65 时进度略慢。", methods:0, originality:3.2, feedback:0}
  };
  const fields = ["社会分层与流动","人口与家庭社会学","组织社会学","经济社会学","城市社会学","乡村社会学","社会理论","历史社会学","政治社会学","文化社会学","计算社会科学","健康与生命历程"];
  const traitLabels = {methods:"方法", originality:"构想", feedback:"反馈"};
  function coreTerm(s, d) {
    if (d.applicationId || s.promises.some(p => p.kind === "fund" && p.person === d.id)) return d.joined;
    // Only the two youngest members of the inherited roster are first-year students.
    return d.joined === 1 && (d.id === "d9" || d.id === "d10") ? 1 : null;
  }
  function sample(traits, axis) {
    const score=traits[axis];
    if (axis==="methods") return score>=83?"在附录中交代了抽样过程与研究局限。":score>=69?"能够独立整理材料，正在核对证据。":"研究设计还需交代材料的来源与选择。";
    if (axis==="feedback") return score>=83?"能根据审稿意见补充反例，并解释取舍。":score>=69?"修改说明能逐条回应已有意见。":"修改稿主要调整表述，下一步需要回应质疑。";
    return score>=83?"用反例区分了两种竞争性解释。":score>=69?"研究问题已具体到可以收集材料来回答。":"计划书已经选题，下一步要写出能回应经验材料的新解释。";
  }
  function prepare(s, d, intake) {
    if (d.traits) return;
    let traits = intake;
    if (!traits && d.applicationId) traits = root.Talent.studentTraits(s.seed, d.applicationId);
    if (!traits) {
      const seedTraits = root.Talent.studentTraits(s.seed, d.id);
      traits = Object.fromEntries(Object.entries(seedTraits).map(([key,value]) => [key,round(72+(value-72)*.40)]));
    }
    d.traits = {...traits};
    d.initialTraits = {...traits};
    d.profileOrigin = d.applicationId ? "入学基线" : "接任时的阶段评估";
    d.courseTerm = coreTerm(s,d);
    d.development = [];
    d.workSample={initial:sample(traits,"originality"), latest:null};
    d.rehearsals = 0;
    d.prep = clamp(d.prep || 0, 0, 100);
  }
  function writeNote(d, term, text) {
    d.development.push({term,text});
  }
  function plan(s) {
    const current = s.cohortCourses?.[autumn(s.term)] || s.cohortCourses?.[autumn(s.term)-2] || "balanced";
    return {course:current, courseName:tracks[current].name, canChoose:!s.ended && s.term % 2 === 1};
  }
  function setCourse(s, track) {
    if (!Object.hasOwn(tracks,track) || !plan(s).canChoose) return {ok:false,message:"每届新生的课程在秋季结算时确定。"};
    s.cohortCourses ||= {};
    s.cohortCourses[s.term] = track;
    const message = "本届一年级博士生的秋、春课程确定为"+tracks[track].name+"。";
    s.actionsLog.push(message);
    return {ok:true,message};
  }
  function pending(s, id) {
    return s.alumni.find(d => d.id === id && d.awaitingMarket && !d.placement);
  }
  function practice(s, d) {
    prepare(s,d);
    const previous = d.prep;
    const gain = 17*(1-previous/110)/(1+.25*d.rehearsals);
    d.prep = round(clamp(previous+gain,0,100));
    d.rehearsals++;
    d.coached = s.term;
    if (!d.awaitingMarket && !d.marketDraft) d.traits.originality = round(Math.min(100,d.traits.originality+1/d.rehearsals));
    const text = (s.term % 2 === 0 && (d.marketDraft || d.awaitingMarket) ? "春季模拟报告" : "主任一对一演练")+"让准备度从 "+round(previous)+" 升到 "+d.prep+"。";
    writeNote(d,s.term,text);
    return text;
  }
  function learn(s, d, f, attention) {
    prepare(s,d);
    const prior = {...d.traits};
    let adjustment = 0;
    const reasons = [];
    if (d.courseTerm && s.term>=d.courseTerm && s.term<d.courseTerm+2) {
      const choice = s.cohortCourses?.[d.courseTerm] || "balanced", track = tracks[choice];
      d.traits.methods += track.methods;
      d.traits.originality += track.originality;
      if (choice === "methods" || (choice === "seminar" && prior.methods < 65)) adjustment = -.8;
      d.traits.feedback += track.feedback;
      const affinity=courseIndex[choice]===main(s,d);
      if(affinity) d.traits.originality += .8;
      reasons.push(track.name+(affinity?"（方法契合）":""));
    }
    if (attention>0) {
      const fit = (f.field===d.field?1.2:.85)+(main(s,f)===main(s,d)?.22:0);
      d.traits.feedback += attention*(f.skill[2]/100)*fit;
      d.traits.originality += attention*.6*fit;
      reasons.push(f.name+"投入 "+round(attention)+" 格指导"+(main(s,f)===main(s,d)?"（同方法）":""));
    }
    const changes=[];
    for (const key of Object.keys(traitLabels)) {
      d.traits[key]=round(clamp(d.traits[key],0,100));
      const delta=round(d.traits[key]-prior[key]);
      if (delta>0) changes.push(traitLabels[key]+" +"+delta);
    }
    if (changes.length) {
      writeNote(d,s.term,reasons.join("、")+"，"+changes.join("、")+"。");
      const strongest=Object.keys(traitLabels).sort((a,b)=>(d.traits[b]-prior[b])-(d.traits[a]-prior[a]))[0];
      if (d.workSample) d.workSample.latest={term:s.term,text:sample(d.traits,strongest),source:reasons.join("、")};
    }
    const learning=1+(d.traits.feedback-72)*.010+(f.field===d.field?.10:0)+(main(s,f)===main(s,d)?.08:0);
    const independent=3+(d.traits.originality-72)*.048;
    d.prep=round(clamp(d.prep+attention*2*learning*(1-d.prep/105),0,100));
    return independent+attention*(7+f.skill[2]/30)*learning+adjustment+(d.coached===s.term?5:0);
  }
  function paper(d) {
    return round(d.traits.originality*.50+d.traits.methods*.32+d.traits.feedback*.18);
  }
  function talk(d) {
    return round(d.traits.feedback*.48+d.traits.originality*.24+d.prep*.28);
  }
  function autumnDraft(s,d,events) {
    if (s.term%2===0 || d.progress<90 || d.goal!=="学术研究" || d.placement || d.marketDraft) return;
    d.marketDraft={term:s.term,paper:paper(d)};
    const note="秋季求职论文定稿，论文质量 "+d.marketDraft.paper+" 分。下学期可参加模拟报告，春季末匹配岗位。";
    writeNote(d,s.term,note);
    events.push(d.name+"的"+note);
  }
  function graduate(s,d) {
    const a={id:d.id,name:d.name,field:d.field,goal:d.goal,term:s.term,mentorId:d.mentorId,mentorName:d.mentorName,
      academic:false,destination:"待签约",matched:null,trust:d.trust||0,offered:false,hired:false,
      awaitingMarket:!d.placement, initialTraits:{...d.initialTraits},traits:{...d.traits},graduateTraits:{...d.traits},
      profileOrigin:d.profileOrigin,development:[...d.development],workSample:d.workSample,prep:d.prep,rehearsals:d.rehearsals,coached:d.coached,
      marketDraft:d.marketDraft || null,courseTerm:d.courseTerm};
    a.intakeGoal=d.intakeGoal||d.goal;
    a.intakeTerm=d.intakeTerm||d.joined;
    a.intakeSeen=!!d.intakeSeen;
    if(d.firstPaidTerm)a.firstPaidTerm=d.firstPaidTerm;
    if (d.applicationId) a.applicationId=d.applicationId;
    if (d.dossier) a.dossier=d.dossier;
    if (d.placement) {
      a.placement={...d.placement};
      Object.assign(a,{matched:d.placement.matched,academic:d.placement.academic,destination:d.placement.destination});
    }
    root.People.link(s,d,a);
    s.alumni.push(a);
    s.ledger.outcomes.push({id:a.id,name:a.name,goal:a.goal,term:a.term,academic:a.academic,matched:a.matched,destination:a.destination});
    const funding=s.promises.find(x=>x.person===d.id && x.kind==="fund");
    if (funding) funding.status="已兑现";
    return a;
  }
  function annualCredit(s,d,placement) {
    if (!placement.matched && !placement.tour) return;
    const year=autumn(s.term);
    s.placementCredits ||= {};
    const used=s.placementCredits[year] || 0;
    const credit=Math.min(2-used,placement.tour?1.5:.25);
    if (credit<=0) return;
    s.placementCredits[year]=used+credit;
    root.ChairOffice.adjustReputation(s,credit,d.name+(placement.tour?"入选春季巡讲":"获意向岗位"));
  }
  function recordPlacement(s,d,out,events) {
    d.placement=out;
    if (d.awaitingMarket) {
      Object.assign(d,{awaitingMarket:false,academic:out.academic,matched:out.matched,destination:out.destination});
      // The assessment keeps its own outcome snapshot, independent of later hiring.
      const ledger=s.ledger.outcomes.find(a=>a.id===d.id);
      if (ledger && ledger!==d) Object.assign(ledger,{awaitingMarket:false,academic:out.academic,matched:out.matched,destination:out.destination,placement:{...out}});
    }
    annualCredit(s,d,out);
    writeNote(d,s.term,out.reason);
    events.unshift(d.name+(out.tour?"入选新星巡讲，":"完成岗位匹配，")+"去往"+out.destination+"。"+out.reason);
  }
  function professional(s,d,random,events) {
    const ability = (d.goal==="公共政策" ? d.traits.originality*.4+d.traits.feedback*.6 : d.traits.methods*.65+d.traits.feedback*.35);
    const matched = random(s)<clamp(.59+(ability-72)*.007+d.prep*.004+s.reputation*.0014,.35,.95);
    const destination=matched?(d.goal==="公共政策"?"城市政策研究院":"社会研究咨询中心"):"地方发展研究所";
    const reason=matched ? (d.goal==="公共政策"?"论文能回应政策问题，研究表达与岗位相符。":"研究设计与材料分析获得业界研究团队认可。") : "本季意向岗位未匹配，先进入地方研究岗位。";
    recordPlacement(s,d,{term:s.term,matched,academic:false,tour:false,destination,reason},events);
  }
  function opening(s,r) {
    return fields[(Number(r.id.slice(1))+Math.ceil(s.term/2))%fields.length];
  }
  function springMarket(s,random,events,ranking) {
    if (s.term%2) return;
    const active=s.students.filter(d=>d.goal==="学术研究" && !d.placement && d.marketDraft && d.marketDraft.term<s.term);
    const group=active.concat(s.alumni.filter(d=>d.goal==="学术研究" && d.awaitingMarket));
    if (!group.length) return;
    const allSchools=ranking.filter(r=>!r.self);
    const files=group.map(d=>{
      const manuscript=d.marketDraft?.paper ?? paper(d), seminar=talk(d);
      return {d,manuscript,seminar,strength:round(.68*manuscript+.32*seminar)};
    }).sort((a,b)=>b.strength-a.strength || a.d.id.localeCompare(b.d.id));
    let awarded=false;
    for (const {d,manuscript,seminar,strength} of files) {
      const tour=!awarded && !!d.marketDraft && strength>=75 && random(s)<.40;
      if (tour) awarded=true;
      const schools=allSchools.filter(row=>{
        const r=s.rivals.find(r=>r.id===row.id);
        return r && r.staff<12 && r.cash>=6;
      });
      const strong=schools.slice(0,3);
      const aligned=schools.filter(r=>opening(s,r)===d.field);
      const interview=tour && strong.length ? (strong.find(r=>opening(s,r)===d.field)||strong[Math.floor(random(s)*strong.length)]) : null;
      const chance=clamp(.55+(manuscript-72)*.007+(seminar-64)*.006+(s.reputation-44)*.0015+(tour?.07:0),.32,.94);
      const matched=schools.length>0 && random(s)<chance;
      let destination="地方发展研究所";
      if (matched) {
        const pool=aligned.length?aligned:schools;
        const employer=interview && opening(s,interview)===d.field ? interview : pool[Math.floor(random(s)*pool.length)];
        destination=employer.name;
        const rival=s.rivals.find(r=>r.id===employer.id);
        rival.cash-=2;rival.staff++;
        (s.scholarWorld.placementHolds ||= {})[d.id]=rival.id;
      }
      const evidence=manuscript>=82?"求职稿的论证与构想突出。":d.rehearsals?"主任演练改善了现场准备。":"本次评议参考论文定稿与导师指导记录。";
      const outcome="论文 "+manuscript+"、报告 "+seminar+" 分。"+evidence+(interview?"巡讲获得"+interview.name+"面试。":"")+
        (matched?"获与学术志向相符的教职。":"学术岗位未签约，本季转入专业研究岗位。");
      if (tour) {
        const f=s.faculty.find(f=>f.id===d.mentorId);
        if (f) {
          const old=f.skill[2]; f.skill[2]=Math.min(100,old+2);
          events.push(f.name+"指导巡讲入选者，指导能力 "+old+" → "+f.skill[2]+"。");
        }
      }
      recordPlacement(s,d,{term:s.term,matched,academic:matched,tour,destination,paper:manuscript,talk:seminar,interview:interview?.name||"",reason:outcome},events);
    }
  }
  function view(s) {
    const nextMarketTerm=s.term%2 ? s.term+1:s.term;
    const spring=s.term%2===0;
    const candidates=s.students.filter(d=>d.goal==="学术研究" && !d.placement && (d.marketDraft || d.progress>=80));
    const market=[...candidates,...s.alumni.filter(a=>a.awaitingMarket)].map(d=>({
      id:d.id,name:d.name,graduated:!!d.awaitingMarket,field:d.field,paper:d.marketDraft?.paper??null,
      prep:d.prep,coached:d.coached===s.term,draftTerm:d.marketDraft?.term??null,
      status:d.awaitingMarket?"已毕业 · 待签约":d.marketDraft?"秋季稿已定":spring?"达毕业线即可入场":"冲刺秋季定稿"
    }));
    return {...plan(s),nextMarketTerm,market,tracks};
  }
  root.Careers={prepare,plan,setCourse,pending,practice,learn,autumnDraft,graduate,professional,springMarket,view};
})(typeof globalThis!=="undefined"?globalThis:window);

;/* chair module */
/* Named faculty and their public, rolling academic records across the twenty departments. */
(function (root) {
  "use strict";
  const localId = "player", localName = "东岭大学";
  const fields = ["社会分层与流动","人口与家庭社会学","组织社会学","经济社会学","城市社会学","乡村社会学","社会理论","历史社会学","政治社会学","文化社会学","计算社会科学","健康与生命历程"];
  const family = Array.from("宋唐郑顾林俞江方周陶许钟陈赵彭乔燕陆段郭叶韩杨贺胡赖高马姜冯朱钱孟邵韦成沈何戴黄齐杨潘武蒋傅");
  const given = ["知行","望舒","亦青","初阳","闻溪","清越","思成","嘉树","书桐","云舟","向南","望之","思衡","明哲","黛宁","惟真","闻远","锦书","至简","梓言","彦霖","可唯","沅芷","向微","文心","景山","玉笙","南乔","疏影"];
  const tiers = [
    {tier:1,label:"青年社会学者",grant:1,reputation:2,description:"讲师或助理教授，近六学期有论文录用、承担至少两格教学或指导学生毕业。按最强单项与综合表现评选。"},
    {tier:2,label:"卓越社会学者",grant:2,reputation:4,description:"近六学期至少有一篇录用、四格教学或两人毕业。兼顾综合表现和最强单项，所有职级均可入选。"},
    {tier:3,label:"国际社会学会会士",grant:3,reputation:6,description:"副教授、教授或系主任，近六学期至少两篇录用且一篇质量达到 85。综合比较科研与整体表现。"}
  ];
  const clamp = (x,min,max) => Math.max(min,Math.min(max,x));
  const round = n => Math.round(n * 10) / 10;
  const who = f => f.scholarId || (f.alumId ? "alum-" + f.alumId : f.id);
  const schoolName = (s,id) => id === localId ? localName : s.rivals.find(r=>r.id===id)?.name || "";

  function draw(s,id,key,low,high) {
    let h=2166136261;
    for (const c of JSON.stringify([s.seed,id,key])) h=Math.imul(h^c.charCodeAt(0),16777619);
    h^=h>>>16; h=Math.imul(h,0x85ebca6b); h^=h>>>13;
    return low + (h>>>0) % (high-low+1);
  }

  function starter(s,r,index,w) {
    const id = "league-" + r.id + "-" + index;
    const kind = index%3;
    const specialty = [1,0,2][r.style];
    const focus = (specialty+kind)%3;
    const skill = [0,1,2].map(i=>clamp(Math.round(52+r.anchor*.26)+draw(s,id,"skill"+i,-8,15)+(focus===i?7:0)+(kind===2?3:0),52,98));
    const surname = family[draw(s,id,"surname",0,family.length-1)];
    let n = draw(s,id,"given",0,given.length-1);
    const names = new Set([...w.external,...s.faculty].map(f=>f.name));
    for(let attempt=0;attempt<given.length && names.has(surname+given[n]);attempt++) n=(n+1)%given.length;
    const member={id,schoolId:r.id,name:surname+given[n],role:["助理教授","副教授","教授"][kind],
      field:fields[draw(s,id,"field",0,fields.length-1)],skill,salary:kind+2+(Math.max(...skill)>90?1:0),
      protectedUntil:s.version>=6 && kind===0 ? s.term+draw(s,id,"initial-protection",2,5) : 0,
      joined:s.term,retire:s.term+draw(s,id,"retire",20-kind*6,52-kind*9),focus};
    if(s.chair8&&r.id==="r18"&&index===1){
      member.name=s.chair8.name==="顾嘉宁"?"乔静宜":"顾嘉宁";
      member.field="乡村社会学";
    }
    if(s.people) root.People.align(s,member);
    return member;
  }

  function ensure(s) {
    if (s.scholarWorld) return s.scholarWorld;
    const w=s.scholarWorld={external:[],records:{},serial:{},history:[],lastTerm:s.term-1,created:s.term,placements:{}};
    if(s.chair8) w.history.push({term:0,year:0,tier:2,label:tiers[1].label,scholarId:"f2",
      name:s.chair8.name,schoolId:"r18",school:"栖霞大学",prior:true,from:0,until:0,grant:0,reputation:0,
      reason:"赴任前在栖霞大学入选。个人称号随任，原校经费与声望不计入东岭。"});
    for (const r of s.rivals) {
      w.serial[r.id]=3;
      for(let i=0;i<3;i++) w.external.push(starter(s,r,i,w));
      // Legacy rival contracts already count towards staffing. Preserve their remaining terms.
      for (let i=0;i<r.hirings.length;i++) {
        const h=r.hirings[i];
        const alum=s.alumni.find(a=>a.academic && a.name===h.name && a.field===h.field && a.destination===r.name && !a.hired);
        const id=alum ? "alum-"+alum.id : "legacy-"+r.id+"-"+i;
        const role="副教授";
        h.scholarId=id;
        place(s,r,{id,name:h.name,field:h.field,role,skill:root.Talent.facultySkills(s,{id,role,alumId:alum?.id}),salary:h.salary,retire:s.term+h.left-1});
      }
    }
    // Only facts already recorded in a legacy save can contribute to its past evidence.
    for (const f of s.faculty) {
      const id=who(f);
      for (const p of s.papers.filter(p=>p.leadId===f.id && p.accepted>=s.term-6 && p.accepted<s.term && p.stage==="录用")) {
        const entry=evidence(w,id,p.accepted); entry.papers++; entry.best=Math.max(entry.best,p.quality);
      }
      for (const a of s.alumni.filter(a=>a.mentorId===f.id && a.term>=s.term-6 && a.term<s.term)) evidence(w,id,a.term).graduates++;
    }
    syncGraduates(s);
    return w;
  }

  function evidence(w,id,term) {
    const records = w.records[id] ||= [];
    const existing = records.find(x=>x.term===term);
    if(existing) return existing;
    const entry={term,courses:0,papers:0,best:0,graduates:0,advising:0};
    records.push(entry);
    return entry;
  }

  function place(s,r,person) {
    const w=ensure(s), id=who(person);
    const existing=w.external.find(f=>f.id===id);
    const fresh={id,name:person.name,field:person.field,role:person.role,skill:[...person.skill],salary:person.salary,
      retire:person.retire,schoolId:r.id,joined:s.term,focus:person.skill.indexOf(Math.max(...person.skill))};
    if(person.alumId || id.startsWith("alum-")) fresh.alumId=person.alumId||id.slice(5);
    if(person.developmentContract) fresh.developmentContract=person.developmentContract;
    fresh.protectedUntil=person.protectedUntil||0;
    if(s.people) root.People.link(s,person,fresh);
    if(existing) Object.assign(existing,fresh); else w.external.push(fresh);
    return id;
  }

  function detach(s,p) {
    const w=ensure(s), r=s.rivals.find(r=>r.id===p.schoolId);
    w.external=w.external.filter(f=>f.id!==p.id);
    if(!r) return;
    r.staff=Math.max(0,r.staff-1);
    r.hirings=r.hirings.filter(h=>h.scholarId!==p.id);
    r.anchor=Math.max(28,r.anchor-(Math.max(...p.skill)>=88?.85:.45));
  }

  function sign(s,id,f) {
    const w=ensure(s), p=w.external.find(x=>x.id===id && x.retire>s.term);
    if(!p||p.signedAway) return false;
    p.signedAway=s.term;
    f.scholarId=id; f.scholarOrigin=p.schoolId; f.scholarArrival=s.term+1; f.scholarOriginSince=p.joined;
    f.role=p.role; f.skill=[...p.skill]; f.retire=p.retire;
    root.People.link(s,p,f);
    if(p.developmentContract) f.developmentContract=p.developmentContract;
    const alum=s.alumni.find(a=>id==="alum-"+a.id);
    if(alum) {
      f.alumId=alum.id; alum.hired=true; alum.offered=true; alum.destination=localName;
      for(const c of s.candidates.filter(c=>c.alumId===alum.id && (c.status==="open" || c.status==="counter"))) {
        if(c.status==="counter") s.reserved=Math.max(0,s.reserved-c.offer.startup);
        c.hireId=f.id; c.status="hired";
      }
    }
    return true;
  }

  function finishMove(s) {
    const world=ensure(s);
    for(const person of world.external.filter(p=>p.signedAway===s.term))detach(s,person);
  }

  function transferBetweenRivals(s,person,buyer,fee,compensation,salary) {
    const original=ensure(s).external.find(p=>p.id===person.id && !p.signedAway);
    const seller=original&&s.rivals.find(r=>r.id===original.schoolId);
    if(!seller||seller===buyer||buyer.staff>=12||buyer.cash<fee+compensation+2*salary||original.retire<=s.term+2)return false;
    detach(s,original);seller.cash=round(seller.cash+compensation);
    buyer.cash=round(buyer.cash-fee-compensation);buyer.staff++;
    const id=place(s,buyer,{...original,salary,protectedUntil:Math.min(original.retire,s.term+6)});
    const moved=s.scholarWorld.external.find(p=>p.id===id);
    moved.joined=s.term+1;
    buyer.hirings.push({scholarId:id,name:moved.name,field:moved.field,salary,left:moved.retire-s.term});
    const alum=moved.alumId&&s.alumni.find(a=>a.id===moved.alumId);
    if(alum)alum.destination=buyer.name;
    return true;
  }

  function alumniReturn(s,c,f) {
    if(!c.alumId) return;
    const id="alum-"+c.alumId, p=ensure(s).external.find(x=>x.id===id);
    if (p) {
      sign(s,id,f);
    }
    f.scholarId=id;
  }

  function depart(s,f,r) {
    if(!r || f.retire<=s.term) return;
    const id=place(s,r,{...f,salary:f.salary+1,protectedUntil:Math.min(f.retire,s.term+6)});
    const entry=r.hirings.findLast(h=>!h.scholarId && h.name===f.name && h.field===f.field);
    if(entry) entry.scholarId=id;
    const a=f.alumId && s.alumni.find(a=>a.id===f.alumId);
    if(a) { a.hired=false; a.destination=r.name; }
  }

  function hireAtRival(s,r,c) {
    const w=ensure(s), id=c.alumId?"alum-"+c.alumId:"candidate-"+c.id;
    const entry=r.hirings.findLast(h=>h.name===c.name && h.field===c.field && !h.scholarId);
    if(!entry) return;
    const previous=w.external.find(f=>f.id===id);
    const skill=previous ? [...previous.skill] : root.Talent.facultySkills(s,c);
    if(previous) detach(s,previous);
    entry.scholarId=id;
    const person={...previous,id,name:c.name,field:c.field,role:previous?.role||c.role,skill,salary:entry.salary};
    root.People.link(s,c,person);
    entry.left=person.retire-s.term+1;
    place(s,r,person);
  }

  function expireRivalHire(s,h,r) {
    if(!h.scholarId) return;
    const w=ensure(s);
    w.external=w.external.filter(f=>f.id!==h.scholarId || f.schoolId!==r.id);
  }

  function syncGraduates(s) {
    const w=s.scholarWorld;
    for(const a of s.alumni) {
      if(!a.academic || a.hired || w.placements[a.id]) continue;
      const r=s.rivals.find(r=>r.name===a.destination);
      if(!r) continue;
      const id="alum-"+a.id;
      w.placements[a.id]=r.id;
      if(w.external.some(f=>f.id===id) || s.faculty.concat(s.pendingHires).some(f=>who(f)===id)) continue;
      const role="助理教授", salary=2, left=draw(s,id,"career",15,30);
      // A departmental placement already reported by the doctoral job market is an actual appointment.
      const alreadyReserved=w.placementHolds?.[a.id]===r.id;
      if(alreadyReserved) delete w.placementHolds[a.id];
      else r.staff++; // Previously signed appointments from v5 lacked a reservation.
      r.hirings.push({scholarId:id,name:a.name,field:a.field,salary,left});
      const person={id,alumId:a.id,name:a.name,field:a.field,role,salary,retire:s.term+left-1,skill:root.Talent.facultySkills(s,{id,role,alumId:a.id})};
      if(s.people) {
        root.People.link(s,a,person);
        r.hirings[r.hirings.length-1].left=person.retire-s.term+1;
      }
      place(s,r,person);
    }
  }

  function external(s) {
    return ensure(s).external.filter(f=>!f.signedAway&&f.retire>=s.term).map(f=>({...f,skill:[...f.skill],school:schoolName(s,f.schoolId)}));
  }

  function honours(s,id) {
    return ensure(s).history.filter(h=>h.scholarId===id).map(h=>({...h}));
  }

  function rows(s) {
    const w=ensure(s);
    const roster=s.faculty.map(f=>({person:f,schoolId:localId,incoming:false}));
    for(const p of w.external) if(!p.signedAway&&p.retire>=s.term) roster.push({person:p,schoolId:p.schoolId,incoming:false});
    for(const p of s.pendingHires) if(p.scholarOrigin) roster.push({person:p,schoolId:p.scholarOrigin,incoming:true});
    const result=roster.map(({person:p,schoolId,incoming})=>{
      const id=who(p), e={courses:0,papers:0,graduates:0,advising:0,best:0};
      for(const row of w.records[id] || []) {
        if(row.term<=w.lastTerm-6 || row.term>w.lastTerm) continue;
        for(const key of ["courses","papers","graduates","advising"]) e[key]+=row[key];
        e.best=Math.max(e.best,row.best);
      }
      const teaching=round(.82*p.skill[0]+Math.min(18,1.8*e.courses));
      const research=round(.82*p.skill[1]+.08*e.best+Math.min(10,e.papers*10/3));
      const mentoring=round(.82*p.skill[2]+Math.min(18,2.5*e.graduates+1.5*e.advising));
      const overall=round(.4*research+.3*teaching+.3*mentoring);
      const honors=honours(s,id).sort((a,b)=>b.tier-a.tier);
      return {id,name:p.name,field:p.field,role:p.role,schoolId,school:schoolName(s,schoolId),local:schoolId===localId,
        incoming,overall,teaching,research,mentoring,honor:honors[0]?.label||"",honors,
        evidence:e,since:(incoming?p.scholarOriginSince:p.scholarArrival)||p.joined||w.created,retire:p.retire,ranks:{}};
    });
    for(const dim of ["teaching","research","mentoring","overall"]) {
      result.sort((a,b)=>b[dim]-a[dim] || a.id.localeCompare(b.id));
      let rank=0;
      result.forEach((p,i)=>{if(!i || result[i-1][dim]!==p[dim]) rank=i+1; p.ranks[dim]=rank;});
    }
    for(const p of result) p.rank=p.ranks.overall;
    return result;
  }

  function grantAt(s,term) {
    const w=ensure(s);
    const payroll=term>s.term ? s.faculty.concat(s.pendingHires) : s.faculty;
    const active=new Set(payroll.filter(f=>term<=Math.min(f.retire,f.departAfter??Infinity)).map(who));
    const amounts=new Map();
    for(const h of w.history) if(h.from<=term && term<=h.until && active.has(h.scholarId)) amounts.set(h.scholarId,Math.max(amounts.get(h.scholarId)||0,h.grant));
    return [...amounts.values()].reduce((total,n)=>total+n,0);
  }

  function eligible(tier,row) {
    const {courses,papers,best,graduates}=row.evidence;
    if(tier===3) return ["副教授","教授","系主任"].includes(row.role) && papers>=2 && best>=85;
    if(tier===2) return papers>=1 || courses>=4 || graduates>=2;
    return ["助理教授","讲师"].includes(row.role) && (papers>=1 || courses>=2 || graduates>=1);
  }

  function merit(tier,row) {
    const best=Math.max(row.research,row.teaching,row.mentoring);
    if(tier===3) return .7*row.research+.3*row.overall;
    return tier===2 ? .65*row.overall+.35*best : .35*row.overall+.65*best;
  }

  function awardsBoard(s,table) {
    const chosen=s.scholarWorld.nomination;
    const candidates=table.filter(p=>p.local && !p.incoming && p.retire>=s.term).map(p=>{
      const eligibleTiers=tiers.filter(rule=>eligible(rule.tier,p)&&!p.honors.some(h=>h.tier>=rule.tier));
      return {id:p.id,name:p.name,role:p.role,tiers:eligibleTiers.map(r=>r.label),
        strength:Math.max(0,...eligibleTiers.map(r=>merit(r.tier,p))),evidence:p.evidence};
    }).filter(p=>p.tiers.length).sort((a,b)=>b.strength-a.strength||a.id.localeCompare(b.id));
    return {candidates,chosen:chosen?.term===s.term?chosen:null,open:!s.ended&&s.term%2===0&&s.interventions>0&&chosen?.term!==s.term};
  }
  function nominate(s,id) {
    const board=awardsBoard(s,rows(s)), candidate=board.candidates.find(c=>c.id===id);
    if(!board.open||!candidate)return {ok:false,message:"春季可用一次主任介入，推举一位已有参评实绩的本系学者。"};
    s.scholarWorld.nomination={term:s.term,id,name:candidate.name};s.interventions--;
    const message="已推举"+candidate.name+"参加本届人才评审。其他合资格者照常参评。";
    s.actionsLog.push(message);return {ok:true,message};
  }

  function elect(s,events) {
    const table=rows(s), year=s.term/2, granted=new Set(), names=[];
    for(const rule of [...tiers].reverse()) {
      const pool=table.filter(p=>p.retire>=s.term && !granted.has(p.id) && !p.honors.some(h=>h.tier>=rule.tier) && eligible(rule.tier,p));
      const nominee=s.scholarWorld.nomination;
      const points=p=>merit(rule.tier,p)+(nominee?.term===s.term && nominee.id===p.id && p.local ? 1.4 : 0);
      pool.sort((a,b)=>points(b)-points(a) || b.overall-a.overall || a.id.localeCompare(b.id));
      const p=pool[0]; if(!p) continue;
      const e=p.evidence;
      const reason="近六学期录用 "+e.papers+" 篇（最高质量 "+e.best+"），承担教学 "+e.courses+" 格，指导 "+e.graduates+" 人毕业；综合 "+p.overall+" 分。";
      const record={term:s.term,year,tier:rule.tier,label:rule.label,scholarId:p.id,name:p.name,schoolId:p.schoolId,school:p.school,
        from:s.term+1,until:s.term+6,grant:rule.grant,reputation:rule.reputation,reason};
      s.scholarWorld.history.push(record); granted.add(p.id); names.push(p.name+"（"+rule.label+"）");
      root.People.titleAwarded(s,p.id);
      if(p.local) {
        const delta=root.ChairOffice.adjustReputation(s,rule.reputation,p.name+"获评"+rule.label);
        events.unshift(p.name+"获评「"+rule.label+"」，本系声望 +"+delta+"。下一学期起六学期内，在岗期间每学期配套拨款 "+rule.grant+"。");
      } else {
        const r=s.rivals.find(r=>r.id===p.schoolId);
        if(r) r.anchor=clamp(r.anchor+.16*rule.reputation,28,98);
      }
    }
    events.push("第 "+year+" 年学者荣誉公布："+(names.join("、")||"本届各奖项暂缺")+"。完整名单可在学者榜查看。");
  }

  function recordExternal(s,p) {
    const w=s.scholarWorld, e=evidence(w,p.id,s.term), key="term"+s.term;
    const teaching=p.focus===0?2:1;
    e.courses=draw(s,p.id,key+"class",0,99)<76?teaching:Math.max(0,teaching-1);
    e.advising=Number(draw(s,p.id,key+"advising",0,99)<(p.focus===2?87:40));
    e.graduates=Number(e.advising>0 && draw(s,p.id,key+"graduate",0,99)<22+(p.skill[2]-70)*.4);
    const contract=p.developmentContract;
    if(contract && s.term>=contract.start && s.term<=contract.until && contract.last!==s.term) {
      const researchSlots=Math.max(0,3-e.courses-e.advising);
      const assigned=[e.courses,researchSlots,e.advising];
      for(let axis=0;axis<assigned.length;axis++) {
        const room=contract.ceilings[axis]-p.skill[axis];
        if(!assigned[axis] || room<=0) continue;
        const delta=Math.min(room,assigned[axis]+(room>=12?1:0));
        p.skill[axis]+=delta; contract.gains[axis]+=delta;
      }
      contract.last=s.term;
      contract.note=schoolName(s,p.schoolId)+"按在岗排课、科研与指导投入完成培养。";
    }
    const paidBelow=p.salary+1<((p.role==="教授"?5:p.role==="副教授"?4:2)+(honours(s,p.id).length?1:0));
    p.retentionStreak=paidBelow?(p.retentionStreak||0)+1:0;
    p.retentionStatus=p.retentionStreak>=2?"思迁":p.retentionStreak?"观望":"稳固";
    p.retentionReason=paidBelow?"期薪持续低于相近岗位参考薪资。":"近期薪资与岗位参考区间相符。";
    const chance=10+(p.skill[1]-60)*.36+(p.focus===1?12:0);
    if(draw(s,p.id,key+"paper",0,99)<chance) {
      e.papers=1; e.best=clamp(Math.round(p.skill[1]*.65)+draw(s,p.id,key+"journal",10,39),48,99);
    }
  }

  function settle(s,events,beforeTraining) {
    const w=ensure(s);
    if(w.lastTerm>=s.term) return;
    const prior=beforeTraining?.students || s.students.map(d=>({mentor:d.mentorId}));
    for(const f of s.faculty) {
      const e=evidence(w,who(f),s.term);
      e.courses=f.slots.filter(x=>x==="teach").length;
      e.advising=Number(f.slots.includes("mentor") && prior.some(d=>d.mentor===f.id));
      e.graduates=s.alumni.filter(a=>a.term===s.term && a.mentorId===f.id).length;
      const accepted=s.papers.filter(p=>p.leadId===f.id && p.stage==="录用" && p.accepted===s.term);
      e.papers=accepted.length; e.best=Math.max(0,...accepted.map(p=>p.quality));
    }
    // A scholar stays on the old institution's roster and payroll through their last term.
    const atRivals=w.external.filter(f=>!f.signedAway&&f.retire>=s.term).concat(s.pendingHires.filter(f=>f.scholarOrigin).map(f=>({...f,id:who(f),schoolId:f.scholarOrigin,focus:f.skill.indexOf(Math.max(...f.skill))})));
    for(const p of atRivals) {
      recordExternal(s,p);
      const amount=Math.max(0,...honours(s,p.id).filter(h=>h.from<=s.term && s.term<=h.until).map(h=>h.grant));
      const r=s.rivals.find(r=>r.id===p.schoolId);
      if(r && amount) r.cash=clamp(r.cash+amount,0,60);
    }
    w.lastTerm=s.term;
    for(const id of Object.keys(w.records)) {
      w.records[id]=w.records[id].filter(x=>x.term>s.term-6);
      if(!w.records[id].length) delete w.records[id];
    }
    if(s.term%2===0) elect(s,events);
    syncGraduates(s);
    w.external=w.external.filter(p=>p.retire>s.term);
    if(s.term%2===0) for(const r of s.rivals) {
      let count=w.external.filter(p=>p.schoolId===r.id).length;
      while(count<Math.min(3,r.staff)) { w.external.push(starter(s,r,w.serial[r.id]++,w)); count++; }
    }
  }

  function view(s) {
    const w=ensure(s),table=rows(s);
    return {rows:table,awardBoard:awardsBoard(s,table),history:[...w.history].sort((a,b)=>b.term-a.term || b.tier-a.tier).map(h=>({...h})),
      tiers:tiers.map(t=>({...t})),grant:grantAt(s,s.term),nextTerm:s.term%2?s.term+1:s.term};
  }

  root.Scholars={ensure,view,external,honours,finishMove,transferBetweenRivals,nominate,sign,place,depart,hireAtRival,alumniReturn,expireRivalHire,settle,grantAt};
})(typeof globalThis!=="undefined"?globalThis:window);

;/* chair module */
/* Academic employment market. Job files and negotiations are fixed for the year. */
(function (root) {
  "use strict";
  const fields = ["社会分层与流动","人口与家庭社会学","组织社会学","经济社会学","城市社会学","乡村社会学","社会理论","历史社会学","政治社会学","文化社会学","计算社会科学","健康与生命历程"];
  const surnames = ["方","吴","陈","王","韦","傅","宋","高","蔡","任","秦","段","余","尹","石","杨","吕","裴","庄","俞","欧阳","施","马","易"];
  const names = ["沐清","文澜","和光","嘉树","时安","景初","禾音","明谦","映雪","昭宁","星言","思源","舒扬","明川","一然","知遥","庭越","婉仪","修远","予禾","澜心","成蹊","楚宁","立言","启明","昭文","晋安","知予","怀真"];
  const measures = ["课堂教学","独立研究","博士指导"];
  const work = ["teach","research","mentor"];
  const limit = (value, low, high) => Math.min(high,Math.max(low,value));
  const round = value => Math.round(value*10)/10;

  function sample(s,id,key,low,high) {
    let hash = 2166136261;
    for (const ch of JSON.stringify([String(s.seed),id,key])) hash = Math.imul(hash ^ ch.charCodeAt(0),16777619);
    hash ^= hash >>> 16;
    hash = Math.imul(hash,0x85ebca6b);
    return low + ((hash ^ (hash >>> 13)) >>> 0) % (high-low+1);
  }

  function bestEmployer(s,c,schools){
    let score=-Infinity, winner;
    for(const r of schools){
      const p=root.Game.initiative(s,r);
      const fit=c.skill[p.axis]*.55+(c.ceilings?.[p.axis]??c.skill[p.axis])*.45;
      const utility=fit+Math.min(4,r.cash/8)+(p.priority?2:0)+
        sample(s,c.id,"search-"+r.id+"-"+Math.ceil(s.term/2),0,11);
      if(utility>score){score=utility;winner=r;}
    }
    return winner;
  }
  function bidAt(s,c){
    if(c.alumId)return null;
    const premium=Math.max(...c.skill)>=80||Math.max(...c.ceilings)>=95?1:0;
    const fee=c.fee+premium;
    const schools=s.rivals.filter(r=>r.staff<12&&r.cash>=fee+2*c.salary&&r.name!==c.school);
    const bidder=bestEmployer(s,c,schools);
    if(!bidder)return null;
    const axis=root.Game.initiative(s,bidder).axis;
    const add=premium&&s.v6Difficulty==="pressure"&&c.ceilings[axis]>=95&&bidder.cash>=fee+2*c.salary+1?1:0;
    return {id:bidder.id,premium:premium+add};
  }
  function competition(s,c,isFresh,external,legacy){
    if(legacy||c.alumId&&isFresh)return {bidder:"",premium:0};
    const bid=isFresh?(c.rivalBid===undefined?bidAt(s,c):c.rivalBid):null;
    const r=s.rivals.find(r=>r.id===(external?c.schoolId:isFresh?bid?.id:c.opponentId));
    let premium=0;
    if(r&&external&&c.retentionStatus!=="思迁"&&r.cash>=7){
      const axis=root.Game.initiative(s,r).axis;
      if(c.skill[axis]>=84&&c.retentionStatus!=="观望")premium=1;
    }else if(r&&!external&&r.staff<12&&r.cash>=((c.fee||1)+2*c.salary+(bid?.premium||1))){
      premium=isFresh?bid.premium:1;
    }
    const bidder=premium?r.name:"";
    return {bidder,premium};
  }
  function hireNote(r,c){
    if(r.lastCampaign)r.lastCampaign.move+=" · 签下"+c.name;
  }
  function newCohort(s, year) {
    const used = new Set([...s.faculty,...s.students,...s.candidates,...s.alumni,...root.Scholars.external(s)].map(p=>p.name));
    const population = s.rivals;
    const firstSchool = sample(s,year,"schools",0,population.length-1);
    const firstField = sample(s,year,"fields",0,fields.length-1);
    const rotation = sample(s,year,"focus",0,2);
    const files = Array.from({length:6},(_,i)=>{
      const id = "fresh-"+year+"-"+i;
      let name, attempt=0;
      do {
        name=surnames[sample(s,id,"surname"+attempt,0,surnames.length-1)] + names[sample(s,id,"name"+attempt,0,names.length-1)];
        attempt++;
      } while (attempt<50 && used.has(name));
      used.add(name);
      const focus = (rotation+i)%3;
      const skill = measures.map((axis,j)=>sample(s,id,axis,55,74)+(focus===j?9:0));
      const ceilings = skill.map((v,j)=>Math.min(100,v+sample(s,id,"ceiling"+j,6,19)+(focus===j?5:1)));
      const salary = sample(s,id,"salary",1,2);
      return {id,name,field:fields[(firstField+5*i)%fields.length],school:population[(firstSchool+i*7)%population.length].name,
        role:"助理教授",focus,skill,ceilings,salary,fee:sample(s,id,"startup",1,3),scouted:false,finished:false};
    });
    // A home candidate shares the original student identity and must hold the degree before signing.
    const eligible = [...s.alumni.filter(a=>a.awaitingMarket), ...s.students.filter(d=>d.progress>=85 && !d.placement)]
      .filter(d=>d.goal==="学术研究" && !d.hired && !d.placement).slice(0,2);
    eligible.forEach((d,i)=>{
      const c=files[5-i], traits=d.graduateTraits||d.traits||d.initialTraits||{};
      c.id="alum-"+d.id;c.alumId=d.id;c.name=d.name;c.field=d.field;c.school="东岭大学";
      c.skill=[traits.feedback||64,traits.originality||67,traits.methods||65].map(n=>Math.round(limit(n,45,90)));
      c.ceilings=c.skill.map((n,j)=>Math.min(100,n+sample(s,c.id,"homegrowth"+j,7,18)));
    });
    for(const c of files){root.People.profile(s,c,"candidate");c.rivalBid=bidAt(s,c);}
    return files;
  }

  function office(s) {
    const year=Math.ceil(s.term/2);
    if (!s.mobilityOffice || s.mobilityOffice.year!==year)
      s.mobilityOffice={year,fresh:newCohort(s,year),bids:{},settled:false};
    return s.mobilityOffice;
  }

  function resources(s) {
    const openSeats=Math.max(0,12-s.faculty.length-s.pendingHires.length);
    const availableCash=round(s.cash-s.reserved-(s.lecturer?(s.discount?4:6):0));
    let reason="";
    if (s.ended || s.term>=50) reason="本届任期内已无后续到岗学期。";
    else if (s.frozenSince) reason="财务整改中，新聘岗位冻结。";
    else if (!openSeats) reason="12 个教职岗位已满（含已签约待到岗人员）。";
    return {openSeats,availableCash,reason};
  }

  function assessment(s, c) {
    const current=["试讲中对概念误解的回应","求职论文与独立研究设计","模拟指导中给学生的反馈"];
    return [...c.skill,Math.max(...c.ceilings)].map((actual,j)=>{
      const axis=j===3?"发展潜质":measures[j];
      const broad=actual+sample(s,c.id,"broad"+j,-7,7);
      const close=actual+sample(s,c.id,"visit"+j,-3,3);
      let low=limit(broad-12,0,100),high=limit(broad+12,0,100);
      if (c.scouted) { low=Math.max(low,close-6); high=Math.min(high,close+6); }
      const level=(c.scouted?close:broad);
      const evidence=j===3
        ? (level>=88?"从两版求职稿可见，能独立吸收反馈并开辟新问题。":level>=76?"修改稿解决了核心质疑，独立开拓的能力还有待观察。":"修改主要集中于局部论证，长期成长仍待观察。")
        : current[j]+(level>=79?"有明确优势。":level>=67?"达到入职预期。":"仍需在岗练习。");
      return {label:axis,low,high,evidence};
    });
  }

  function externalTerms(s,c,honors) {
    const best=Math.max(...c.skill), grade=c.role==="教授"?2:c.role==="副教授"?1:0;
    const fee=limit(5+Math.round((best-75)/3)+grade*2+Math.min(3,honors.length*2),5,23);
    const salary=limit(Math.round(c.salary||3),2,7);
    return {suggestedFee:fee,suggestedSalary:salary,minFee:Math.max(3,fee-4),maxFee:fee+7,
      minSalary:Math.max(1,salary-1),maxSalary:salary+2,termsLeft:c.retire-s.term};
  }

  function parallelBids(s,c) {
    const alumId=c.alumId||(c.id.startsWith("alum-")?c.id.slice(5):null);
    return alumId ? s.candidates.filter(b=>b.alumId===alumId && (b.status==="open"||b.status==="counter")) : [];
  }

  function reservedFor(bids) {
    return bids.reduce((sum,b)=>sum+(b.status==="counter"?(b.offer?.startup||0):0),0);
  }

  function compensation(c,term) {
    const remaining=Math.max(0,Math.min(c.protectedUntil||0,c.retire||Infinity)-term+1);
    return Math.min(3,Math.ceil(remaining/2));
  }

  function contact(s,c) {
    const base={...c,kind:"applicant",school:c.competitor?"主动应聘 · "+c.competitor+"亦在洽谈":"主动应聘",
      skill:root.Talent.facultySkills(s,c),scouted:!!c.interviewed,fee:1,
      retire:root.People.profile(s,c,"candidate").retireTerm};
    return base;
  }

  function marketRow(s,c,isFresh,budget) {
    const book=office(s), bid=book.bids[c.id]||{};
    const active=c.kind==="applicant", external=!active&&!isFresh;
    const year=Math.ceil(s.term/2), spring=s.term%2===0;
    const honors=external?root.Scholars.honours(s,c.id):[];
    const retire=c.retire ?? root.People.profile(s,c,"candidate").retireTerm;
    const terms=external?externalTerms(s,c,honors):{
      suggestedFee:c.fee,suggestedSalary:c.salary,minFee:0,maxFee:active?8:c.fee+5,minSalary:1,maxSalary:active?6:c.salary+2,
      termsLeft:Math.min(50-s.term,retire-s.term)};
    const compensationDue=external?compensation(c,s.term):0;
    const arrival=s.term+(isFresh&&!spring?2:1);
    const payTerms=limit(Math.min(terms.termsLeft,51-arrival),0,4);
    let scholarGrantDue=0;
    for(let t=arrival;t<arrival+payTerms;t++){
      scholarGrantDue+=Math.max(0,...honors.filter(h=>h.from<=t&&t<=h.until).map(h=>h.grant));
    }
    const legacy=active&&c.status==="counter"&&c.offer&&!bid.status;
    const releasedReservation=active?(legacy?c.offer.startup:0):reservedFor(parallelBids(s,c));
    const status=bid.status||(active?({hired:"signed",lost:"closed"}[c.status]||c.status):"open");
    const open=status==="open"||status==="counter";
    const needsVisit=external&&!bid.visited;
    let blocked="";
    if(!open) blocked=status==="signed"?"已签约，不能重复聘用。":"本年度谈判已结束。";
    else if(arrival>50) blocked="本届任期内已无可到岗学期。";
    else if(retire<arrival) blocked="到岗前已达本职级退休年龄。";
    else if(isFresh&&!spring) blocked="春季开放正式报价，秋季可先考察。";
    else if(isFresh&&c.alumId&&!s.alumni.some(d=>d.id===c.alumId&&d.awaitingMarket&&!d.placement)) blocked="本人须正式毕业且仍在学术求职季，才能接受本系教职。";
    else if(external&&terms.termsLeft<=2) blocked="可在岗学期不足三期，本次不接受调任。";
    else if(budget.reason) blocked=budget.reason;
    else if(needsVisit&&s.interventions<=0) blocked="首次邀谈在职学者需要 1 次主任介入。";
    else if(budget.availableCash+releasedReservation<terms.minFee+compensationDue) blocked="可用经费不足以支付签约补助及原校补偿。";
    const strength=limit((s.reputation-44)/18,-1.5,2.5);
    const willingness=external&&c.retentionStatus==="思迁"?1:external&&c.retentionStatus==="观望"?.5:0;
    const {bidder,premium}=competition(s,c,isFresh,external,legacy);
    let bidNote=premium?bidder+(external?"有意挽留":"参与竞聘")+"，签约门槛提高 "+premium+" 点，已计入报价预估。":"";
    const eco=Soc.premium(s,c);
    if(eco)bidNote+="方法人才竞争与本系积累使门槛 "+(eco>0?"+":"")+eco+" 点。";
    const base=terms.suggestedFee+2*terms.suggestedSalary-willingness+premium+eco;
    const low=base-1-strength,high=base+2-strength;
    const inspected=!!c.scouted;
    const threshold=low+sample(s,c.id,"priorities"+year,0,30)/10;
    const lower=bid.floor??(inspected&&threshold>=(low+high)/2?(low+high)/2:low);
    const upper=bid.floor??(inspected&&threshold<(low+high)/2?(low+high)/2:high);
    const canScout=!external&&!s.ended&&!inspected&&open&&arrival<=50&&s.interventions>0;
    const dossier=active?root.Talent.dossier(s,c,"faculty"):null;
    const wantsResearch=c.preference==="研究时间"||(!active&&c.skill.indexOf(Math.max(...c.skill))===1);
    const maxRelief=legacy?Math.min(4,50-s.term):wantsResearch?Math.max(0,Math.min(2,51-arrival,terms.termsLeft)):0;
    return {id:c.id,kind:active?"applicant":isFresh?"fresh":"external",name:c.name,role:c.role,field:c.field,school:c.school,
      ...terms,bidder,premium,willingness,status,blocked,counter:bid.counter||c.counter||"",lastOffer:bid.last||(legacy?{salary:c.offer.salary,fee:c.offer.startup,relief:c.offer.relief}:null),
      scouted:inspected,canScout,needsVisit,legacy,compensation:compensationDue,maxRelief,arrival,
      scoutReason:inspected?"试讲与面谈已归档。":!open?"此次求职已经结束。":"考察消耗 1 次主任介入。",
      ...(external?{skill:[...c.skill],observations:[],notes:bidNote+"留任意愿 · "+(c.retentionStatus||"稳固")+"。"+(c.retentionReason||"暂无持续性薪资缺口记录。")+" 岗位保护"+(compensationDue?"到 "+root.Game.date(c.protectedUntil)+"，原校应收 "+compensationDue+" 单位。":"已结束，原校补偿为零。")}:
        {observations:active?(dossier?.observations||[]):assessment(s,c),notes:bidNote+(active?(dossier?.source||"本人直接投递材料。"):(c.alumId?"本系博士 · 学术志向。":"应届求职材料。")+"六个在岗学期内按实际分工成长。")}),
      responseLow:lower,responseHigh:upper,releasedReservation,payTerms,scholarGrantDue};
  }

  function previewRow(row,bid,mobility) {
    const fee=Number(bid.fee),salary=Number(bid.salary),relief=Number(bid.relief||0),comp=row.compensation||0;
    let blocked=row.blocked;
    if (![fee,salary,relief].every(Number.isInteger)||fee<row.minFee||fee>row.maxFee||salary<row.minSalary||salary>row.maxSalary||relief<0||relief>(row.maxRelief||0)) blocked="请在允许范围内拟定聘约。";
    else if (!blocked && mobility.availableCash+row.releasedReservation<fee+comp) blocked="可用经费不足以支付当日两项款项。";
    const total=fee+2*salary+relief;
    const twoYearCost=fee+comp+row.payTerms*salary;
    return {label:total>=row.responseHigh?"把握较高":total<row.responseLow?"把握较低":"仍有变数",
      today:fee+comp,termCost:salary,twoYearCost,payTerms:row.payTerms,scholarGrantDue:row.scholarGrantDue,netCost:twoYearCost-row.scholarGrantDue,blocked};
  }

  function view(s) {
    const book=office(s),budget=resources(s);
    const external=root.Scholars.external(s).map(c=>marketRow(s,c,false,budget));
    const fresh=book.fresh.map(c=>marketRow(s,c,true,budget));
    const trainees=s.faculty.filter(f=>f.developmentContract).map(f=>{
      const d=f.developmentContract;
      return {id:f.scholarId||f.id,name:f.name,remaining:Math.max(0,d.until-s.term+1),gains:[...d.gains],lastNote:d.note};
    });
    return {year:book.year,spring:s.term%2===0,...budget,external,fresh,trainees,applicants:s.candidates.filter(c=>!c.alumId||c.status==="counter"||!root.Scholars.external(s).some(x=>x.alumId===c.alumId)).map(c=>marketRow(s,contact(s,c),false,budget))};
  }

  function faculty(c,salary,s,isFresh) {
    const f={id:c.id,scholarId:c.id,name:c.name,field:c.field,role:c.role,salary,skill:[...c.skill],
      slots:["teach","research","mentor"],reliefUntil:0,alumId:c.alumId||null,lockedSlots:[],overload:0};
    root.People.link(s,c,f);
    if (isFresh) f.developmentContract={start:s.term+1,until:s.term+6,gains:[0,0,0],ceilings:[...c.ceilings],
      last:0,note:"到岗后按实际排班成长。指导训练需要名下有博士生。"};
    return f;
  }

  function act(s,type,a) {
    if(type==="marketNominate")return root.Scholars.nominate(s,a.id);
    if(type==="marketRetention")return root.ChairOffice.retain(s,a.id,a.choice);
    const book=office(s),bud=resources(s), applicant=s.candidates.find(c=>c.id===a.id);
    const c=book.fresh.find(x=>x.id===a.id)||root.Scholars.external(s).find(x=>x.id===a.id)||(applicant&&contact(s,applicant));
    if (!c||s.ended) return {ok:false,message:"这位学者已离开当前市场。"};
    const isFresh=book.fresh.includes(c),row=marketRow(s,c,isFresh,bud);
    if (type==="marketScout") {
      if (!row.canScout) return {ok:false,message:row.scoutReason};
      if(applicant)return root.Game.act(s,"interview",{id:c.id});
      c.scouted=true;s.interventions--;
      const message="听取"+c.name+"的求职报告，能力与发展潜质区间已缩小。";
      s.actionsLog.push(message);return {ok:true,message};
    }
    if (type!=="marketOffer") return {ok:false,message:"无法识别的市场操作。"};
    const quote=previewRow(row,a,bud);
    if (quote.blocked) return {ok:false,message:quote.blocked};
    const fee=Number(a.fee),salary=Number(a.salary),relief=Number(a.relief||0),total=fee+2*salary+relief;
    if(row.legacy)return root.Game.act(s,"offer",{id:c.id,salary,startup:fee,relief});
    const strength=limit((s.reputation-44)/18,-1.5,2.5);
    const prior=book.bids[c.id];
    const threshold=prior?.floor??(row.suggestedFee+2*row.suggestedSalary-row.willingness+row.premium-1-strength+sample(s,c.id,"priorities"+book.year,0,30)/10);
    const source=row.kind==="external"&&s.rivals.find(r=>r.id===c.schoolId);
    const receipt={kind:isFresh?"fresh":applicant?"applicant":"transfer",term:s.term,arrival:s.term+1,
      sourceSchoolId:source?.id||null,fee,compensation:row.compensation,salary,relief};
    let status,message,floor,counter="";
    if(total>=threshold){
      const f=faculty(c,salary,s,isFresh);
      if(isFresh)f.developmentContract.publicFile=row.observations.map(o=>o.label+" "+o.low+"–"+o.high).join("，");
      if(source){
        if(!root.Scholars.sign(s,c.id,f))return {ok:false,message:"原校名册已经改变，请重新查看。"};
        source.cash=round(source.cash+row.compensation);
        f.protectedUntil=Math.min(f.retire,s.term+6);
      }
      if(applicant){applicant.hireId=f.id;applicant.status="hired";f.dossier=root.Talent.dossier(s,applicant,"faculty");}
      if(isFresh&&c.alumId){
        const alum=s.alumni.find(d=>d.id===c.alumId);
        const placement={term:s.term,matched:true,academic:true,tour:false,destination:"东岭大学",reason:"正式毕业后接受本系应届教职。"};
        Object.assign(alum,{hired:true,awaitingMarket:false,matched:true,academic:true,destination:placement.destination,placement});
        const result=s.ledger.outcomes.find(d=>d.id===c.alumId);
        if(result)Object.assign(result,{academic:true,matched:true,destination:placement.destination,placement:{...placement}});
      }
      f.v6Deal=receipt;
      f.v6PublicFile=row.observations.map(o=>o.label+" "+o.low+"–"+o.high+"，"+o.evidence).join(" ")||c.school+" · "+c.role;
      if(relief){
        f.reliefUntil=s.term+relief;f.slots[1]="research";
        s.promises.push({id:"hire-relief-"+s.term+"-"+f.id,kind:"relief",person:f.id,name:f.name,text:"每学期保留一格研究时间",due:f.reliefUntil,status:"履行中"});
      }
      s.pendingHires.push(f);s.cash=round(s.cash-quote.today);status="signed";
      message=c.name+"已签约。付本人 "+fee+"、原校补偿 "+row.compensation+"，下学期到岗，期薪 "+salary+"。";
    }else if(!prior&&threshold-total<=3){
      status="counter";floor=Math.ceil(threshold);
      if(applicant)applicant.status="v6counter";
      counter="还差 "+(floor-total)+" 单位条件，可在本学期修改一次。每加 1 单位期薪抵 2 单位签约补助。";
      message=c.name+"提出还价。"+counter;
    }else{
      status="closed";message=c.name+"婉拒本次聘约，本年度谈判结束。";
      if(applicant)applicant.status="lost";
    }
    if(row.needsVisit)s.interventions--;
    book.bids[c.id]={status,floor,counter,last:{fee,salary,relief},visited:true,term:s.term};
    s.actionsLog.push(message);return {ok:true,message};
  }

  function train(s,events,beforeStudents=s.students) {
    for (const f of s.faculty) {
      const d=f.developmentContract;
      if (!d||s.term<d.start||s.term>d.until||d.last===s.term) continue;
      d.last=s.term;
      const notes=[];
      for (let axis=0;axis<3;axis++) {
        const slots=f.slots.filter(k=>k===work[axis]).length;
        if (!slots || (axis===2&&!beforeStudents.some(x=>(x.mentor||x.mentorId)===f.id))) continue;
        const room=d.ceilings[axis]-f.skill[axis];
        if (room<=0) continue;
        const delta=Math.min(room,slots+(room>=12?1:0));
        f.skill[axis]+=delta;d.gains[axis]+=delta;
        notes.push(measures[axis]+" +"+delta+"（"+slots+" 格"+(axis===2?"且有在读学生":"")+"）");
      }
      d.note=notes.length?notes.join("、"):"本学期的安排没有带来新的能力增长。";
      events.push(f.name+"的青年培养记录："+d.note+(s.term===d.until?"，六学期培养期结束。":""));
      if(s.term===d.until){
        const review=root.FacultyPromotion.view(s).cases.find(c=>c.id===f.id);
        if(review){
          const progress=review.routes.map(r=>r.label+"："+r.detail).join("；");
          f.probationReview={term:s.term,progress};
          events.push(f.name+"完成首聘复核，可以继续任教。"+progress+"。符合任一路径即可在下个开放春季申报。");
        }
      }
    }
  }

  function settleSpring(s,events) {
    root.Scholars.finishMove(s);
    const book=office(s);
    for(const [id,bid] of Object.entries(book.bids)){
      if(bid.status!=="counter"||bid.term>s.term||!bid.term)continue;
      bid.status="closed";bid.counter="本学期报价窗口已结束。";
      const candidate=s.candidates.find(c=>c.id===id&&c.status==="v6counter");
      if(candidate)candidate.status="lost";
    }
    if (s.term%2) return;
    if (book.settled) return;
    book.settled=true;
    if(s.term%4===0&&s.term<50){
      const candidates=root.Scholars.external(s).filter(p=>p.retire>s.term+6 && s.term-p.joined>=3 && !book.bids[p.id]?.status);
      candidates.sort((a,b)=>Number(b.retentionStatus==="思迁")-Number(a.retentionStatus==="思迁")||
        sample(s,a.id,"rival-market-"+s.term,0,65535)-sample(s,b.id,"rival-market-"+s.term,0,65535));
      for(const person of candidates){
        const terms=externalTerms(s,person,root.Scholars.honours(s,person.id));
        const fee=terms.suggestedFee,comp=compensation(person,s.term),salary=terms.suggestedSalary+1;
        const buyers=s.rivals.filter(r=>r.id!==person.schoolId&&r.staff<12&&r.cash>=fee+comp+2*salary);
        if(!buyers.length)continue;
        const buyer=bestEmployer(s,person,buyers);
        if(root.Scholars.transferBetweenRivals(s,person,buyer,fee,comp,salary)){
          hireNote(buyer,person);
          events.push(person.name+"将在下学期从"+person.school+"转任"+buyer.name+"。安家费 "+fee+"，原校补偿 "+comp+"。");
          break;
        }
      }
    }
    const files=book.fresh.filter(c=>!c.alumId && book.bids[c.id]?.status!=="signed")
      .sort((a,b)=>Math.max(...b.skill)-Math.max(...a.skill)||a.id.localeCompare(b.id));
    const placed=[];
    for (const c of files) {
      const schools=s.rivals.filter(r=>r.staff<12&&r.cash>=c.fee+2*c.salary&&r.name!==c.school);
      if (!schools.length) continue;
      const bid=c.rivalBid===undefined?bidAt(s,c):c.rivalBid;
      const first=schools.find(r=>r.id===bid?.id&&r.cash>=c.fee+2*c.salary+bid.premium);
      const dest=first||bestEmployer(s,c,schools);
      hireNote(dest,c);
      const f=faculty(c,c.salary,s,true);
      root.Scholars.place(s,dest,f);
      dest.staff++;dest.cash=round(dest.cash-c.fee-(first?bid.premium:0));
      dest.hirings.push({scholarId:c.id,name:c.name,field:c.field,salary:c.salary,left:f.retire-s.term});
      dest.anchor=Math.min(92,dest.anchor+.22);
      placed.push(c.name+" → "+dest.name);
    }
    if (placed.length) events.push("本届应届博士教职签约："+placed.join("、")+"。入职后可在学者榜查到。");
  }

  root.AcademicMarket={view,act,previewRow,train,settleSpring,compensation};
})(typeof globalThis!=="undefined"?globalThis:window);

;/* chair module */
/* Evidence-based career records. No awards alter the simulation or its random stream. */
(function(root){
  "use strict";
  const routes = [
  {
    "id": "keys",
    "title": "把钥匙交给下一任",
    "style": "平安交班",
    "condition": "完成五届正式评估，第五届过当局续任线，并通过所有已经到期的财务审查。",
    "choice": "适合初次上任。每届先保住一件眼前要紧的事，再给下一届留下一项能接着做的工作。"
  },
  {
    "id": "alumni",
    "title": "当年的学生，今天的同事",
    "style": "系友回流",
    "condition": "同一位本系博士毕业后实际赴外校任教，后来回聘到岗，并在本系晋升。",
    "choice": "帮学生找到合适的教职，留意毕业后的发展。等系里有空缺，再决定愿意拿出多少薪资与研究时间请这位校友回来。"
  },
  {
    "id": "teaching",
    "title": "黑板还热着",
    "style": "本科教学",
    "condition": "至少两届正式评估的本科教学分项在二十个系中进入前三。用封存成绩排名，同分并列。",
    "choice": "把能上好大课的老师留在课堂。研究有返修截止时，可以动用机动经费聘代课，把课位与授课质量一起保住。"
  },
  {
    "id": "journals",
    "title": "编辑部的老熟人",
    "style": "持续科研",
    "condition": "至少两个不同的五年周期，各有一篇不同的论文以本系教师为主笔，在其本系任内被综合顶刊正式录用。",
    "choice": "需要让第二批论文也有足够的主笔时间。第一篇好稿正在外审时，就要决定谁来写下一篇。"
  },
  {
    "id": "transfer",
    "title": "这笔安家费，值了",
    "style": "在职引才",
    "condition": "向一位外校在职学者支付安家费，同时向原校支付转任补偿。此人到岗后在本系主笔获综合顶刊录用，并以主导师身份带出至少一位毕业生。",
    "choice": "挑一位既能做研究又愿意带学生的人。签完合同，还要给这位新同事留出研究和指导时间。"
  },
  {
    "id": "rookies",
    "title": "春招留下的两把椅子",
    "style": "应届博士培养",
    "condition": "从应届博士市场签下两位不同的新人。两人在本系实际到岗，并分别凭不同路线完成首次校内晋升。可以分年招聘。",
    "choice": "同一轮面试里，试讲最清楚的人和论文最有意思的人各有可取之处。留下合适的教席，也给两人安排不同的第一学年。"
  },
  {
    "id": "placements",
    "title": "毕业照寄往三种地址",
    "style": "博士生职业发展",
    "condition": "至少六位不同的本系博士毕业生，首份工作各自符合入学志向。高校学术、公共政策和业界研究三类各至少两人。",
    "choice": "把同样宝贵的指导格分给三种准备。想做政策的学生需要把建议讲清楚，想进业界的学生需要拿得出手的复现工作。"
  },
  {
    "id": "budget",
    "title": "算盘旁边是奖学金",
    "style": "资助与财务",
    "condition": "最后两个五年周期的 20 个学期，期末账面余额均不低于零，期间无财务冻结。每个周期都有至少两名由你任内录取、实际领过本系博士资助的学生毕业。",
    "choice": "招生前把工资和资助一起列进未来预算。经费紧时，还能通过缓聘一人或调整排课兑现已有约定。"
  },
  {
    "id": "mentors",
    "title": "导师栏换了，答辩照常",
    "style": "博士导师接班",
    "condition": "至少两位在读博士经历原导师按计划退休。你在原导师退休前两个学期内亲自为他们更换主导师。两人随后均由各自当时选定的接任导师带到毕业，首份工作符合入学志向。同一次退休可涉及两位学生。",
    "choice": "一位导师退休腾出了教席，也留下了课题做到一半的学生。提前找能接着指导的人，要在对方课表上腾出真实的时间。"
  },
  {
    "id": "rebuild",
    "title": "这次从榜单上面找",
    "style": "弱系重建情景",
    "condition": "在公开标明的弱系重建开局中，你接手前最近一次正式评估已处在二十系的后五名。第四、第五届正式评估都进入前八。",
    "choice": "先拿到一张续聘书，再决定哪笔钱可以连续投十年。开局就能看见前任的成绩单。"
  },
  {
    "id": "honors",
    "title": "合影里有两位得主",
    "style": "年度学术荣誉",
    "condition": "两个不同年份，有两位不同的在岗学者以本系为获奖单位，分别新获不同档次的人才称号。两份颁奖记录均须来自本任期。",
    "choice": "一位青年人正需要教学与指导业绩，另一位学者有两篇稿子在冲刺。把研究时间和年度推举机会分开安排。"
  },
  {
    "id": "team",
    "title": "三张聘书，三种本事",
    "style": "组建互补师资",
    "condition": "任内三位不同的青年教师在本系晋升，封存的正式晋升依据分别为教学、研究和博士培养，每条路线各有一人。",
    "choice": "青年教师不必轮流照抄同一份履历。一位承担核心课，一位冲刺研究，还有一位需要连续带完一届学生。"
  }
];
  const badges = [
    ['qixia','学生超过了老师','在正式学科评估中，东岭大学首次超过栖霞大学。'],
    ['seats','候补群解散了','开学至少有 24 人候补，经扩充授课容量，期末需求持平或上升且候补清零。'],
    ['review','审稿人二号，已回复','在返修截止学期按时交回一篇论文，后来这篇论文被正式录用。'],
    ['interview','面谈那天，我记住了你','亲自面谈并录取一位博士生，见证其毕业并实现入学时的就业志向。'],
    ['letters','三封不同的报喜信','学术研究、公共政策、业界研究三个方向各有一位博士毕业生实现原志向。'],
    ['blackboard','黑板也能评职称','一位青年教师凭教学业绩第一次在本系晋升。'],
    ['firstFile','这份简历我留着呢','从应届市场签下的新人到岗后晋升，随后在本系首获全国人才称号。'],
    ['lineage','这回轮到你写推荐信','本系博士在外校实际任教、回聘到岗之后，又作为主导师带出一位毕业生。'],
    ['cutoff','压线也是线','在前四届正式评估中恰好位列当届续任线，并获校方续聘。']
  ].map(([id,title,condition])=>({id,title,condition}));
  const goals=['学术研究','公共政策','业界研究'];
  const entry=(term,text)=>({term,text});
  const stamp = {serial:0};
  function newId(){
    if(root.crypto?.randomUUID)return root.crypto.randomUUID();
    return Date.now().toString(36)+'-'+(++stamp.serial).toString(36)+'-'+Math.random().toString(36).slice(2);
  }
  function initialBook(s,fresh){
    // Legacy imports lacked a career id. The original seed and setup survive an export/import round trip.
    const careerId=fresh?newId():'legacy-'+JSON.stringify([s.seed,s.mode]);
    return {version:1,careerId,firstTerm:s.term,pinned:'',cover:'',awards:{},qualified:{},arrivals:[],revisions:{},handovers:{},retired:{},fiscal:{},progress:{}};
  }
  function opening(s,initial){
    const base=s.baseline;
    if(!base?.slots)return;
    const demand=s.undergradCohorts.reduce((sum,n)=>sum+n,0);
    const slots=base.slots.reduce((n,[,list])=>n+list.filter(x=>x==='teach').length,0);
    s.honorBook.open={term:s.term,demand,waiting:Math.max(0,demand-24*slots)};
    for(const d of s.students){
      d.openingMentor=d.mentorId;
      if(!d.intakeGoal)d.intakeGoal=d.goal;
      if(initial && d.applicationId && d.dossier?.inspected)d.intakeSeen=true;
    }
  }
  function ensure(s,fresh=false){
    if(s.honorBook)return s.honorBook;
    const b=s.honorBook=initialBook(s,fresh);
    opening(s,true);
    // Accepted papers, sealed assessments, alumni placements and promotion records survive migration.
    // A pending offer, an unlogged intervention or a historical cash forecast cannot supply missing events.
    for(const f of s.faculty){
      const freshHire=f.developmentContract && !f.scholarOrigin && String(f.id).startsWith('fresh-');
      const term=f.scholarArrival || (freshHire && f.developmentContract.start);
      if(term && term<=s.term)arrival(s,f,term,freshHire);
    }
    evaluate(s,s.term);
    if(!fresh)Object.values(b.awards).forEach(a=>a.announced=true);
    return b;
  }
  function arrivedId(f){return f.scholarId || (f.alumId?'alum-'+f.alumId:f.id);}
  function arrival(s,f,term,legacyFresh=false){
    const b=s.honorBook;
    if(!b || b.arrivals.some(a=>a.id===f.id && a.term===term))return;
    const deal=f.v6Deal||{}, alum=f.alumId&&s.alumni.find(a=>a.id===f.alumId);
    const outside=s.scholarWorld?.placements?.[f.alumId];
    const school=s.rivals.find(r=>r.id===outside);
    const first=alum?.placement;
    b.arrivals.push({id:f.id,scholar:arrivedId(f),term,name:f.name,kind:deal.kind || (legacyFresh?'fresh':''),fee:deal.fee??0,compensation:deal.compensation??0,
      dossier:typeof f.v6PublicFile==='string'?f.v6PublicFile:'',alumId:f.alumId||'',externalSchool:school?.name||'',
      outsideTerm:alum&&outside?Math.max(alum.term,first?.term||alum.term):0});
  }
  function reassign(s,d,to){
    const b=ensure(s), from=s.faculty.find(f=>f.id===d.mentorId);
    delete b.handovers[d.id];
    if(!from || d.openingMentor!==from.id || from.id==='f2' || from.retire<s.term || from.retire>s.term+2)return;
    b.handovers[d.id]={term:s.term,from:from.id,to:to.id,name:d.name,oldName:from.name,newName:to.name,retirement:from.retire};
  }
  function revised(s,p){
    if(p.deadline===s.term)ensure(s).revisions[p.id] ||= entry(s.term,p.leadName+'在截止学期交回《'+p.title+'》的返修稿。');
  }
  function paid(s){
    const b=ensure(s);
    b.lastPayroll=entry(s.term,'本期结清 '+s.faculty.reduce((n,f)=>n+f.salary,0)+' 单位工资和 '+s.students.length+' 单位博士资助。');
    for(const d of s.students){
      if(d.applicationId && s.promises.some(p=>p.kind==='fund' && p.person===d.id && p.status==='履行中'))d.firstPaidTerm ||= s.term;
    }
  }
  function retire(s,f){
    if(f.retire<=s.term && !(f.departAfter<=s.term))ensure(s).retired[f.id]=s.term;
  }
  function settle(s,t,waiting,wasFrozen,events){
    const b=ensure(s),o=b.open;
    if(t===1)b.openingAim13=b.pinned||'';
    b.fiscal[t]={positive:s.cash>=0,frozen:wasFrozen||!!s.frozenSince};
    if(o?.term===t && o.waiting>=24 && waiting===0){
      const demand=s.undergradCohorts.reduce((sum,n)=>sum+n,0);
      if(demand>=o.demand){
        const shifted=s.faculty.filter(f=>{
          const slots=s.baseline.slots.find(row=>row[0]===f.id)?.[1]||[];
          return f.slots.filter(x=>x==='teach').length>slots.filter(x=>x==='teach').length;
        }).map(f=>f.name);
        if(s.lecturer)shifted.push('临聘讲师');
        if(shifted.length)b.seats ||= entry(t,shifted.join('、')+'接课。本科需求 '+o.demand+' → '+demand+' 人，候补 '+o.waiting+' → 0 人。');
      }
    }
    evaluate(s,t);
    const newAwards=badges.filter(badge=>b.awards[badge.id]?.announced===false);
    if(newAwards.length){
      events.unshift('本期新成就 · '+newAwards.map(x=>'「'+x.title+'」').join('、'));
      newAwards.forEach(badge=>b.awards[badge.id].announced=true);
    }
    if(t%10===0 && b.pinned && !s.ended){
      const route=routes.find(x=>x.id===b.pinned);
      if(route)events.unshift('办系志向「'+route.title+'」 · '+b.progress[route.id]);
    }
  }
  function evaluate(s,t){
    const b=s.honorBook, awards=b.awards, qualified=b.qualified;
    const promotions=s.promotionOffice?.history || [], hats=s.scholarWorld?.history || [];
    const localAwards=hats.filter(h=>h.schoolId==='player');
    const accepted=s.papers.filter(p=>p.stage==='录用' && p.accepted>0);
    const top=accepted.filter(p=>p.target==='top');
    const records=s.assessments || [], grads=s.alumni;
    const fulfilled=grads.filter(d=>d.placement?.matched && d.goal===(d.intakeGoal||d.goal));
    const byGoal=goals.map(g=>fulfilled.filter(d=>(d.intakeGoal||d.goal)===g));
    const job=d=>entry(Math.max(d.term,d.placement.term),d.name+'博士毕业，首份工作在'+d.placement.destination+'，符合'+(d.intakeGoal||d.goal)+'志向。');
    const promotion=p=>entry(p.term,p.name+'凭'+p.route+'业绩晋升'+p.to+'。');
    const paper=p=>entry(p.accepted,p.leadName+'主笔的《'+p.title+'》获'+(p.target==='top'?'综合顶刊':'期刊')+'录用。');
    const hat=h=>entry(h.term,h.name+'以'+h.school+'为获奖单位，获「'+h.label+'」。');
    const arrive=a=>entry(a.term,a.name+'正式到本系任教。'+(a.dossier?'签约材料记载“'+a.dossier+'”':''));
    const assessed=r=>entry(r.term,'第 '+r.cycle+' 届正式评估位列 '+r.rank+' / 20，获 '+r.grade+' 档。');
    const grant=(pool,id,facts)=>{
      if(!facts.length || pool[id])return;
      const evidence=[...facts].sort((a,b)=>a.term-b.term);
      pool[id]={term:evidence[evidence.length-1].term,evidence,announced:false};
    };
    if(s.chair8 && !s.prologue8){
      const win=records.find(r=>r.rank<r.table?.find(x=>x.id==='r18')?.rank);
      if(win)grant(awards,'qixia',[entry(win.term,'第 '+win.cycle+' 轮正式评估，东岭第 '+win.rank+' 名，栖霞第 '+win.table.find(x=>x.id==='r18').rank+' 名。章明远的贺信已存入系办信箱。')]);
    }
    if(b.seats)grant(awards,'seats',[b.seats]);
    const review=accepted.find(p=>b.revisions[p.id]);
    if(review)grant(awards,'review',[b.revisions[review.id],paper(review)]);
    const interviewed=fulfilled.find(d=>d.applicationId && (d.intakeSeen||d.dossier?.inspected));
    if(interviewed){
      const note=interviewed.dossier?.observations?.[0]?.evidence;
      const at=interviewed.intakeTerm||interviewed.courseTerm;
      if(at)grant(awards,'interview',[entry(at,'研究面谈后录取'+interviewed.name+'。'+(note||'')),job(interviewed)]);
    }
    if(byGoal.every(group=>group.length))grant(awards,'letters',byGoal.map(group=>job(group[0])));
    const chalk=promotions.find(p=>p.route==='教学');
    if(chalk)grant(awards,'blackboard',[entry(chalk.term, chalk.name+'已承担 '+chalk.evidence.teaching+' 格教学。'),promotion(chalk)]);
    const press=records.find(r=>r.cycle<5 && r.rank===(r.cutoff??15) && (s.term>r.term || !s.ended || records.some(next=>next.term>r.term)));
    if(press)grant(awards,'cutoff',[entry(press.term,'第 '+press.cycle+' 届排名 '+press.rank+' / 20，恰好位于续任线，校方批准续聘。')]);
    const rookies=[],returned=[],transfer=[];
    for(const a of b.arrivals){
      const promoted=promotions.find(p=>p.id===a.id && p.term>=a.term);
      const graduate=grads.find(d=>d.mentorId===a.id && d.term>=a.term);
      if(a.kind==='fresh' && promoted && !rookies.some(x=>x.a.scholar===a.scholar)){
        rookies.push({a,p:promoted});
        const first=hats.find(h=>h.scholarId===a.scholar);
        if(first?.schoolId==='player' && first.term>=promoted.term)grant(awards,'firstFile',[arrive(a),promotion(promoted),hat(first)]);
      }
      if(a.externalSchool && a.outsideTerm && a.outsideTerm<a.term){
        const facts=[entry(a.outsideTerm,a.name+'从本系毕业后，在'+a.externalSchool+'担任教职。'),arrive(a)];
        if(promoted){returned.push(a);grant(qualified,'alumni',[...facts,promotion(promoted)]);}
        if(graduate)grant(awards,'lineage',[...facts,entry(graduate.term,'回聘后，'+a.name+'作为主导师带出了'+graduate.name+'博士。')]);
      }
      if(a.kind==='transfer' && a.fee>0 && a.compensation>0){
        transfer.push(a);
        const article=top.find(p=>p.leadId===a.id && p.accepted>=a.term);
        if(article && graduate)grant(qualified,'transfer',[entry(a.term,a.name+'正式到岗。签约时支付安家费 '+a.fee+'、原校补偿 '+a.compensation+' 单位。'),paper(article),entry(graduate.term,a.name+'指导的'+graduate.name+'博士毕业。')]);
      }
    }
    for(const x of rookies){
      const other=rookies.find(y=>y.p.route!==x.p.route);
      if(other)grant(qualified,'rookies',[arrive(x.a),promotion(x.p),arrive(other.a),promotion(other.p)]);
    }
    const goodTeaching=[];
    for(const r of records){
      const self=r.table?.find(p=>p.self);
      if(!self || r.table.length!==20)continue;
      const rank=1+r.table.filter(p=>p.teaching>self.teaching).length;
      if(rank<=3)goodTeaching.push(entry(r.term,'第 '+r.cycle+' 届本科教学 '+self.teaching+' 分，分项排第 '+rank+'。'));
    }
    if(goodTeaching.length>=2)grant(qualified,'teaching',goodTeaching.slice(0,2));
    const windows=new Map();
    for(const p of [...top].sort((a,b)=>a.accepted-b.accepted)){
      const cycle=Math.ceil(p.accepted/10);
      if(!windows.has(cycle))windows.set(cycle,p);
    }
    if(windows.size>=2)grant(qualified,'journals',[...windows.values()].slice(0,2).map(paper));
    if(byGoal.every(group=>group.length>=2))grant(qualified,'placements',byGoal.flatMap(group=>group.slice(0,2).map(job)));
    const counts=[31,41].map(start=>{
      const alumni=grads.filter(d=>d.applicationId && d.firstPaidTerm && d.term>=start && d.term<start+10);
      const finance=Array.from({length:10},(_,i)=>b.fiscal[start+i]).filter(row=>row?.positive && !row.frozen);
      return {alumni,clear:finance.length};
    });
    if(counts.every(c=>c.alumni.length>=2 && c.clear===10))grant(qualified,'budget',counts.map((c,i)=>entry(40+i*10,'第 '+(4+i)+' 届十个学期收支结算后余额均非负，期间未被冻结。受资助的'+c.alumni.slice(0,2).map(d=>d.name).join('、')+'在本届毕业。')));
    const guided=fulfilled.filter(d=>{
      const hand=b.handovers[d.id];
      return hand && hand.to===d.mentorId && hand.retirement===b.retired[hand.from] && d.term>hand.retirement;
    });
    if(guided.length>=2)grant(qualified,'mentors',guided.slice(0,2).flatMap(d=>{
      const h=b.handovers[d.id];return [entry(h.term,'你在'+h.oldName+'退休前，安排'+h.newName+'接手指导'+d.name+'。'),job(d)];
    }));
    const upper=records.filter(r=>[4,5].includes(r.cycle) && r.rank<=8);
    if(s.v6Scenario==='rebuild' && s.inheritedRank>=16 && s.inheritedRank<=20 && upper.length===2)grant(qualified,'rebuild',[entry(0,'接任前封存排名 '+s.inheritedRank+' / 20。'),...upper.map(assessed)]);
    for(const h of localAwards){
      const other=localAwards.find(x=>x.scholarId!==h.scholarId && x.tier!==h.tier && x.year!==h.year);
      if(other)grant(qualified,'honors',[hat(h),hat(other)]);
    }
    const team=['研究','教学','培养'].map(route=>promotions.find(p=>p.route===route));
    if(team.every(Boolean) && new Set(team.map(p=>p.id)).size===3)grant(qualified,'team',team.map(promotion));
    if(s.won && s.ended && records.length===5)grant(qualified,'keys',[records[0],records[2],records[4]].map(assessed));
    const count=(n,max)=>Math.min(n,max)+' / '+max;
    const inHouse=b.arrivals.filter(a=>a.externalSchool);
    b.progress={
      keys:'正式评估 '+count(records.length,5)+' 届。',
      alumni:'已有 '+inHouse.length+' 位外校任教系友回聘，回聘后晋升 '+returned.length+' 位。',
      teaching:'教学进入前三 '+count(goodTeaching.length,2)+' 届。',
      journals:'不同周期的综合顶刊录用 '+count(windows.size,2)+' 届。',
      transfer:'已双向支付并到岗 '+transfer.length+' 位。给同一位引进学者同时安排研究与博士指导。',
      rookies:'应届新人已到岗 '+new Set(b.arrivals.filter(a=>a.kind==='fresh').map(a=>a.scholar)).size+' 位，已覆盖 '+count(new Set(rookies.map(x=>x.p.route)).size,2)+' 种晋升路线。',
      placements:goals.map((g,i)=>g+' '+count(byGoal[i].length,2)).join('，')+'。',
      budget:counts.map((c,i)=>'第'+(i+4)+'届健康结算 '+count(c.clear,10)+' 期、资助毕业 '+count(c.alumni.length,2)+' 人').join('。')+'。',
      mentors:'完成退休交接并实现原志向 '+count(guided.length,2)+' 人。',
      rebuild:s.v6Scenario==='rebuild'?'第四、五届进入前八 '+count(upper.length,2)+' 届。':'从弱系重建情景开始。',
      honors:'本任期有 '+new Set(localAwards.map(h=>h.scholarId)).size+' 位本系得主，已获 '+new Set(localAwards.map(h=>h.tier)).size+' 档荣誉。',
      team:'正式晋升依据已覆盖 '+count(team.filter(Boolean).length,3)+' 条路线。'
    };
    for(const id of Object.keys(qualified))b.progress[id]='本局已经满足特色条件。'+(!s.ended?'完成五届任期后归档。':'');
  }

  // Characterize a career using only completed work and sealed records.
  // No extra eligibility path, random draw, resource, or score is created here.
  function ranked(s){
    const b=s.honorBook, z=s.soc||{}, exams=s.assessments||[];
    const completed=exams.map(r=>r.plan12).filter(g=>g?.done);
    const plans=(...keys)=>completed.filter(g=>keys.includes(g.kind)).length;
    const top=s.papers.filter(p=>p.stage==='录用'&&p.target==='top').length;
    const classLeaders=exams.filter(r=>{
      const me=r.table?.find(x=>x.self);
      return me&&r.table.filter(x=>x.teaching>me.teaching).length<3;
    }).length;
    const match=s.alumni.filter(d=>d.placement?.matched&&d.goal===(d.intakeGoal||d.goal)).length;
    const strength={
      alumni:16,transfer:15,mentors:14,team:13,rookies:12,rebuild:15,
      journals:4+Math.min(12,top/2)+Math.min(z.books||0,4)+Math.min(z.concepts||0,4)+5*plans('book','report','bookTop'),
      teaching:3+2*classLeaders+4*Number(s.mode==='teaching')+5*plans('teaching','seats'),
      placements:3+Math.min(13,match*.38)+4*Number(['mentoring','doctoral'].includes(s.mode))+5*plans('career'),
      honors:3+Math.min(13,1.2*(s.scholarWorld?.history||[]).filter(h=>h.schoolId==='player').length),
      budget:2+Math.min(13,.7*s.alumni.filter(d=>d.firstPaidTerm&&d.term>=31).length)
    };
    return routes.filter(r=>r.id!=='keys'&&b.qualified[r.id])
      .sort((a,c)=>strength[c.id]-strength[a.id]||routes.indexOf(a)-routes.indexOf(c));
  }
  function vignette13(s,choice){
    const exams=s.assessments||[],last=exams.at(-1), best=last?.bestWorks||[];
    const books=s.papers.filter(p=>p.stage==='录用'&&p.target==='book'&&p.accepted>0);
    for(const r of exams){
      const g=r.plan12;
      if(!g||g.kind!=='book'||g.done||!g.targetId||!g.closedAt)continue;
      const p=books.find(x=>x.id===g.targetId&&x.accepted>g.closedAt);
      if(p&&Number.isFinite(p.quality)){
        const inBest=exams.some(a=>a.term>=p.accepted&&a.bestWorks?.some(w=>w.id===p.id));
        return '任内获录用的 '+books.length+' 部专著中，《'+p.title+'》错过了第 '+r.cycle+' 届评估。第 '+p.accepted+' 学期，录用通知到了，质量 '+p.quality+' 分'+(inBest?'，后来入选了代表作':'')+'。';
      }
    }
    if(best.length===3&&best.every(w=>w.kind==='data')){
      const ids=best.map(w=>Number(/^panel-(\d+)$/.exec(w.id)?.[1])).sort((a,b)=>a-b);
      const joined=ids.every((x,i)=>x===ids[0]+i);
      return '最后一次评估，三席代表作都来自家庭追踪调查。'+(joined?'第 '+ids[0]+' 轮到第 '+ids[2]+' 轮，一轮也没落下。':'三份数据的质量分别为 '+best.map(w=>w.quality).join('、')+' 分。');
    }
    const matched=s.alumni.filter(d=>d.placement?.matched&&d.goal===(d.intakeGoal||d.goal));
    if(choice==='placements'&&matched.length)return '任内毕业的 '+s.alumni.length+' 位博士中，'+matched.length+' 位的第一份工作，和当年申请表上的志向相合。';
    if(books.length){
      const high=books.slice().sort((a,b)=>b.quality-a.quality)[0];
      return '系里的书架上添了 '+books.length+' 部专著。第 '+high.accepted+' 学期，'+high.leadName+'的《'+high.title+'》获录用。';
    }
    if(choice==='journals'){
      const tops=s.papers.filter(p=>p.target==='top'&&p.stage==='录用'&&p.accepted);
      if(tops.length)return '这 '+tops.length+' 封综合顶刊的录用信，分别来自 '+new Set(tops.map(p=>Math.ceil(p.accepted/10))).size+' 届任期。第一封写给了《'+tops.slice().sort((a,b)=>a.accepted-b.accepted)[0].title+'》的作者。';
    }
    if(choice==='honors'){
      const hats=(s.scholarWorld?.history||[]).filter(h=>h.schoolId==='player');
      if(hats.length)return '这张合影里有 '+new Set(hats.map(h=>h.scholarId)).size+' 位本系得主，系办为他们整理了 '+hats.length+' 份获奖记录。';
    }
    const full=s.history?.filter(t=>t.waitlist===0).length||0;
    if(choice==='teaching'&&full)return '这段任期里有 '+full+' 个学期，最后一名候补学生也等到了课位。';
    const g=exams.map(a=>a.plan12).filter(g=>g?.done&&g.title).at(-1);
    if(g)return '第 '+g.cycle+' 届写下的「'+g.title+'」，如今可以在交接本上打勾了。';
    if(best.length&&best[0].title)return '最后一次评估，写在代表作第一行的是《'+best[0].title+'》。';
    return '';
  }
  function replayAdvice13(s,endings,collection=[]){
    // Collection is provided by the yearbook UI. Loading a file or changing
    // the cover never changes the caller's scenario or a personal best.
    const known=new Set([...collection,...endings.filter(x=>x.earned).map(x=>x.id)]);
    const all=endings.every(a=>known.has(a.id));
    const past=s.assessments||[], last=past.at(-1);
    const canCompare=!!(last&&Number.isFinite(last.score)&&Number.isInteger(last.rank));
    const other=s.v6Scenario!=='rebuild'&&!known.has('rebuild')?endings.find(a=>a.id==='rebuild'):null;
    const pool=endings.filter(a=>!a.earned&&(a.id!=='rebuild'||s.v6Scenario==='rebuild'));
    const fallback={all,other,next:null,prior:canCompare?{rank:last.rank,score:last.score,cycle:last.cycle,term:last.term}:null};
    if(!past.length&&!s.history?.length)return {...fallback,other:null};
    if(all||!pool.length)return fallback;
    const b=s.honorBook, hired=b.arrivals||[], hats=(s.scholarWorld?.history||[]).filter(h=>h.schoolId==='player');
    const promotions=s.promotionOffice?.history||[];
    const first=s.alumni.filter(d=>d.placement?.matched&&d.goal===(d.intakeGoal||d.goal));
    const shortage=goals.map(g=>[g,Math.max(0,2-first.filter(d=>(d.intakeGoal||d.goal)===g).length)]).filter(pair=>pair[1]);
    const tracks=['研究','教学','培养'].filter(k=>!promotions.some(p=>p.route===k));
    const positions=hired.filter(a=>a.kind==='fresh');
    const placed=hired.some(a=>a.externalSchool), transferred=hired.some(a=>a.kind==='transfer'&&a.fee>0&&a.compensation>0);
    const teaching=past.some(e=>{const self=e.table?.find(x=>x.self);return self&&e.table.filter(x=>x.teaching>self.teaching).length<3});
    const accepted=s.papers.some(p=>p.stage==='录用'&&p.target==='top');
    const dataOnly=last?.bestWorks?.length===3&&last.bestWorks.every(w=>w.kind==='data');
    const nextCycle=Math.max(1,Math.min(5,past.length+Number(s.ending==='财务解聘'&&last?.term!==s.term)));
    const progress={
      keys:[past.length/5,'先守住第 '+nextCycle+' 届的续任线和账面余额。'],
      alumni:[placed?.75:0,placed?'还差回聘系友的校内晋升。':'先让一位毕业生在外校取得教职，再留意回聘机会。'],
      teaching:[teaching?.5:0,'教学分项还差 '+(teaching?1:2)+' 届进入前三。'],
      journals:[(accepted?.6:0)+(dataOnly?.55:0),'综合顶刊录用还需覆盖 '+(accepted?1:2)+' 个不同的五年周期。'],
      transfer:[transferred?.5:0,transferred?'核对同一名转任教师的顶刊与博士毕业记录。':'还需签下一名同时支付安家费和转任补偿的教师。'],
      rookies:[Math.min(2,positions.length)/4,positions.length>=2?'还需让两位新人走不同路线晋升。':'还需从应届市场聘到 '+(2-positions.length)+' 位新人。'],
      placements:[1-shortage.reduce((n,x)=>n+x[1],0)/6,shortage.length?shortage[0][0]+'方向还差 '+shortage[0][1]+' 名对口就业博士。':'先保住五届任期。'],
      budget:[Math.min(.6,past.length/10),'最后两届都要保持财务健康，并各有 2 位受资助博士毕业。'],
      mentors:[Object.keys(b.handovers||{}).length?.45:0,'补足两名由接任导师带到毕业且首份工作对口的博士。'],
      rebuild:[past.some(a=>a.cycle>=4&&a.rank<=8)?.5:0,'第四、五届都要进入前八。'],
      honors:[hats.length?.5:0,'核对得主、荣誉档次和年份，三项都要不同。'],
      team:[(3-tracks.length)/3,'还缺'+(tracks.join('、')||'不同教师的')+'晋升记录。']
    };
    const order=a=>Number(!known.has(a.id))*10+(a.eligible?1:progress[a.id][0]);
    pool.sort((a,b)=>order(b)-order(a));
    const candidate=pool[0];
    const gap=candidate.eligible&&!s.won?'特色条件已经满足，下一局还要完成五届任期。':progress[candidate.id][1];
    const step={
      keys:'先在总览核对预估排名与经费结余，离续任线最近时再调整排班。',
      alumni:'春季先辅导一位志在高校的博士，毕业后在招聘市场留意这位校友。',
      teaching:'从排班页试着给授课能力强的老师添一格教学，再检查返修截止。',
      journals:(dataOnly?'上次三席都留给了追踪调查。':'')+'先找一篇有充足科研时间的工作论文，比较顶刊的返修期限。',
      transfer:'到在职引才页查看补偿要求，优先考虑能同时主笔和带学生的学者。',
      rookies:'春招先看试讲与论文，再给两位新人分别安排教学和研究时间。',
      placements:'从秋季申请材料看求职志向，把指导格留给该方向即将上市场的博士。',
      budget:'每年秋招前，把新生资助和下学期工资一起列入预算。',
      mentors:'在师资页查退休日期，提前一至两个学期为在读博士选好接任导师。',
      rebuild:'前期先守住续任线，第三届查看与第八名差距最大的一项。',
      honors:'春季先对照年度人才荣誉的候选人，考虑为哪位老师使用推举机会。',
      team:'在晋升页查三条路线各缺什么，再把相应课位、稿件和博士交给不同青年教师。'
    };
    return {...fallback,next:{...candidate,gap,choice:step[candidate.id],unseen:!known.has(candidate.id)}};
  }
  function currentOutcome(s){
    if(!s.ended)return null;
    const b=s.honorBook, last=s.assessments?.at(-1), row=s.history?.at(-1);
    if(s.won){
      const choice=[b.cover,b.pinned,...ranked(s).map(r=>r.id),'keys'].find(id=>b.qualified[id])||'keys';
      const info=routes.find(r=>r.id===choice);
      return {id:choice,title:info.title,term:s.term,vignette13:vignette13(s,choice),reason:'完成五届共二十五年任期。'+(last?'末届正式评估排名第 '+last.rank+' / 20，获 '+last.grade+' 档。':''),evidence:b.qualified[choice]?.evidence||[]};
    }
    const finance=s.ending==='财务解聘', cutoff=last?.cutoff??15, near=!finance && last?.rank===cutoff+1;
    const id=finance?'finance':near?'near':'assessment';
    const title=finance?'账本先交班':near?'差一把椅子':'交接清单还有下一页';
    const reason=finance?'整改到期，结算后账面仍缺 '+Math.max(0,-(row?.cash??s.cash))+' 单位，校方终止本届任期。':'本届正式评估排名第 '+(last?.rank??'—')+'，当届续任线为第 '+cutoff+' 名。';
    const facts=Object.values(b.awards).sort((a,c)=>c.term-a.term)[0]?.evidence?.slice(-1)||[];
    if(finance && b.lastPayroll)facts.push(b.lastPayroll);
    if(last?.term===s.term && finance)facts.push(entry(s.term,'同学期评估排名第 '+last.rank+'，获 '+last.grade+' 档。'));
    facts.push(entry(s.term,reason));
    return {id,title,term:s.term,reason,evidence:facts};
  }
  function view(s){
    const b=ensure(s), outcome=currentOutcome(s);
    const result=(definition,record,earned)=>({...definition,earned,term:record?.term||0,evidence:record?.evidence||[]});
    const achievements=badges.filter(x=>x.id!=='qixia'||s.chair8).map(x=>result(
        x.id==='qixia'&&!b.awards.qixia?{...x,title:'一封未拆的信',condition:'隐藏成就。有人一直留意着东岭的正式评估结果。'}:x,
        b.awards[x.id],!!b.awards[x.id]));
    const endings=routes.map(x=>({...result(x,b.qualified[x.id],!!(s.won && s.ended && b.qualified[x.id])),eligible:!!b.qualified[x.id],progress:b.progress[x.id]||''}));
    const next=s.ended?replayAdvice13(s,endings).next:null;
    return {careerId:b.careerId,pinned:b.pinned,cover:b.cover,firstTerm:b.firstTerm,achievements,endings,outcome,final:outcome,
      next,scenario:s.v6Scenario,recent:achievements.filter(x=>x.earned && x.term===(s.ended?s.term:s.term-1))};
  }
  function act(s,type,id){
    const b=ensure(s);
    if(type==='honorPin' && !s.ended && (id==='' || routes.some(r=>r.id===id))){
      if(id==='rebuild'&&s.v6Scenario!=='rebuild')return {ok:false,message:'这条志向仅适用于弱系重建开局。'};
      b.pinned=id;return {ok:true,message:id?'已置顶本局办系志向。':'已改为自由经营。'};
    }
    if(type==='honorCover' && s.ended && s.won && routes.some(r=>r.id===id) && b.qualified[id]){
      b.cover=id;return {ok:true,message:'已更换本局交接档案封面。'};
    }
    return {ok:false,message:'当前无法更改这项任期记录。'};
  }
  root.Honors={replayAdvice13,ensure,opening,settle,paid,revised,reassign,retire,arrival,evaluate,view,act};
})(typeof globalThis!=='undefined'?globalThis:window);

;/* chair module */

// Three continuing field relationships and one panel survey. All mutable values stay in the career.
(function(root){
  'use strict';
  const bound=x=>Math.max(0,Math.min(100,x));
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cost=s=>Math.round((s.cash-(s.reserved||0)-(s.lecturer?(s.discount?4:6):0))*10)/10;
  const until=f=>f?Math.min(f.retire??Infinity,f.departAfter??Infinity):0;
  const staff=(s,id)=>s.faculty.find(f=>f.id===id);
  function init(s){
    const soc=s.soc||(s.soc={});
    if(soc.assets)return soc.assets;
    const sites=[['江湾村','代际迁移',30,84,'f8'],['河西社区','邻里互助',14,74,'f4'],['东港工厂','工人家庭',8,65,'f3']]
      .map(([name,topic,years,trust,lead])=>({name,topic,years,trust,lead,heir:null,passed:false}));
    return soc.assets={sites,waves:0,streak:0,last:0,left:0,skill:0,ticked:0};
  }
  function successor(s,a,site){
    const used=a.sites.flatMap(x=>[x.heir,x.lead]);
    const merit=f=>root.SocPeople.methods(s,f)[1]+(f.slots.includes('research')?8:0)+(f.slots.includes('mentor')?6:0)-(used.includes(f.id)?100:0);
    return s.faculty.filter(f=>f.id!==site.lead&&until(f)>s.term+1&&!f.departAfter).sort((f,g)=>merit(g)-merit(f))[0];
  }
  function fieldDelta(s,x){
    const f=staff(s,x.lead),r=f?.slots.includes('research'),m=f?.slots.includes('mentor');
    if(!r&&!m)return -4;
    return (r&&m)||[1,3].includes(s.soc.focus)?1:-1;
  }
  function renew(s,a){return !!a.waves&&s.term-a.last<=2;}
  function view(s){
    const a=s.soc?.assets;
    if(!a)return {sites:0,trust:0,waves:0,heirs:0,survey:false,left:0,due:'',streak:0};
    const alive=a.sites.filter(x=>x.trust>0);
    const next=alive.find(x=>!x.heir&&until(staff(s,x.lead))<50&&until(staff(s,x.lead))<=s.term+1);
    const weak=a.sites.find(x=>x.trust<=25);
    const due=next?next.name+'待交接':!a.left&&renew(s,a)&&s.term<=47?'追踪调查可续访':weak?weak.name+(weak.trust?'信任偏低':'已中断'):'';
    return {sites:alive.length,trust:alive.length?Math.round(alive.reduce((n,x)=>n+x.trust,0)/alive.length):0,
      heirs:alive.filter(x=>x.passed).length,waves:a.waves,streak:a.streak,left:a.left,survey:a.left>0,due:s.ended?'':due};
  }
  function options(s,a){
    const out=[];
    function add(id,label,fee,apply){
      let reason=s.ended?'任期已结束':s.interventions<1?'本期介入已用完':fee&&s.frozenSince?'经费冻结':cost(s)<fee&&fee>0?'机动经费不足':'';
      out.push({id,label,fee,reason,apply});
    }
    a.sites.forEach((x,i)=>{
      const f=staff(s,x.lead),g=successor(s,a,x);
      if(x.trust&&until(f)<=s.term+1&&until(f)<50&&!x.heir&&g){
        add('pass'+i,'带'+g.name+'回访',0,()=>{
          x.heir=g.id;
          return g.name+'与'+(f?.name||'原负责人')+'共同回访'+x.name+'，离任时将平稳交接。';
        });
      }else if(x.trust<=45 && x.visited!==s.term && (until(f)>s.term||g)){
        const alive=x.trust>0;
        add('visit'+i,alive?'回访 · 信任 +25':'重建联系',alive?2:4,()=>{
          if(!alive){x.lead=(g||f).id;x.heir=null;x.passed=false;}
          x.trust=alive?bound(x.trust+25):42;
          x.visited=s.term;
          return x.name+(alive?'回访完成':'恢复联络')+'，信任 '+x.trust+'。';
        });
      }
    });
    if(!a.left&&s.term<=47){
      const ongoing=renew(s,a);
      add('survey',ongoing?'续访原样本':a.waves?'重新抽样':'启动基线调查',ongoing?4:6,()=>{
        a.left=4;a.skill=0;
        if(!ongoing)a.streak=0;
        return '家庭与社会变迁调查第 '+(a.waves+1)+' 轮启动，四学期后交付。';
      });
    }
    return out;
  }
  function act(s,id){
    const reject=message=>({ok:false,message});
    if(!s.soc?.assets||s.ended||s.prologue8)return reject('暂时不能安排这项工作。');
    const a=s.soc.assets,op=options(s,a).find(x=>x.id===id);
    if(!op||op.reason)return reject(op?.reason||'该安排已完成或条件已变。');
    s.cash=Math.round((s.cash-op.fee)*10)/10;s.interventions--;
    const message=op.apply();
    (s.actionsLog||=[]).push(message);
    return {ok:true,message};
  }
  function tick(s,events=[]){
    if(s.prologue8||s.ended||!s.soc)return;
    const a=init(s);
    if(a.ticked>=s.term)return;
    a.ticked=s.term;
    for(const site of a.sites){
      if(!site.trust)continue;
      const f=staff(s,site.lead),g=staff(s,site.heir),before=site.trust;
      if(site.heir&&until(g)<=s.term)site.heir=null;
      site.trust=bound(site.trust+fieldDelta(s,site));
      if(until(f)<=s.term&&s.term<50){
        const heir=site.heir?g:successor(s,a,site);
        if(site.heir){
          site.trust=bound(site.trust+6);site.passed=true;
          events.push(site.name+'的老朋友认出了'+heir.name+'，把新一年的回访本交到这位接班人手里。信任 +6。');
        }else{
          site.trust=heir?bound(site.trust-20):0;site.passed=false;
          if(heir)events.push(site.name+'交接仓促，'+heir.name+'临时接手。信任 −20。');
        }
        site.lead=heir?.id||null;site.heir=null;
      }
      if(!site.trust){site.passed=false;events.push(site.name+'的联系中断，历年笔记保留。可在「田野与追踪调查」重新拜访。');}
      else if(before>25&&site.trust<=25)events.push(site.name+'信任降至 '+site.trust+'，可以安排回访。');
    }
    if(!a.left)return;
    const capacity=Math.max(0,...s.faculty.filter(f=>f.slots.includes('research')).map(f=>root.SocPeople.methods(s,f)[0]));
    a.skill+=capacity;
    if(--a.left>0)return;
    a.waves++;a.streak++;a.last=s.term;
    const quality=Math.max(72,Math.min(93,Math.round(72+a.skill/32+Math.min(8,(a.streak-1)*2))));
    const title='家庭与社会变迁调查 · 第 '+a.waves+' 轮';
    s.ledger.works.push({id:'panel-'+a.waves,title,quality,journal:'追踪调查',kind:'data',term:s.term});
    s.soc.service=bound((s.soc.service||0)+4);
    events.unshift('《'+title+'》已入库，代表作质量 '+quality+'。'+(s.term<47?'接下来两个学期内可续访原样本。':''));
  }
  function html(s,v){
    const a=s.soc?.assets;
    if(!a)return '<p>本任期暂无田野记录。</p>';
    const ops=options(s,a);
    const button=id=>{
      const op=ops.find(x=>x.id===id);
      return !op?'':'<button class="btn sa-act" type="button" data-asset="'+id+'"'+(op.reason?' disabled':'')+'>'+esc(op.label)+(op.fee?'　经费 −'+op.fee:'')+(op.reason?'（'+esc(op.reason)+'）':'')+'</button>';
    };
    const rows=a.sites.map((x,i)=>{
      const f=staff(s,x.lead),g=staff(s,x.heir),d=fieldDelta(s,x);
      const msg=!x.trust?'联系中断':g?'接班人 · '+g.name:until(f)<=s.term+1&&until(f)<50?'离任临近，未交接将损失 20 点信任':x.passed?'已传给新一代':'';
      return '<div class="sa-row"><div><strong>'+esc(x.name)+'</strong><small>'+(x.years+Math.floor((s.term-1)/2))+' 年 · '+esc(x.topic)+'</small><b>信任 '+x.trust+(x.trust&&!s.ended?'（'+(d>0?'+':'')+d+'）':'')+'</b></div><span>'+esc(f?.name||'待恢复')+(msg?'　'+esc(msg):'')+'</span>'+button('pass'+i)+button('visit'+i)+'</div>';
    }).join('');
    const desc=a.left?'第 '+(a.waves+1)+' 轮进行中，还需 '+a.left+' 学期。':s.term>47?'剩余任期不足四学期。':renew(s,a)?'续访期限还剩 '+(a.last+3-s.term)+' 学期。错过需重新抽样。':a.waves?'原样本已中断，新一轮需重新抽样。':'首次调查建立家庭样本。';
    return '<div class="sa-body"><div class="sa-meta">机动经费 '+cost(s)+'　·　剩余介入 '+s.interventions+' 次　·　每项操作用 1 次</div>'+
      '<h3>长期田野点</h3>'+rows+'<details><summary>怎样维持联系？</summary>负责人同时安排科研和指导，信任 +1。全系侧重质性或混合研究时，安排其中一项也能 +1。其余只做一项 −1，两项都没安排 −4。括号为本期日常变化。</details>'+
      '<h3>家庭与社会变迁调查 <small>已完成 '+a.waves+' 轮</small></h3><div class="sa-panel">'+esc(desc)+'每轮四学期，数据集可参评代表作。连续续访和有科研时间的定量教师能提升质量。'+button('survey')+'</div></div>'+
      '<div class="dialog-actions"><button class="btn" data-route="schedule" data-focus="staff">调整排班</button><button class="btn btn-primary" data-main="close">完成</button></div>';
  }
  root.SocAssets={init,tick,view,act,html};
})(typeof globalThis!=='undefined'?globalThis:window);

// The peer review is read-only. Each assessment keeps its own copy, so
// a later change of direction never rewrites an earlier colleague's verdict.
(function(root){
  'use strict';
  const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n=x=>Number.isFinite(+x)?+x:0;
  const fmt=x=>Math.round(n(x)*10)/10;
  function facts(s,r={}){
    const a=s.soc||{}, b=root.SocAssets&&s.soc?root.SocAssets.view(s):{};
    const tr=[0,1,2].map(i=>n(a.trad?.[i]));
    const dominant=tr.indexOf(Math.max(...tr));
    const use=[0,1,2,3].map(i=>n(a.usage?.[i]));
    const peak=['定量','质性','理论'][dominant];
    const low=['定量','质性','理论'][tr.indexOf(Math.min(...tr))];
    const row=r.table?.find(x=>x.self)||{};
    return {tr,dominant,use,peak,low,staff:s.faculty?.length||0,
      local:n(a.local),world:n(a.world),service:n(a.service),cohesion:n(a.cohesion),
      books:n(a.books),reports:n(a.reports),concepts:n(a.concepts),mixed:n(a.mixed),
      localPubs:n(a.localPubs),worldPubs:n(a.worldPubs),
      sites:n(b.sites),waves:n(b.waves),trust:n(b.trust),heirs:n(b.heirs),
      rank:n(r.rank||row.rank),localRank:n(r.localRank||row.localRank),worldRank:n(r.worldRank||row.worldRank)};
  }
  function paths(f){
    const at=(label,val,target)=>({text:label+' '+fmt(val)+' / '+target,met:val>=target});
    const below=(label,val,limit)=>({text:label+' '+(val>0?fmt(val):'待评')+' ≤ '+limit,met:val>0&&val<=limit});
    const list=(title,line,...checks)=>({title,line,checks,ok:checks.every(x=>x.met),done:checks.filter(x=>x.met).length});
    return [
      list('最后的田野','许老师的旧笔记又添了一行字。写它的人，出生在第一轮访谈之后。',at('田野点',f.sites,3),at('交接',f.heirs,1),at('专著',f.books,1)),
      list('数据里的中国','学生要研究家庭变迁，导师递过去一张数据字典。“这道题，我们早替你问过了。”',at('调查波次',f.waves,3),at('定量',f.tr[0],68)),
      list('一个学派的诞生','读书会上，学生花了两小时反驳导师的概念。散会时，大家已经开始用它了。',at('理论',f.tr[2],80),at('原创概念',f.concepts,2),at('专著',f.books,1)),
      list('从中国经验出发','从中国经验里提出来的概念，出现在一篇研究拉丁美洲的论文里。',below('本土排名',f.localRank,4),at('原创概念',f.concepts,1),at('国际发表',f.worldPubs,2)),
      list('世界的东岭','从前出国开会，先得介绍东岭在哪儿。现在，大家问东岭今年还招不招人。',below('国际排名',f.worldRank,3),at('国际发表',f.worldPubs,4)),
      list('兼容并包','三位老师对同一篇论文的意见完全相反。难得的是，他们愿意一起带这个学生。',at('最弱传统',Math.min(...f.tr),65),at('凝聚力',f.cohesion,65),at('混合研究',f.mixed,2)),
      list('小而卓越','来访者绕了一圈，问东岭的其他老师都在哪儿。系办说，您已经见全了。',below('在岗教师',f.staff,8),at('最强传统',Math.max(...f.tr),83),below('评估排名',f.rank,6)),
      list('报告出了校门','这次回访，街道的人拿出你们写的报告。空白处记满了他们自己的改法。',at('社会贡献',f.service,70),at('研究报告',f.reports,3)),
      list('另一所栖霞大学','校庆时，老教授对着新楼点了点头。“真像栖霞。”没人听出这算不算一句夸奖。',at('国际影响',f.world,72),{text:'质性 '+fmt(f.tr[1])+' ≤ 55',met:f.tr[1]<=55}),
      list('指标的胜利','会上全票通过了新五年规划。会后，三位老师分别向系办要了离职证明的模板。',below('评估排名',f.rank,4),{text:'凝聚力 '+fmt(f.cohesion)+' ≤ 42',met:f.cohesion<=42})
    ];
  }

  function direction13(s,a){
    const z=s.soc,f=facts(s,a),fm=['定量','质性','理论','跨方法'],rm=['本土深耕','国际发表','双向对话'];
    if(s.prologue8||!a?.niche||!fm[z?.focus]||!rm[z.reach]||!Array.isArray(z.trad)||!Array.isArray(z.usage))return null;
    const target=fm[z.focus]+' · '+rm[z.reach],span=f.use[z.focus],count='任内累计 '+span+' 学期侧重'+fm[z.focus]+'。';
    const lead=Math.max(...f.use),need=Math.ceil(lead/2),low=Math.min(...f.tr),parts=[];
    if(a.niche==='公共社会学'){
      parts.push('社会贡献 '+fmt(f.service)+'（要求 80），报告 '+f.reports+' 项（要求 3），本土影响比国际高 '+fmt(f.local-f.world)+' 分（要求 10）。三项同时满足，优先评为公共社会学。');
    }else if(a.niche==='混合研究'){
      parts.push('三种传统最低 '+fmt(low)+'（要求 65），混合成果 '+f.mixed+' 项（要求 2）。跨方法投入 '+f.use[3]+' 学期，达到最常用方向学期数的一半。');
    }else{
      if(z.focus===3||f.use[3]===lead){
        parts.push('混合成果 '+f.mixed+' 项'+(f.mixed<2?'，还差 '+(2-f.mixed)+' 项':'')+'。');
        if(low<65)parts.push(f.low+'传统 '+fmt(low)+'，距 65 还差 '+fmt(65-low)+'。');
        if(f.use[3]<need)parts.push('跨方法还差 '+(need-f.use[3])+' 学期才达到当前最常用方向的一半。');
      }
      const tie=f.tr.filter(x=>x===f.tr[f.dominant]).length>1;
      parts.push(f.peak+'传统 '+fmt(f.tr[f.dominant])+(tie?' 并列最高，按定量、质性、理论次序判定':' 最高')+'。本土影响 '+fmt(f.local)+'，国际影响 '+fmt(f.world)+(f.world===f.local?'，同分取本土':'')+'。');
    }
    return {target,niche:a.niche,detail:count+parts.join('')};
  }
  function directionHtml13(s,a){
    if(!a)return '';
    const line=a.socioReview?.direction13||(s.ended&&s.term===a.term?direction13(s,a):null);
    if(!line?.target||!line?.niche||!line?.detail)return '';
    return '<section class="direction13"><div><span>评估时的方向<b>'+escape(line.target)+'</b></span><span>同行眼中的学系<b>'+escape(line.niche)+'</b></span></div><p>'+escape(line.detail)+'</p></section>';
  }
  function result(s,rec={}){
    const f=facts(s,rec),list=paths(f), earned=list.filter(x=>x.ok);
    const term=+rec.term||s.term||1,prev=(s.assessments||[]).filter(x=>x.term<term).at(-1);
    const titles=earned.map(x=>({title:x.title,reason:x.line}));
    const use=f.use.indexOf(Math.max(...f.use));
    const focus=['定量研究','田野与访谈','社会理论','混合研究'][use];
    const span=Math.max(...f.tr)-Math.min(...f.tr);
    let lead='';
    if(s.ending==='财务解聘'||(s.ended&&!s.won&&s.cash<0))lead='财务处催交钥匙的信，比评议组的意见先到了。';
    else if(rec.cutoff&&f.rank>rec.cutoff)lead='本轮第 '+f.rank+' 名，没能续任。评议组把交接意见写在了排名表的背面。';
    else if(prev?.rank&&f.rank&&Math.abs(prev.rank-f.rank)>=3)lead='东岭从第 '+prev.rank+' 名'+(prev.rank>f.rank?'升':'退')+'到第 '+f.rank+' 名。';
    else if(f.worldRank&&f.localRank&&Math.abs(f.worldRank-f.localRank)>=4)
      lead='本土同行把东岭排在第 '+f.localRank+'，国际同行排在第 '+f.worldRank+'。两份名单都没抄错。';
    else if(f.use[use]&&use<3&&f.dominant!==use&&span>=12)
      lead='任内侧重'+focus+'的学期最多，系里最深的底子仍在'+f.peak+'。';
    else if(span>=22)lead='外校学生冲着东岭的'+f.peak+'传统来，'+f.low+'课却最难找人接。';
    else if(f.use[use])lead='这些年，东岭最常把有限的资源投给'+focus+'。';
    else lead='同行给东岭写了两份评语，一份交给校长，一份留给下一任。';
    // Give an ambiguous result the last word even when several paths coincide.
    let close=earned.find(x=>x.title==='指标的胜利')||earned.find(x=>x.title==='另一所栖霞大学');
    if(!close)close=earned.find(x=>!prev?.socioReview?.titles?.some(y=>y.title===x.title))||earned[(Math.max(1,rec.cycle||1)-1)%Math.max(1,earned.length)];
    let note=close?.line;
    if(!note){
      if(f.sites<3)note='三处老田野还剩 '+f.sites+' 处。旧档案能补录，熟人的信任得从头攒。';
      else if(f.cohesion<50)note='系里最繁忙的时段是会后。大家在走廊里，重新开了一次会。';
      else if(f.heirs&&f.waves)note='老田野有人接了，追踪调查也做了 '+f.waves+' 轮。下一步，试着让两组人研究同一个问题。';
      else if(f.heirs)note='老田野交给了后来人。有位退休老师问，书稿里能不能留一页给当年的受访者。';
      else if(f.waves)note='调查已跑了 '+f.waves+' 轮。下次追访的钱，最好赶在大家忘了这件事之前留出来。';
      else note='课表上能看出来大家在忙什么。再过五年，哪项工作能让下一代老师接着做？';
    }
    let postscript='';
    if(term===10&&!s.prologue8){
      const count=n(s.soc.international), inherited=s.soc.assets.sites[0].passed;
      postscript='首份五年规划 · 国际期刊 '+count+' / 4 篇。'+(count>=4?
        (inherited?'校长在翻番那一栏打了个勾。许老师的回信里，圈出的是江湾村新负责人的名字。':'校长很满意，问明天能不能再翻一番。'):
        (inherited?'校长让你解释差额。许老师寄来一本新笔记，封面上写着“江湾村，第三十五年”。':'校办请你说明未完成的原因。表格里能填五十个字，标题已占去二十七个。'));
    }
    return {text:lead+note,titles,postscript,direction13:direction13(s,rec)};
  }
  function html(r){
    if(!r?.text)return '';
    const ts=Array.isArray(r.titles)?r.titles:[];
    return '<aside class="soc-peer"><strong>同行评语</strong><p>'+escape(r.text)+'</p>'+
      (r.postscript?'<p>'+escape(r.postscript)+'</p>':'')+(ts.length?'<details><summary>本轮同行印象 · '+escape(ts[0].title)+(ts.length>1?' 等 '+ts.length+' 项':'')+'</summary>'+
      ts.map(x=>'<div><b>'+escape(x.title)+'</b>　'+escape(x.reason)+'</div>').join('')+'</details>':'')+'</aside>';
  }
  function goals(s){
    const last=s.assessments?.at(-1), choices=paths(facts(s,last));
    choices.sort((a,b)=>Number(b.ok)-Number(a.ok)||b.done/b.checks.length-a.done/a.checks.length);
    const seen=new Set((s.assessments||[]).flatMap(r=>(r.socioReview?.titles||[]).map(t=>t.title)));
    return '<section class="soc-directions"><p>每五年留一份同行评语，同行可以同时给出多种评价。排名取最近一轮正式评估，其余数值反映现状。往届已记录 '+seen.size+' 种。</p>'+
      choices.map(x=>'<div><b>'+escape(x.title)+'</b> <small>'+(seen.has(x.title)?'已有记录':x.ok?'当前达标':x.done+' / '+x.checks.length+' 项')+'</small><div>'+
      x.checks.map(y=>'<span'+(y.met?' class="met"':'')+'>'+(y.met?'✓ ':'')+escape(y.text)+'</span>').join('')+'</div></div>').join('')+'</section>';
  }
  root.SocLegacy=Object.freeze({result,html,goals,directionHtml13});
})(typeof globalThis==='undefined'?window:globalThis);

(function(root){
 "use strict";
 const clip=x=>Math.max(0,Math.min(100,x)),rnd=x=>Math.round(x*10)/10,b=x=>rnd(clip(x));
 const fm=['定量','质性','理论','跨方法'],rm=['本土深耕','国际发表','双向对话'];
 const labels=['国际实证','社区田野','社会理论','公共社会学','比较历史','混合研究','本土调查','跨国民族志'];
 const paths=[[0,1],[1,0],[2,1],[1,0],[2,2],[3,2],[0,0],[1,1]];
 function init(s){
  s.game='socio-1';
  const z=s.soc={trad:[42,82,73],local:78,world:36,service:46,cohesion:53,books:0,reports:0,concepts:0,mixed:0,localPubs:0,worldPubs:0,usage:[0,0,0,0],focus:1,reach:0};
  SocAssets.init(s);
  s.rivals.forEach((r,i)=>{
   const u=[6,1,4,0,5,3,6,7,0,1,2,0,4,6,5,7,0,3,0][i], [f,h]=paths[u];
   const a=r.anchor;
   r.soc={u,focus:f,reach:h,local:b(a+[11,-13,3][h]+i%4),world:b(a+[-19,11,4][h]-i%3),service:b(a+(u===3?14:h===0?6:-5)),heritage:b(a+(f===2?8:1))};
  });
  for(const p of s.papers)if(p.stage!=='工作论文')lock(s,p,s.faculty.find(f=>f.id===p.leadId));
  // The outgoing chairs have fixed starting positions. Keep the rest of the field seeded.
  const sorted=[s.rivals.at(-1),...s.rivals.slice(0,-1).sort((a,b)=>rivalTotal(b)-rivalTotal(a))];
  for(let i=sorted.length-2;i>=0;i--){
   const r=sorted[i],margin=i===0?.45:.16;
   const step=Math.max(0,rivalTotal(sorted[i+1])+margin-rivalTotal(r))/.65;
   r.scores=r.scores.map(x=>Math.min(99,x+step));
  }
  const xs=sorted.map(r=>rivalTotal(r)),n=s.v6Scenario==='rebuild'?18:13;
  const goal=(xs[n-2]+xs[n-1])/2, z0=player(s);
  const base=(goal-z0.influence*.15-z0.heritage*.1-z0.service*.1)/.65;
  s.previous=[base+1.5,base-4,base-2.25,base];
  s.inheritedRank=n;
  if(s.inheritedAssessment)s.inheritedAssessment.score=rnd(goal);
 }
 function crowd(s,k){return s.rivals.filter(r=>r.soc?.focus===k).length}
 function premium(s,c){
  if(!s.soc||s.prologue8)return 0;
  const k=SocPeople.main(s,c),n=crowd(s,k);
  return (n>=7?1:n<=3?-.5:0)-(s.soc.trad[k]>=80?.5:0);
 }
 function direction(s,a){
  if(![0,1,2,3].includes(a.focus)||![0,1,2].includes(a.reach))return {ok:false,message:'请选择办系方向。'};
  Object.assign(s.soc,{focus:a.focus,reach:a.reach});
  return {ok:true,message:'本学期起 · '+fm[a.focus]+'研究 · '+rm[a.reach]};
 }
 function player(s){
  if(s.prologue8)return {local:95,world:98,influence:97,heritage:93,service:91,niche:'综合研究'};
  const z=s.soc,a=SocAssets.view(s),t=z.trad,m=t.indexOf(Math.max(...t));
  const depth=Math.max(...t), breadth=t.reduce((x,y)=>x+y,0)/3;
  const heritage=b(depth*.42+breadth*.23+z.cohesion*.2+Math.min(100,a.trust*a.sites/3+10*a.waves+7*a.heirs)*.15);
  const style=z.service>=80&&z.reports>=3&&z.local>=z.world+10?'公共社会学':Math.min(...t)>=65&&z.mixed>=2&&z.usage[3]>=Math.max(...z.usage)/2?'混合研究':[['本土调查','国际实证'],['社区田野','跨国民族志'],['本土理论','比较理论']][m][Number(z.world>z.local)];
  return {local:z.local,world:z.world,influence:influence(z),heritage,service:z.service,niche:style};
 }
 function influence(z){return b(Math.max(z.local,z.world)*.72+Math.min(z.local,z.world)*.28)}
 function total(q,p,t,a){return q*.30+p*.20+t*.15+a.influence*.15+a.heritage*.10+a.service*.10}
 function rivalTotal(r){return total(rnd(r.scores[0]),rnd(r.scores[2]),rnd(r.scores[3]),{...r.soc,influence:influence(r.soc)})}
 function rank(s,rows){
  for(const x of rows){
   const z=x.self?player(s):s.rivals.find(r=>r.id===x.id).soc;
   Object.assign(x,{local:z.local,world:z.world,heritage:z.heritage,influence:x.self?z.influence:influence(z),service:z.service,niche:x.self?z.niche:labels[z.u]});
   x.raw=total(x.quality,x.phd,x.teaching,x);x.score=rnd(x.raw);
  }
  for(const x of rows)for(const k of ['local','world'])x[k+'Rank']=1+rows.filter(y=>y[k]>x[k]).length;
  return rows.sort((a,b)=>b.raw-a.raw||b.floor-a.floor);
 }
 function extra(x){return Object.fromEntries(['local','world','heritage','influence','service','niche','localRank','worldRank'].map(k=>[k,x[k]]))}
 function rivalStep(s,r,plan,funded,before){
  const z=r.soc,u=z.u,a=r.anchor,lag=s.v6Difficulty==='pressure'?1:0;
  const t=(key,n)=>b(z[key]*.87+(n+lag)*.13+((r.scores[1]-a)*.035)+(plan.sprint&&funded?.45:0));
  z.local=t('local',a+[12,-12,4][z.reach]+Number(plan.focus===1)*4);
  z.world=t('world',a+[-18,12,4][z.reach]+Number(plan.focus===0)*3);
  z.service=t('service',a+(u===3?14:z.reach===0?6:-5)+Number(plan.focus===3)*3);
  z.heritage=t('heritage',a+(z.focus===2?8:1)+Number(plan.focus===2)*4);
  r.lastCampaign.delta=rnd(rivalTotal(r)-before);
 }
 function restart(s,r){
  const ns=Array.from({length:4},(_,k)=>crowd(s,k)),k=ns.indexOf(Math.min(...ns)),u=[6,1,2,5][k];
  Object.assign(r.soc,{u,focus:k,reach:paths[u][1]});
 }
 function work(s){
  const a=[0,0,0];
  for(const f of s.faculty){
   const i=SocPeople.main(s,f);
   a[i]+=f.slots.reduce((v,t)=>v+(t==='research'?1:t==='mentor'?.48:t==='teach'?.18:0),0);
  }
  return a;
 }
 function mixed(s){return work(s).filter(x=>x>=1).length>=2&&s.soc.cohesion>=45}
 function track(s,p,f){
  const z=s.soc,locked=p.stage!=='工作论文'&&Number.isInteger(p.socMethod);
  return locked?{m:p.socMethod,h:p.socReach,mix:!!p.socMix}:{m:SocPeople.main(s,f),h:z.reach,mix:z.focus===3&&mixed(s)};
 }
 function lock(s,p,f){const {m,h,mix}=track(s,p,f);Object.assign(p,{socMethod:m,socReach:h,socMix:mix})}
 function factor(s,p,f){
  if(s.prologue8||!f)return 1;
  const z=s.soc,{m,h,mix}=track(s,p,f),a=SocAssets.view(s);
  return (.95+(z.focus===m?.15:0)+(m===0&&a.waves?.08:0)+(m===1&&a.trust>=60&&a.sites>=2?.07:0)+(m===2&&p.target==='book'?.25:0))*(h===2?.87:1)*(mix?.86:1);
 }
 function bonus(s,p,f){
  if(s.prologue8)return 0;
  const z=s.soc,{m,h,mix}=track(s,p,f),n=crowd(s,mix?3:m);
  return (z.trad[m]-60)/10+(mix?2:0)+(h===2?1:0)+(n<=3?1:0)+(p.target==='book'&&m===2?2:0);
 }
 function pub(s,p,f,events){
  if(s.prologue8)return;
  const z=s.soc,{m,h,mix}=track(s,p,f),book=p.target==='book',report=p.target==='report';
  if(book)z.books++;if(report)z.reports++;if(mix)z.mixed++;
  const concept=!report&&z.trad[2]>=68&&((m===2&&p.quality>=(book?82:z.focus===2?80:89))||(mix&&book&&z.trad[2]>=80&&p.quality>=90))&&s.term-(z.conceptTerm||-10)>=(z.focus===2?3:5);
  if(concept)z.conceptTerm=s.term;
  if(concept)z.concepts++;
  if(!book&&!report&&h!==0)z.international=(z.international||0)+1;
  const amt=(p.quality>=85?5:p.quality>=66?3:1)+(book?2:0);
  const bump=(k,k0)=>{z[k]=b(z[k]+k0*(1-z[k]/140))};
  if(h!==1){z.localPubs++;bump('local',amt*(h===0?1:.59))}
  if(h!==0){z.worldPubs++;bump('world',amt*(h===1?1:.59))}
  if(report){bump('service',11);bump('local',2)}
  if(book)bump('service',3);
  if(concept){bump('world',1);events.push('《'+p.title+'》里提出的新概念引发争论。系里把两封批评信都贴在了成果栏。原创概念 +1。')}
 }
 function tick(s,events,prior){
  if(s.prologue8)return;
  const z=s.soc,a=SocAssets.view(s),u=work(s),course=SocPeople.course(s),focus=z.focus,h=z.reach;
  const active=u.filter(v=>v>=1).length;
  const before=prior||[...z.trad,z.local,z.world];
  z.usage[focus]++;
  z.trad=z.trad.map((v,i)=>{
   const extra=(i===0&&(a.survey||a.waves)?7:i===1?a.sites*a.trust/26:i===2&&z.books?7:0);
   const target=12+Math.min(44,10*u[i])+Number(course===i)*9+extra+(focus===i?39:focus===3?15:0);
   return b(v*.9+Math.min(102,target)*.10);
  });
  z.cohesion=b(z.cohesion+(focus===3&&active>=2?2.8:active<2?-2.5:focus!==3&&u[focus]<1?-2:.35)-(Math.max(...z.trad)-Math.min(...z.trad)>55?1.3:0));
  z.local=b(z.local*.965+([2.45,-.45,1.22][h])+a.sites*.16);
  z.world=b(z.world*.965+([-.45,3.1,1.45][h])+(h!==0&&z.trad[2]>=70?.38:0));
  z.service=b(z.service*.955+1.05+a.sites*a.trust/207+(h===0?.65:0)+(a.survey?.58:0));
  const diff=[...z.trad,z.local,z.world].map((n,i)=>rnd(n-before[i]));
  z.note=[...fm.slice(0,3),'本土','国际'].map((l,i)=>l+' '+(diff[i]>0?'+':'')+diff[i]).join('　');
  if(focus===3&&!mixed(s))events.push('跨方法合作还没成形。至少两个方向各需要 1 格有效投入，凝聚力需达到 45。');
 }
 root.Soc={init,direction,rank,player,extra,rivalStep,rivalTotal,restart,tick,track,factor,bonus,pub,lock,premium,crowd,work,mixed,fm,rm};
})(globalThis);

/* Deterministic, serializable department simulation. All changes enter through act(). */
(function (root) {
  "use strict";
  const fields = ["社会分层与流动","人口与家庭社会学","组织社会学","经济社会学","城市社会学","乡村社会学","社会理论","历史社会学","政治社会学","文化社会学","计算社会科学","健康与生命历程"];
  const schoolNames = ["海川大学","明远大学","西桥大学","北辰大学","鹭洲大学","澄江大学","云麓大学","江城大学","启文大学","平湖大学","松岚大学","南浦大学","嘉禾大学","怀川大学","青岑大学","临原大学","光华经贸大学","钟山财经大学","栖霞大学"];
  const family = "沈陆顾程唐叶梁林罗苏江赵夏周陶许金温徐孙伍柳贺胡翁郑姜范何谭";
  const given = ["思宁","明舒","宇澄","知衡","秋扬","远航","南星","嘉意","以川","梓君","千寻","海晴","承熙","之淳","清和","宜真","嘉禾","静宜","景行","清言","昕然","澄心","思齐"];
  const fieldTopics={"社会分层与流动":["家庭出身与升学选择","名校文凭的边界","职业声望如何代际传递","学区房与教育机会"],"人口与家庭社会学":["晚婚与代际协商","独居青年的支持网络","父亲如何参与育儿","手足之间的照护分工"],"组织社会学":["会议如何制造共识","组织中的非正式权威","跨部门协作的边界","基层组织的报表劳动"],"经济社会学":["平台劳动中的信任","家族企业的代际交接","二手交易中的信誉","人情往来的礼物定价"],"城市社会学":["城中村的邻里互助","长途通勤与城市归属","流动摊贩的空间秩序","租客如何融入社区"],"乡村社会学":["村庄互助的变迁","空心村的养老安排","跨村婚姻与亲属网络","乡贤如何参与公共事务"],"社会理论":["陌生人之间的信任","日常生活中的道德边界","身份认同与角色冲突","社会加速与时间匮乏"],"历史社会学":["近代同乡会与城市移民","族谱中的身份边界","地方精英与近代慈善","传统会馆的组织变迁"],"政治社会学":["社区参与的阶层差异","基层协商中的沉默者","公共服务与制度信任","志愿组织的动员网络"],"文化社会学":["短视频中的身份表演","阅读趣味与社会区隔","城市记忆如何形成","节庆与地方认同"],"计算社会科学":["平台社区的意见极化","数字足迹与关系强度","线上互助的扩散路径","社交媒体中的情感劳动"],"健康与生命历程":["慢性病与家庭照护","社区支持与心理健康","职业轨迹与健康不平等","照护者的时间困境"]};

  const methodSubtitles=[
    ["一项追踪调查","基于多地调查的分析","一项比较研究"],
    ["田野中的日常实践","从访谈到生活史","一项个案研究"],
    ["一个关系视角","概念辨析与理论重构","两种解释的对话"]
  ];
  function socioPaper(s,lead){
    const topics=fieldTopics[lead.field]||fieldTopics[fields[0]];
    const subtitles=methodSubtitles[root.SocPeople.main(s,lead)];
    const start=Math.floor(rand(s)*topics.length), offset=Math.floor(rand(s)*4);
    const used=new Set(s.papers.map(p=>p.title));
    for(let i=0;i<4*topics.length;i++){
      const sub=(offset+Math.floor(i/topics.length))%4;
      const title=topics[(start+i)%topics.length]+(sub?"："+subtitles[sub-1]:"");
      if(!used.has(title))return title;
    }
    return topics[start]+"：第"+Math.ceil(s.term/2)+"年再访";
  }
  const actions = ["teach","research","mentor"];
  const titles = ["工作论文","在审","返修","录用"];
  const journalNames = {top:"综合顶刊",field:"领域期刊",quick:"快速审理期刊",book:"学术专著",report:"研究报告"};
  const journalRules = {
    book:{review:3,reject:.14,accept:.91,write:8,revise:15,min:82,max:100,base:82},
    report:{review:1,reject:.04,accept:.96,write:33,revise:34,min:52,max:78,base:56},
    top:{review:2, reject:.34, accept:.70, write:17, revise:22, min:85, max:100, base:85},
    field:{review:1, reject:.16, accept:.83, write:22, revise:29, min:68, max:83, base:68},
    quick:{review:1, reject:.07, accept:.92, write:25, revise:29, min:48, max:64, base:54}
  };
  const fieldJournals = {"社会分层与流动":"分层与流动研究","人口与家庭社会学":"人口与家庭评论","组织社会学":"组织与制度研究","经济社会学":"市场与社会","城市社会学":"城市与社区","乡村社会学":"乡土社会研究","社会理论":"社会思想评论","历史社会学":"制度与历史","政治社会学":"国家与社会研究","文化社会学":"文化与日常生活","计算社会科学":"数字社会研究","健康与生命历程":"健康与社会"};
  const careerGoals = ["学术研究","公共政策","业界研究"];
  const bound=(n,min,max)=>Math.max(min,Math.min(max,n));
  const round=n=>Math.round(n*10)/10;
  const deep=o=>JSON.parse(JSON.stringify(o));
  function seedInt(seed) {
    const str=String(seed==null ? Date.now() : seed);
    let h=2166136261;
    for(const c of str) h=Math.imul(h^c.charCodeAt(0),16777619);
    return h>>>0;
  }
  function rand(s){s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0;return s.rng/4294967296;}
  const pick=(s,a)=>a[Math.floor(rand(s)*a.length)];
  const nextId=(s,prefix)=>prefix+(++s.seq);
  function person(s){return pick(s,family)+pick(s,given);}
  function date(term){return "第 "+Math.ceil(term/2)+" 年"+(term%2?"秋":"春")+"季";}
  function cycle(term){return Math.ceil(term/10);}
  function grade(rank){return rank===1?"A+":rank<=3?"A":rank===4?"A−":rank<=6?"B+":rank<=8?"B":rank<=10?"B−":rank<=12?"C+":rank===13?"C":rank<=15?"C−":"D";}
  function stats(){return {n:0,teaching:0,phd:0,works:[],outcomes:[],milestones:0};}
  function teacher(id,name,field,role,slots,salary,retire,skill){
    return {id,name,field,role,slots:slots.slice(),salary,retire,skill,reliefUntil:0,alumId:null,lockedSlots:[],overload:0};
  }
  function newPaper(s,lead,title,stage=0,progress=0){
    return {id:nextId(s,"p"),title:title||socioPaper(s,lead),leadId:lead.id,leadName:lead.name,topicField:lead.field,stage:titles[stage],progress,target:"field",quality:0,deadline:stage===2?s.term+1:0,submitted:0,assisted:0};
  }
  function student(s,name,mentor,progress,goal){
    return {id:nextId(s,"d"),name:name||person(s),mentorId:mentor.id,mentorName:mentor.name,field:mentor.field,progress,goal:goal||pick(s,careerGoals),coached:0,joined:s.term,prep:0,due:s.term+Math.ceil((100-progress)/9),stage:studentStage(progress),stipend:1};
  }
  function studentStage(n){return n<28?"选题":n<65?"工作论文":n<100?"求职":"毕业";}
  function rival(s,name,i){
    const anchor=45+2.18*i+rand(s)*2;
    const style=i%3;
    const scores=[anchor+(style===0?7:-2),anchor+(style===0?4:0),anchor+(style===2?8:-2),anchor+(style===1?8:-2)].map(n=>bound(n,22,99));
    return {name,id:"r"+i,self:false,chair:person(s),generation:1,style,anchor,scores,cash:12+i,staff:6+i%4,hirings:[],assessments:[]};
  }
  const chairPapers=["第一代大学生的职业起点","跨城家庭的隔代照料","指标考核下的基层变通","熟人网络与小店赊账","老旧小区的公共空间协商","返乡青年的村庄关系","日常互动中的承认与尊严","近代商会的地方动员","居民议事与社区代表性","音乐品味中的代际界线","推荐算法与兴趣社群分化","退休转折与晚年孤独"];
  function normalizeChair(p) {
    p=p||{};
    const raw=typeof p.name==="string" ? p.name : "";
    const name=Array.from(raw.normalize("NFC")
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>&"`]/g,"")
      .replace(/\s+/g," ").trim()).slice(0,12).join("").trim();
    return {
      name:name||"林书衡",gender:p.gender==="女"?"女":"男",
      avatar:bound(Math.trunc(Number(p.avatar)||0),0,11),
      field:fields.includes(p.field)?p.field:fields[3],method:[0,1,2].includes(+p.method)?+p.method:0
    };
  }
  root.Profile8=Object.freeze({
    fields:Object.freeze(fields.slice()),normalize:normalizeChair,
    title:p=>chairPapers[fields.indexOf(normalizeChair(p).field)],
    avatar(p,age=40) {
      const f=normalizeChair(p);
      return root.FaceCard.portrait8({portraitSeed:f.avatar,age,gender:f.gender});
    }
  });
  function create(seed,mode="balanced",options={}){
    const s={version:8,v6Scenario:options.scenario==="rebuild"?"rebuild":"standard",v6Difficulty:options.difficulty==="pressure"?"pressure":"standard",jointTraining:options.jointTraining!==false,seed:seed==null?Date.now():seed,rng:0,seq:0,term:1,mode,cash:9,reputation:44,undergradCohorts:[75,70,68,67],faculty:[],students:[],papers:[],alumni:[],promises:[],applicants:[],candidates:[],pendingHires:[],rivals:[],history:[],reports:[],assessments:[],actionsLog:[],ledger:stats(),previous:[65,56,61,64],grant:0,grantUntil:0,interventions:2,lecturer:false,discount:false,assistSpent:0,frozenSince:0,reserved:0,ended:false,ending:"",won:false,baseline:null};
    s.rng=seedInt(s.seed);
    const F=teacher;
    const me=s.chair8=normalizeChair(options.profile);
    s.faculty=[
      F("f1","陈知远",fields[0],"教授",["teach","research","mentor"],4,33,[86,92,83]),
      F("f2",me.name,me.field,"系主任",["admin","research","teach"],4,50,[80,84,86]),
      F("f3","沈清禾",fields[1],"副教授",["mentor","research","teach"],3,49,[88,79,94]),
      F("f4","顾言秋",fields[4],"副教授",["research","teach","research"],3,43,[76,91,80]),
      F("f5","罗明舒",fields[7],"讲师",["teach","teach","mentor"],2,54,[96,66,81]),
      F("f6","周亦安",fields[2],"助理教授",["teach","mentor","teach"],2,58,[91,76,87]),
      F("f7","韩若水",fields[6],"教授",["research","mentor","mentor"],3,22,[71,91,92]),
      F("f8","许承平",fields[5],"教授",["teach","research","teach"],3,2,[90,80,77])
    ];
    const ns=["叶静宜","温时予","夏明朗","谭雨辰","陆昕然","姜云帆","胡清和","陶知微","柳嘉宁","梁松"];
    const progs=[84,77,65,57,49,42,33,25,16,7];
    ns.forEach((name,i)=>s.students.push(student(s,name,s.faculty[[0,2,6,3,4,5,6,0,2,1][i]],progs[i],careerGoals[i%3])));
    s.papers=[
      newPaper(s,s.faculty[0],"教育扩招与代际收入流动",2,72),
      newPaper(s,s.faculty[3],"拆迁之后的邻里网络",1,56),
      newPaper(s,s.faculty[6],"绩效社会中的自我规训",0,40),
      newPaper(s,s.faculty[1],root.Profile8.title(me),0,28)
    ];
    s.papers[0].deadline=1;
    s.rivals=schoolNames.map((name,i)=>rival(s,name,i));
    s.rivals.find(r=>r.id==="r18").chair="章明远";
    if(mode==="teaching"){s.cash+=4;s.faculty[4].skill[0]=99;}
    if(mode==="research"){s.papers[2].progress+=25;s.faculty[3].skill[1]=99;}
    if(mode==="doctoral"||mode==="mentoring"){s.students[2].prep+=20;s.students[3].progress+=8;s.faculty[2].skill[2]=99;}
    if(s.v6Scenario==="rebuild"){
      const inherited=[...s.rivals].sort((a,b)=>total(b.scores)-total(a.scores));
      const score=(total(inherited[16].scores)+total(inherited[17].scores))/2;
      s.inheritedRank=18;s.previous=[score,score,score,score];s.cash=Math.max(5,s.cash-3);s.reputation-=8;
      s.inheritedAssessment={rank:18,score:round(score),schools:20};
    }
    root.People.ensure(s);Soc.init(s);market(s);remember(s);root.Scholars.ensure(s);root.Honors?.ensure(s,true);return s;
  }
  function remember(s){
    s.baseline={slots:s.faculty.map(f=>[f.id,[...f.slots]]),targets:s.papers.map(p=>[p.id,p.target])};
  }
  function availableRival(s){return s.rivals.filter(r=>r.staff<12&&r.cash>=6);}
  function market(s){
    s.candidates=[];
    const available=availableRival(s);
    const opponent=available.length?pick(s,available):null;
    const salary=2+(rand(s)>.7?1:0);
    s.candidates.push({id:nextId(s,"c"),name:person(s),field:pick(s,fields),role:"讲师",salary,preference:"薪资待遇",hint:"",attempts:0,status:"open",alumId:null,competitor:opponent?.name||"",opponentId:opponent?.id||null,threshold:salary*1.7+1.7+rand(s)*2.3,offer:null,counter:"",interviewed:false});
    s.applicants=Array.from({length:3},()=>({id:nextId(s,"a"),name:person(s),field:pick(s,fields),goal:pick(s,careerGoals),status:"open"}));
    for(const p of s.applicants) root.People.profile(s,p,"applicant");
    for(const c of s.candidates) root.People.profile(s,c,"candidate");
    root.ChairOffice.freezePool(s);
  }
  function slotSum(s,kind){return s.faculty.reduce((sum,f)=>sum+f.slots.filter(x=>x===kind).length,0);}
  function seats(s){return 24*(slotSum(s,"teach")+(s.lecturer?1:0));}
  function undergrads(s){return s.undergradCohorts.reduce((a,b)=>a+b,0);}
  function wait(s){return Math.max(0,undergrads(s)-seats(s));}
  function lecturerCost(s){return s.lecturer?(s.discount?4:6):0;}
  function freeCash(s){return s.cash-s.reserved-lecturerCost(s);}
  function grantAt(s,t){return t<=s.grantUntil?s.grant:0;}
  function finance(s){
    const subsidy=balance=>round(26-Math.min(21,Math.max(0,balance-35)*.23));
    const n=undergrads(s),base=subsidy(s.cash),tuition=round(n*.082),wages=s.faculty.reduce((v,f)=>v+f.salary,0),stipends=s.students.length,operating=9,grant=grantAt(s,s.term);
    const scholarGrant=root.Scholars.grantAt(s,s.term);
    const net=round(base+tuition+grant+scholarGrant-wages-stipends-operating-lecturerCost(s));
    let balance=s.cash-s.reserved;
    const projected=[];
    for(let i=0;i<10;i++){
      const term=s.term+i;
      const payroll=i===0?s.faculty:[...s.faculty,...s.pendingHires];
      const pay=payroll.reduce((sum,f)=>{
        const retirement=f.retire;
        if(term>Math.min(retirement,f.departAfter??Infinity))return sum;
        return sum+(f.promotionPay && term>=f.promotionPay.from?f.promotionPay.amount:f.salary);
      },0);
      balance+=(i?subsidy(balance):base)+tuition+grantAt(s,term)+root.Scholars.grantAt(s,term)-pay-stipends-operating-(i===0?lecturerCost(s):0);
      if(i%2===1)projected.push(round(balance));
    }
    return {base,tuition,wages,stipends,operating,grant,scholarGrant,lecturer:lecturerCost(s),balance:round(s.cash),net,projected,frozen:!!s.frozenSince,reserved:s.reserved,available:round(freeCash(s)),annualReview:s.frozenSince?date(s.frozenSince):""};
  }
  function scores(s,final=false){
    const l=s.ledger,n=l.n;
    const best=[...l.works].map(x=>x.quality).sort((a,b)=>b-a).slice(0,3);
    const q=best.reduce((a,b)=>a+b,0)/3;
    const qty=Math.min(100,100*(1-Math.exp(-l.works.length/4)));
    const observed=[q,qty,n?l.phd/n:0,n?l.teaching/n:0];
    if(final||n===10)return observed;
    // During a window forecasts combine known results with the last closed window.
    const w=n/10;
    return observed.map((v,i)=>{
      if(!n)return s.previous[i];
      if(i===0)return Math.max(v,s.previous[0]*(1-w)+v*w);
      if(i===1)return Math.max(v,s.previous[1]*(1-w)+v*w);
      return v*(.45+.55*w)+s.previous[i]*(.55-.55*w);
    });
  }
  const total=v=>v[0]*.3+v[1]*.1+v[2]*.3+v[3]*.3;
  function ranks(s,final=false){
    const player={name:"东岭大学",id:"player",self:true,chair:s.chair8?.name||"你",scores:scores(s,final)};
    const xs=[player,...s.rivals].map(r=>({...(r.self?{}:intelligence(s,r)),id:r.id,name:r.name,chair:r.chair,self:r.self,quality:round(r.scores[0]),quantity:round(r.scores[1]),phd:round(r.scores[2]),teaching:round(r.scores[3]),score:round(total(r.scores)),raw:total(r.scores),floor:Math.min(r.scores[2],r.scores[3]),generation:r.generation||1,style:r.self?"综合发展":["研究见长","教学见长","培养见长"][r.style]}));
    Soc.rank(s,xs);
    xs.forEach((r,i)=>{r.rank=i&&r.raw===xs[i-1].raw&&r.floor===xs[i-1].floor?xs[i-1].rank:i+1;r.grade=grade(r.rank);});
    return xs;
  }
  function cutoff(s,term=s.term){return s.v6Difficulty==="pressure"?[15,15,14,14,13][cycle(term)-1]:15;}
  function facultyView(s,f){return {...f,slots:[...f.slots],lockedSlots:f.slots.map((k,i)=>k==="admin"||(i===1&&s.term<=f.reliefUntil)||root.ChairOffice.dutyLocked(f,s.term,i)?i:-1).filter(i=>i>=0)};}
  function view(s){
    if((s.version||0)<6){
      s.version=6;s.v6Scenario="standard";s.v6Difficulty="standard";s.jointTraining=true;
    }
    if(s.version===6||s.version===7)s.version=8;
    root.Scholars.ensure(s);root.People.ensure(s);
    if(!s.ended)for(const d of s.students)root.Careers.prepare(s,d);
    const table=ranks(s,!!s.ended&&s.ledger.n===10);
    const self=table.find(r=>r.self);
    const ct=(s.term-1)%10+1;
    const spread=Math.max(1,Math.ceil((11-ct)/3));
    return {honors:root.Honors?.view(s),cutoff:cutoff(s),jointPairs:jointPairs(s),cohortForecast:cohortForecast(s,academicTeaching(s)),teachingScore:round(academicTeaching(s)),scholars:root.Scholars.view(s),mobility:root.AcademicMarket.view(s),office:root.ChairOffice.view(s),careers:root.Careers.view(s),promotions:root.FacultyPromotion.view(s),term:s.term,year:Math.ceil(s.term/2),season:s.term%2?"秋季":"春季",cycle:cycle(s.term),cycleTerm:ct,boardName:"东岭大学",cash:round(freeCash(s)),waitlist:wait(s),rank:self.rank,grade:self.grade,score:self.score,quality:self.quality,quantity:self.quantity,...Soc.extra(self),phd:self.phd,teaching:self.teaching,interventions:s.interventions,faculty:s.faculty.map(f=>facultyView(s,f)),rankings:table,papers:s.papers.map(p=>paperView(s,p)),students:s.students.map(d=>({...d})),candidates:s.candidates.map(c=>({...c,dossier:root.Talent.dossier(s,c,"faculty")})),applicants:s.applicants.map(a=>({...a,dossier:root.Talent.dossier(s,a,"student")})),admissionSeats:root.Talent.admissionSeats(s),alumni:s.alumni,promises:s.promises,reports:s.reports,assessments:s.assessments,history:s.history,finance:finance(s),lecturer:s.lecturer,discount:s.discount,ended:s.ended,won:s.won,ending:s.ending,reputation:Math.round(s.reputation),admissionOpen:s.term%2===1,marketOpen:true,forecast:s.ended?[self.rank,self.rank]:[Math.max(1,self.rank-spread),Math.min(20,self.rank+spread)],undergrads:undergrads(s),requiredSeats:undergrads(s),capacity:seats(s),teachingSlots:slotSum(s,"teach"),researchSlots:slotSum(s,"research"),mentorSlots:slotSum(s,"mentor"),pendingHires:s.pendingHires,termLabel:date(s.term)};
  }
  const result=(ok,message)=>({ok,message});
  function noted(s,text){s.actionsLog.push(text);return result(true,text);}
  function intervene(s){if(s.interventions<=0)return false;s.interventions--;return true;}
  function act(s,type,a={}){
    if(s && root.Honors && (type==="honorCover" || type==="honorPin"))return root.Honors.act(s,type,a.id);
    if(!s||s.ended)return result(false,"这段主任任期已经结束。");
    root.Honors?.ensure(s);
    root.Scholars.ensure(s);root.People.ensure(s);
    if(type==="direction")return Soc.direction(s,a);
    if(type==="asset")return SocAssets.act(s,a.id);
    if(type==="advance")return advance(s);
    if(type==="challenge7")return invite(s,a.id,true);
    if(type==="marketScout"||type==="marketOffer"||type==="marketNominate"||type==="marketRetention")return root.AcademicMarket.act(s,type,a);
    if(type==="officeChoice")return root.ChairOffice.choose(s,a.id,a.choice);
    if(type==="course")return root.Careers.setCourse(s,a.track);
    if(type==="nominate"){
      const promotion=root.FacultyPromotion.nominate(s,a.id,a.route);
      if(promotion.ok)root.Honors?.evaluate(s,s.term);
      return promotion;
    }
    if(type==="successor"){
      const paper=s.papers.find(p=>p.id===a.id&&p.stage!=="录用");
      const lead=paper&&s.faculty.find(f=>f.id===paper.leadId);
      const departure=lead?Math.min(lead.retire,lead.departAfter??Infinity):Infinity;
      if(!lead||departure>s.term+3)return result(false,"只有已临近退休或确认离任的主笔可以预排交接。");
      if(a.successorId===""){delete paper.successorId;return result(true,"已恢复自动交接。");}
      const successor=s.faculty.find(f=>f.id===a.successorId);
      if(!successor||successor===lead||Math.min(successor.retire,successor.departAfter??Infinity)<=departure)return result(false,"接手人须在交接后仍在本系任职。");
      paper.successorId=successor.id;
      return result(true,"已安排"+lead.name+"离任时由"+successor.name+"接手《"+paper.title+"》。");
    }
    if(type==="slot"){
      const f=s.faculty.find(f=>f.id===a.id);
      if(!f||!Number.isInteger(a.index)||a.index<0||a.index>2||!actions.includes(a.kind))return result(false,"这项安排无效。");
      if(facultyView(s,f).lockedSlots.includes(a.index))return result(false,"这格时间已有不可变更的约定。");
      f.slots[a.index]=a.kind;return result(true,"已更新排布草稿。");
    }
    if(type==="resetPlan"){
      s.baseline.slots.forEach(([id,slots])=>{const f=s.faculty.find(f=>f.id===id);if(f)f.slots=[...slots];});
      s.baseline.targets.forEach(([id,target])=>{const p=s.papers.find(p=>p.id===id);if(p)p.target=target;});
      s.lecturer=false;return result(true,"本学期排布已还原。");
    }
    if(type==="lecturer"){
      const cost=s.discount?4:6;if(!s.lecturer&&freeCash(s)<cost)return result(false,"机动经费不足以聘请代课讲师。");
      s.lecturer=!s.lecturer;return result(true,s.lecturer?"已预约讲师，本学期增加 24 个课程席位。":"已撤回讲师预约。");
    }
    if(type==="coordinate"){
      if(s.discount)return result(false,"本学期已协调过教务处。");
      if(!intervene(s))return result(false,"本学期的介入机会已用完。");
      s.discount=true;return noted(s,"主任协调成功，本学期代课费用由 6 降为 4。");
    }
    if(type==="reassign"){
      const d=s.students.find(d=>d.id===a.id),f=s.faculty.find(f=>f.id===a.mentorId);
      if(!d||!f||d.mentorId===f.id)return result(false,"请指定另一位在系教师。");
      root.Honors?.reassign(s,d,f);
      d.mentorId=f.id;d.mentorName=f.name;
      return noted(s,d.name+"改由"+f.name+"指导，剩余研究进度继续保留。");
    }
    if(type==="coach"){
      const d=s.students.find(d=>d.id===a.id)||root.Careers.pending(s,a.id);
      if(!d||d.coached===s.term)return result(false,"这位学生本学期无法重复辅导。");
      if(!intervene(s))return result(false,"本学期的介入机会已用完。");
      const change=root.Careers.practice(s,d);
      const promised=s.promises.find(p=>p.kind==="meeting"&&p.person===d.id&&p.due===s.term&&p.status==="待兑现");
      if(promised){
        promised.status="已兑现";d.trust=(d.trust||0)+1;
        root.ChairOffice.adjustReputation(s,.3,"兑现对"+d.name+"的个人辅导约定");
      }
      return noted(s,d.name+"完成"+change);
    }
    if(type==="cancelAssist"){
      const p=s.papers.find(p=>p.id===a.id);
      if(!p||p.assisted!==s.term)return result(false,"本学期没有可以撤回的助理经费。");
      p.assisted=0;s.cash+=2;
      return noted(s,"撤回《"+p.title+"》的本期助理安排，退回 2 单位经费。");
    }
    if(type==="skipAdvice12"||type==="muteAdvice13"){
      const p=s.papers.find(x=>x.id===a.id);
      const rec=suggestion12(s);
      if(!p||rec?.id!==p.id||a.target&&a.target!==rec.target)return result(false,"本期建议已更新。");
      if(type==="muteAdvice13"&&rec.retry13)return result(false,"返修提示可单次略过。");
      const memo={...s.advice13,term:s.term};
      if(type==="muteAdvice13"){
        memo.muted={...memo.muted,[rec.target]:s.term+2};
      }
      s.advice13=memo;
      if(p.newDraft12===s.term)p.considered12=true;
      return result(true,type==="muteAdvice13"?"接下来两学期暂停"+journalNames[rec.target]+"建议。到期风险和新目标仍会提示。":"已略过本期建议，投稿目标保持不变。");
    }
    if(type==="journal"||type==="assist"){
      const p=s.papers.find(p=>p.id===a.id);
      if(!p||p.stage==="录用")return result(false,"已录用的研究无法更改。");
      if(type==="journal"){
        if(p.stage==="在审"||p.stage==="返修")return result(false,"本轮投稿已经锁定，退稿后可改投。");
        if(!Object.hasOwn(journalNames,a.target))return result(false,"投稿方向无效。");
        const advised13=suggestion12(s)?.id===p.id;
        if(advised13)s.advice13={...s.advice13,term:s.term};
        if(p.newDraft12===s.term){
          if(advised13)p.considered12=true;
          p.chosen12=true;
        }
        p.target=a.target;return result(true,"投稿目标已设为"+journalNames[p.target]+"。");
      }
      if(p.stage==="在审")return result(false,"外审时间由编辑部决定，收到返修邀请后可以配备助理。");
      if(authorTime(s,p)<=0)return result(false,"请先为主笔安排研究时间，再给项目配备助理。");
      if(p.assisted===s.term||freeCash(s)<2)return result(false,"本期已配备助理或经费不足 2 单位。");
      p.assisted=s.term;s.cash-=2;return noted(s,"为《"+p.title+"》拨出 2 单位研究助理经费。");
    }
    if(type==="interview"||type==="offer"||type==="withdraw"){
      const c=s.candidates.find(c=>c.id===a.id);
      if(!c||!["open","counter"].includes(c.status))return result(false,"该候选人已结束本期求职。");
      if(type==="withdraw"){
        if(c.status!=="counter")return result(false,"目前没有需要撤回的报价。");
        s.reserved=Math.max(0,s.reserved-c.offer.startup);c.status="lost";rivalHire(s,c);
        return noted(s,"已退出对"+c.name+"的竞聘，预留启动经费已释放。");
      }
      if(type==="interview"){
        if(c.interviewed||!intervene(s))return result(false,"本期没有可用的访谈机会。");
        c.interviewed=true;
        c.hint=c.preference==="研究时间"?"愿意用两学期减课换取较低的薪酬。":c.preference==="薪资待遇"?"特别看重经常性薪资，参考期薪 "+c.salary+" 单位。":"看重同方向的合作者及研究启动经费。";
        return noted(s,c.name+"的试讲与学术访谈已归档。推荐人补充："+c.hint);
      }
      return offer(s,c,a);
    }
    if(type==="assessApplicant"||type==="admit"){
      if(s.term%2===0)return result(false,"博士招生窗口在每年秋季开放。");
      if(s.frozenSince)return result(false,"整改期间暂停新增长期资助承诺。");
      const p=s.applicants.find(p=>p.id===a.id);
      if(!p||p.status!=="open")return result(false,"这位申请人已完成录取。");
      if(!root.Talent.admissionSeats(s).remaining)return result(false,"本届两个博士资助名额已用完。");
      if(type==="assessApplicant"){
        if(p.assessed)return result(false,"这位申请人的研究面谈已归档。");
        if(!intervene(s))return result(false,"本学期的介入机会已用完。");
        p.assessed=true;
        return noted(s,"已完成"+p.name+"的研究面谈，三项材料已更新。");
      }
      if(s.students.length>=22||freeCash(s)<1)return result(false,"本期资助余量或培养容量不足。");
      const mentor=s.faculty.find(f=>f.id===a.mentorId)||root.SocPeople.advisor(s,s.faculty,p);
      const intake=root.Talent.studentTraits(s.seed,p.id,p.poolBonus||0);
      const methods=intake.methods;
      const d=student(s,p.name,mentor,Math.round(3+(methods-48)*.21),p.goal);
      d.intakeGoal=p.goal;d.intakeTerm=s.term;d.intakeSeen=!!p.assessed;
      d.field=p.field;d.applicationId=p.id;d.dossier=root.Talent.dossier(s,p,"student");
      root.People.link(s,p,d);
      root.Careers.prepare(s,d,intake);
      s.students.push(d);p.status="admitted";p.studentId=d.id;p.mentorId=mentor.id;
      s.promises.push({id:nextId(s,"m"),name:d.name,text:"按学期提供 1 单位博士资助",due:d.due,status:"履行中",kind:"fund",person:d.id});
      return noted(s,p.name+"接受资助，由"+mentor.name+"担任导师。");
    }
    return result(false,"未识别的操作。");
  }
  function offerAppeal(s,c,o){
    const rival=s.rivals.find(r=>r.id===c.opponentId&&r.cash>=6&&r.staff<12);
    const alumnus=c.alumId && s.alumni.find(a=>a.id===c.alumId);
    const aligned=s.faculty.some(f=>f.field===c.field);
    return o.salary*(c.preference==="薪资待遇"?2.35:1.7)+o.startup*.64+
      o.relief*(c.preference==="研究时间"?1.1:.65)+(s.reputation-45)*.033+
      (alumnus?1.2+bound((alumnus.trust||0)*.35,-1.5,1.5):0)+(aligned?.6:0)-(rival?.45:0);
  }
  function offerOutlook(s,c,o){
    const appeal=offerAppeal(s,c,o);
    let low=c.salary*1.7+1.7,high=low+2.3;
    if(c.interviewed){
      const midpoint=(low+high)/2;
      if(c.threshold<midpoint)high=midpoint;
      else low=midpoint;
    }
    const label=appeal>=high?"把握较高":appeal<low?"把握较低":"条件接近，仍有变数";
    return {label,appeal:round(appeal),low:Math.floor(low*10)/10,high:Math.ceil(high*10)/10};
  }
  function offer(s,c,a){
    if(s.frozenSince)return result(false,"财务整改中，长期岗位已冻结。");
    if(s.faculty.length+s.pendingHires.length>=12)return result(false,"目前 12 个教职岗位已满。");
    const retirement=root.People.profile(s,c,"candidate").retireTerm;
    if(retirement<=s.term)return result(false,"到岗前已达本职级退休年龄。");
    const sal=Number(a.salary),startup=Number(a.startup),relief=Number(a.relief);
    if(![sal,startup,relief].every(Number.isInteger)||sal<1||sal>6||startup<0||startup>8||relief<0||relief>4)return result(false,"请检查报价范围。");
    if(relief>retirement-s.term)return result(false,"减课承诺超出了预计在岗期限。");
    const old=c.status==="counter"?c.offer.startup:0;
    if(freeCash(s)+old<startup)return result(false,"可用经费不足以预留启动经费。");
    s.reserved-=old;c.offer={salary:sal,startup,relief};c.attempts++;
    if(offerAppeal(s,c,c.offer)>=c.threshold){
      c.status="hired";s.cash-=startup;
      const f=teacher(nextId(s,"f"),c.name,c.field,c.role,c.role==="讲师"?["teach","research","teach"]:["teach","research","mentor"],sal,s.term+27+Math.floor(rand(s)*26),root.Talent.facultySkills(s,c));
      c.hireId=f.id;f.dossier=root.Talent.dossier(s,c,"faculty");
      f.reliefUntil=s.term+relief;f.alumId=c.alumId;s.pendingHires.push(f);
      root.People.link(s,c,f);
      if(c.alumId)root.Scholars.alumniReturn(s,c,f);
      if(c.alumId){const z=s.alumni.find(d=>d.id===c.alumId);if(z){z.hired=true;z.destination="东岭大学";}}
      if(relief)s.promises.push({id:nextId(s,"m"),name:c.name,text:"每学期保留一格研究时间",due:f.reliefUntil,status:"履行中",kind:"relief",person:f.id});
      return noted(s,c.name+"签约，下学期到岗，期薪 "+sal+"，启动经费 "+startup+"。");
    }
    if(c.attempts===1){c.status="counter";s.reserved+=startup;c.counter=c.preference==="薪资待遇"?"希望提高经常性薪资。":c.preference==="研究时间"?"希望有更长的减课承诺。":"希望增加启动经费或薪资。";return noted(s,c.name+"提出还价："+c.counter);}
    c.status="lost";rivalHire(s,c);return noted(s,c.name+"婉拒了最终报价。");
  }
  function rivalHire(s,c){
    const r=s.rivals.find(r=>r.id===c.opponentId&&r.cash>=6&&r.staff<12);
    if(!r)return;
    r.staff++;r.cash-=3;r.hirings.push({name:c.name,field:c.field,salary:c.salary,left:12+Math.floor(rand(s)*12)});r.anchor=Math.min(92,r.anchor+.55);
    root.Scholars.hireAtRival(s,r,c);
    if(c.alumId){const a=s.alumni.find(x=>x.id===c.alumId);if(a)a.destination=r.name;}
  }
  function journalTitle(s,p){
    if(p.stage!=="工作论文" && p.submittedJournal)return p.submittedJournal;
    if(p.target==="book")return "东岭社会学丛书";
    if(p.target==="report")return "社会观察报告";
    if(p.stage==="录用")return journalNames[p.target]||journalNames.field;
    if(p.target==="top")return "社会学论丛";
    if(p.target==="quick")return "社会研究短笺";
    const field=p.topicField||s.faculty.find(f=>f.id===p.leadId)?.field;
    return fieldJournals[field]||"社会专题评论";
  }
  function authorTime(s,p){
    if(p.stage==="在审"||p.stage==="录用")return 0;
    const lead=s.faculty.find(f=>f.id===p.leadId);
    if(!lead)return 0;
    const shares=s.papers.filter(x=>x.leadId===lead.id&&(x.stage==="工作论文"||x.stage==="返修")).length;
    return lead.slots.filter(k=>k==="research").length/Math.max(1,shares);
  }
  function jointPairs(s){
    if(s.jointTraining===false)return [];
    const pairs=[];
    for(const f of s.faculty){
      if(!f.slots.includes("research")||!f.slots.includes("mentor"))continue;
      const drafts=s.papers.filter(p=>p.leadId===f.id&&["返修","工作论文"].includes(p.stage))
        .sort((a,b)=>(a.stage==="返修"?a.deadline:Infinity)-(b.stage==="返修"?b.deadline:Infinity)||a.id.localeCompare(b.id));
      const students=s.students.filter(d=>d.mentorId===f.id&&["工作论文","求职"].includes(d.stage))
        .sort((a,b)=>Number(b.field===f.field)-Number(a.field===f.field)||a.due-b.due||a.id.localeCompare(b.id));
      if(!drafts.length||!students.length)continue;
      const p=drafts[0],d=students[0];
      pairs.push({facultyId:f.id,teacher:f.name,studentId:d.id,student:d.name,paperId:p.id,title:p.title});
    }
    return pairs;
  }
  function paperGains(s,p,slots,pairs=jointPairs(s)){
    const lead=s.faculty.find(f=>f.id===p.leadId), rule=journalRules[p.target]||journalRules.field;
    const base=slots*(.56+(lead?.skill[1]||0)/160)*Soc.factor(s,p,lead);
    const joint=pairs.some(pair=>pair.paperId===p.id)?1.12:1;
    const modifier=(p.assisted===s.term?1.5:1)*joint;
    const track=lead&&!s.prologue8?Soc.track(s,p,lead):null;
    const dual=!!track?.mix&&track.h===2;
    const assisted=p.assisted===s.term;
    const reviseAt=(term,aid=false)=>{
      const effort=dual&&term>=11?base*(.80/(.87*.86)):base;
      return Math.round(effort*rule.revise*((aid?1.5:1)*joint));
    };
    return {dual,reviseAt,write:Math.round(base*rule.write*modifier),nextWrite:Math.round(base*rule.write*joint),
      revise:reviseAt(s.term,assisted),assistedRevise:reviseAt(s.term,true),nextRevise:reviseAt(s.term+1)};
  }
  function paperView(s,p){
    const rule=journalRules[p.target]||journalRules.field;
    const authorSlots=authorTime(s,p);
    const journalInfo={name:journalTitle(s,p), review:rule.review, low:rule.min, high:rule.max};
    const out={...p,authorSlots,journalInfo,plannedGain:0,earliestTerm:null};
    if(p.stage==='录用')return out;
    const f=s.faculty.find(f=>f.id===p.leadId);
    if(!f)return out;
    const writing=p.stage==='工作论文', revising=p.stage==='返修';
    const now=paperGains(s,p,authorSlots);
    out.plannedGain=writing?now.write:revising?now.revise:0;
    const writes=writing?(authorSlots>0&&p.progress+now.write>=48?0:
      now.nextWrite>0?Math.ceil(Math.max(0,48-p.progress-now.write)/now.nextWrite):null):0;
    const reply=revising?s.term-1:writing?(writes==null?null:s.term+writes+rule.review):
      Math.max(s.term,(p.submitted||0)+rule.review);
    const first=reply==null?null:reply+1;
    const deadline=revising?p.deadline:reply==null?null:reply+rule.review;
    const span=revising?Math.max(1,deadline-s.term+1):rule.review;
    const start=revising?p.progress:70;
    let rslots=authorSlots, gains=now;
    if(!revising){
      const q={...p,deadline:deadline??Infinity};
      if(writing)Soc.lock(s,q,f);
      q.stage='返修';
      const sim={...s,papers:s.papers.map(x=>x.id===q.id?q:x)};
      rslots=authorTime(sim,q);
      gains=paperGains(sim,q,rslots);
    }
    const paid=revising&&p.assisted===s.term;
    const departure=Math.min(f.retire??Infinity,f.departAfter??Infinity);
    const limit=Math.min(50,departure);
    const gain=gains.reviseAt(first??s.term,paid);
    function project(aid){
      let end=start,at=null,inTerm=start,coordinated=false;
      for(let i=0;i<Math.min(span,50);i++){
        const t=(first??s.term)+i;
        end=Math.min(100,end+gains.reviseAt(t,i===0&&aid));
        if(first!=null&&t<=limit){
          inTerm=end;
          if(t>=11&&gains.dual&&rslots>0)coordinated=true;
        }
        if(rslots>0&&end>=95){at=first==null?null:t;break}
      }
      return {end,at,inTerm,coordinated};
    }
    const regular=project(paid),help=paid?regular:project(true);
    const handover=departure<50&&Number.isFinite(regular.at??deadline)&&departure<(regular.at??deadline);
    out.earliestTerm=regular.at;
    out.rev13={start,span,first,reply,deadline,slots:rslots,gain,end:regular.end,
      missing:Math.max(0,95-regular.end),helpEnd:help.end,helpAt:help.at,
      paid,handover,departure,late:!rslots||regular.end<95,
      coordinated14:regular.coordinated,limit14:limit,inTerm14:regular.inTerm,helpInTerm14:help.inTerm};
    return out;
  }
  // Only evaluate alternative slots for a visible risk, not for every archived manuscript.
  function extraResearch13(s,id,target){
    const p=s.papers.find(x=>x.id===id);
    const f=p&&s.faculty.find(x=>x.id===p.leadId);
    if(!f||s.ended||p.stage==='录用')return null;
    const locks=facultyView(s,f).lockedSlots;
    for(let i=0;i<f.slots.length;i++){
      if(f.slots[i]==='research'||locks.includes(i))continue;
      const t={...f,slots:f.slots.slice()};t.slots[i]='research';
      const v=paperView({...s,faculty:s.faculty.map(y=>y===f?t:y)},
        p.stage==='工作论文'&&Object.hasOwn(journalRules,target)?{...p,target}:p);
      if(v.rev13&&!v.rev13.late&&!v.rev13.handover&&v.earliestTerm!=null&&v.earliestTerm<=50)
        return {index:i,end:v.rev13.end,from:f.slots[i]};
    }
    return null;
  }
  function research(s,events,pairs){
    // Each active project draws exclusively on its named lead's research time.
    const active=s.papers.filter(p=>p.stage!=="录用");
    // Freeze effort as well as shares. An acceptance earlier in the loop may improve
    // the lead's skill, but cannot retroactively change this term's work on other papers.
    const allocations=new Map(active.map(p=>{
      const slots=authorTime(s,p);
      return [p.id,{slots,gain:paperGains(s,p,slots,pairs)}];
    }));
    for(const p of active){
      const f=s.faculty.find(f=>f.id===p.leadId);
      if(!f)continue;
      p.topicField ||= f.field;
      const rule=journalRules[p.target]||journalRules.field, journal=journalTitle(s,p);
      const {slots,gain}=allocations.get(p.id);
      if(p.stage!=="工作论文")p.submittedJournal ||= journal;
      if(p.stage==="工作论文"){
        p.progress=bound(p.progress+gain.write,0,100);
        if(slots>0 && p.progress>=48){
          Soc.lock(s,p,f);p.stage="在审";p.submitted=s.term;p.progress=55;p.submittedJournal=journal;
          events.push("《"+p.title+"》完成投稿，进入《"+journal+"》外审。");
        }
      }else if(p.stage==="在审"){
        if(s.term-p.submitted<rule.review)continue;
        if(rand(s)<rule.reject){
          p.stage="工作论文";p.progress=30;events.push("《"+p.title+"》收到《"+journal+"》退稿，团队可选择新的投稿目标。");
        }else{
          p.stage="返修";p.progress=70;p.deadline=s.term+rule.review;
          events.push("《"+p.title+"》收到《"+journal+"》返修邀请，截止于"+date(p.deadline)+"。");
        }
      }else if(p.stage==="返修"){
        p.progress=Math.min(100,p.progress+gain.revise);
        if(slots>0 && p.progress>=95){
          root.Honors?.revised(s,p);
          if(rand(s)<rule.accept){
            p.stage="录用";p.progress=100;p.accepted=s.term;
            p.quality=Math.round(bound(rule.base+(f.skill[1]-70)*.30+rand(s)*9+Soc.bonus(s,p,f),rule.min,rule.max));
            Soc.pub(s,p,f,events);
            s.ledger.works.push({id:p.id,title:p.title,quality:p.quality,journal});
            events.unshift("《"+p.title+"》获《"+journal+"》录用，代表作质量 "+p.quality+"。");
            if(p.target==="top"){
              const prior=f.skill[1];
              f.skill[1]=Math.min(100,prior+2);
              root.ChairOffice.adjustReputation(s,2,"《"+p.title+"》获综合顶刊录用");
              events.push(f.name+"完成综合顶刊发表，科研能力 "+prior+" → "+f.skill[1]+"。");
            }
          }else{
            p.stage="工作论文";p.progress=32;
            events.push("《"+p.title+"》按时交回，《"+journal+"》终审退稿，可改投。");
          }
        }else if(s.term>=p.deadline){
          p.stage="工作论文";p.progress=28;
          events.push("《"+p.title+"》返修逾期，稿件退回工作论文阶段。");
        }
      }
    }
    const candidates=s.faculty.filter(f=>f.slots.includes("research")&&!s.papers.some(p=>p.leadId===f.id&&p.stage!=="录用"));
    // Give new projects to the researchers who have waited longest for a paper.
    const latestProject=new Map();
    for(const [index,paper] of s.papers.entries())latestProject.set(paper.leadId,index);
    candidates.sort((a,b)=>(latestProject.get(a.id)??-1)-(latestProject.get(b.id)??-1));
    for(const f of candidates.slice(0,2)){const p=newPaper(s,f,null,0,7);if(!s.prologue8&&s.term<50)p.newDraft12=s.term+1;s.papers.push(p);}
  }
  function training(s,events,pairs){
    const totals=s.students.length;
    const loads={};
    for(const d of s.students)loads[d.mentorId]=(loads[d.mentorId]||0)+1;
    let progressSum=0;
    for(const d of s.students){
      const f=s.faculty.find(x=>x.id===d.mentorId)||s.faculty[0];
      const attention=Math.min(1.8,f.slots.filter(x=>x==="mentor").length/(loads[f.id]||1));
      const delta=root.Careers.learn(s,d,f,attention);
      if(pairs.some(pair=>pair.studentId===d.id)){
        const before=d.traits.originality;
        d.traits.originality=Math.min(100,round(before+.5));
        d.development.push({term:s.term,text:"导学共研，研究构想 +"+round(d.traits.originality-before)+"。"});
      }
      progressSum+=bound(delta/9,0,1.12);
      const before=d.stage, prior=d.progress;
      d.progress=Math.min(100,round(d.progress+delta));
      d.lastLearning={gain:round(d.progress-prior),attention:round(attention),aligned:f.field===d.field};
      d.stage=studentStage(d.progress);
      if(before!==d.stage){
        s.ledger.milestones++;
        if(d.stage==="求职")events.push(d.name+"进入求职阶段，可安排一对一演练。");
      }
      root.Careers.autumnDraft(s,d,events);
      if(d.progress>=100){
        const graduate=root.Careers.graduate(s,d);
        events.unshift(d.name+"博士毕业，结束在读资助。"+(graduate.awaitingMarket && graduate.goal==="学术研究" && s.term%2 ? "学系将在春季继续支持求职。":""));
        if(d.goal!=="学术研究")root.Careers.professional(s,graduate,rand,events);
      }
    }
    s.students=s.students.filter(d=>d.progress<100);
    root.Careers.springMarket(s,rand,events,ranks(s));
    const coverage=Math.min(1,totals/7);
    const decided=s.ledger.outcomes.filter(a=>typeof a.matched==="boolean");
    const attainment=decided.length?decided.filter(a=>a.matched).length/decided.length:.58;
    return bound((totals?progressSum/totals:0)*62+attainment*23+15*coverage,0,100)*(0.37+.63*coverage);
  }
  function academicTeaching(s){
    const cap=seats(s),pop=undergrads(s),slots=slotSum(s,"teach"),usable=Math.min(1,cap/Math.max(1,pop));
    const skillSum=s.faculty.reduce((sum,f)=>sum+f.slots.filter(k=>k==="teach").length*f.skill[0],0)+(s.lecturer?87:0);
    const quality=skillSum/Math.max(1,slots+Number(s.lecturer));
    return bound(usable*52+(quality/100)*35+Math.min(1,usable*.9)*13,0,100);
  }
  function cohortForecast(s,teaching){
    const prior=s.autumnTeaching?.term===s.term-1?s.autumnTeaching:null;
    const previousQuality=prior?.quality??s.previous[3];
    const annualQuality=(previousQuality+teaching)/2;
    const annualSeats=((prior?.seats??undergrads(s))+seats(s))/2;
    const plan=72+(s.reputation-45)*.16;
    const demand=Math.round(bound(19+s.reputation*.41+annualQuality*.62,22,150));
    const capacity=Math.round(.7*plan+.3*annualSeats/4);
    return {newSize:Math.min(demand,capacity),annualQuality,demand,capacity};
  }
  function nextCohort(s,teaching,events){
    if(s.term%2===1){
      s.autumnTeaching={term:s.term, quality:teaching, seats:seats(s)};
      return;
    }
    const {newSize,annualQuality,demand,capacity}=cohortForecast(s,teaching);
    const old=s.undergradCohorts.pop();
    const retention=annualQuality<55?.92:annualQuality<72?.97:.995;
    s.undergradCohorts=s.undergradCohorts.map(n=>Math.max(1,Math.round(n*retention)));
    s.undergradCohorts.unshift(newSize);
    events.push("全年教学 "+Math.round(annualQuality)+" 分，新一届本科申请意愿 "+demand+" 人，校级计划与全年课位可承载 "+capacity+" 人，录取 "+newSize+" 人。"+old+" 人毕业，下学年按在籍人数结算学费。");
  }
  const departments=["代表作","学术影响","博士培养","本科教学"];
  const strategies=["代表作攻坚","集中投稿","导师组联培","核心课扩容"];
  const projects=["资助返修","增设写作营","资助联合指导","增开小班课"];
  function initiative(s,r){
    const signature=[0,3,2][r.style], target=cutoff(s);
    const score=Soc.rivalTotal(r);
    const pos=1+s.rivals.filter(q=>Soc.rivalTotal(q)>score).length+
      Number((s.history.at(-1)?.score??total(s.previous))>score);
    const priority=Math.abs(pos-target)<=2, late=(s.term-1)%10>=6;
    const weak=r.scores.map((n,i)=>(r.anchor+4-n)*(i===1 ? .42 : 1)+(signature===i?2.5:0));
    const focus=weak.indexOf(Math.max(...weak));
    const axis=[1,1,2,0][focus];
    const sprint=priority&&late;
    const cost=sprint?2.4:1.2;
    const funded=r.cash>=cost+(sprint?3:6);
    return {focus,axis,priority,sprint,cost,funded};
  }
  function intelligence(s,r){
    const plan=initiative(s,r), last=r.lastCampaign;
    return {strategy:strategies[plan.focus],focus:departments[plan.focus],priority:plan.priority,
      move:last?.move||(plan.funded?"拟"+projects[plan.focus]:"预留招聘经费"),delta:last?.delta??null};
  }
  function runRivals(s){
    const plans=s.rivals.map(r=>initiative(s,r));
    let index=0;
    for(const r of s.rivals){
      const plan=plans[index++], before=Soc.rivalTotal(r);
      for(const h of r.hirings)h.left--;
      const departing=r.hirings.filter(h=>h.left===0);
      for(const h of departing)root.Scholars.expireRivalHire(s,h,r);
      r.hirings=r.hirings.filter(h=>h.left>0);r.staff-=departing.length;
      if(r.staff>5&&s.term%6===0&&rand(s)<.44)r.staff--;
      r.cash=bound(r.cash+1.8+(r.style===1?.9:0)-r.hirings.reduce((v,h)=>v+h.salary*.33,0),0,60);
      const team=s.scholarWorld.external.filter(p=>p.schoolId===r.id&&p.retire>s.term);
      const best=Math.max(60,...team.map(p=>p.skill[plan.axis]));
      const funded=plan.funded&&r.cash>=plan.cost;
      if(funded)r.cash=round(r.cash-plan.cost);
      const experience=bound((best-65)/30,0,1);
      const boost=(funded ? .79 : .18)+.25*experience+(funded&&plan.sprint ? .46 : 0)+(s.v6Difficulty==="pressure" ? (funded ? .56 : .21) : 0);
      r.scores=r.scores.map((old,i)=>{
        const strength=(i===0&&r.style===0?6:i===3&&r.style===1?8:i===2&&r.style===2?8:0);
        const growth=Math.min(4,Math.floor((s.term-1)/10));
        const target=bound(r.anchor+strength+Math.min(3,r.hirings.length)+growth*(s.v6Difficulty==='pressure'?1.65:.55),28,98);
        // Projects decay with the usual 0.8 retention; a large faculty does not generate permanent bonuses.
        const gain=plan.focus===i?boost:(i===0&&plan.focus===1 ? .25*boost : 0);
        return bound((old*.80+target*.20)+(rand(s)-.5)*5+gain,20,98);
      });
      const move=funded?((plan.sprint?"冲刺 · ":"")+projects[plan.focus]+" −"+plan.cost):"暂缓投入，留款发薪";
      r.lastCampaign={term:s.term,move};Soc.rivalStep(s,r,plan,funded,before);
    }
  }
  function replaceChair(s,record){
    for(const row of record.table){
      if(row.self)continue;
      const r=s.rivals.find(x=>x.id===row.id);
      r.assessments.push({term:s.term,rank:row.rank,grade:row.grade,chair:r.chair});
      if(row.rank<=record.cutoff){if(row.rank<=10){r.cash+=4;r.anchor+=.3;}continue;}
      r.chair=person(s);r.generation++;r.style=(r.style+1+Math.floor(rand(s)*2))%3;
      // One draw per change of chair. Prior assessments are never recalculated.
      const u12=rand(s),prev12=r.assessments.at(-2);
      const rebuild12=row.rank>=19&&prev12?.rank>=19&&prev12.term===s.term-10;
      r.anchor=bound(s.v6Difficulty==='pressure'?r.anchor+4+u12*6:r.anchor+(rebuild12?6+u12*4:u12*11.5),37,82);r.cash+=4;Soc.restart(s,r);
    }
  }
  function transition(s,events){
    const leaving=s.faculty.filter(f=>f.retire<=s.term||f.departAfter<=s.term);
    const departingIds=new Set(leaving.map(f=>f.id));
    s.faculty=s.faculty.filter(f=>!departingIds.has(f.id));
    for(const f of leaving){
      root.Honors?.retire(s,f);
      const substitute=s.faculty.find(x=>x.field===f.field)||s.faculty.reduce((best,x)=>x.skill[2]>best.skill[2]?x:best,s.faculty[0]);
      const students=s.students.filter(d=>d.mentorId===f.id);
      for(const d of students){d.mentorId=substitute.id;d.mentorName=substitute.name;}
      const assignments=[];
      for(const p of s.papers.filter(p=>p.leadId===f.id&&p.stage!=="录用")){
        const lead=s.faculty.find(x=>x.id===p.successorId)||substitute;
        p.leadId=lead.id;p.leadName=lead.name;delete p.successorId;
        assignments.push("《"+p.title+"》由"+lead.name+"接手");
      }
      const rival=s.rivals.find(r=>r.id===f.departRivalId);
      if(rival){
        if(!f.moveSeatReserved)rival.staff++;
        if(!f.movePaid)rival.cash=Math.max(0,rival.cash-3);
        rival.hirings.push({name:f.name,field:f.field,salary:f.salary+1,left:Math.max(1,f.retire-s.term)});
        rival.anchor=Math.min(92,rival.anchor+.55);
      }
      root.Scholars.depart(s,f,rival);
      const outcome=f.departAfter<=s.term?"转任"+f.departTo:"按期退休";
      if(f.id==="f8" && outcome==="按期退休"){
        const reply=s.office?.history.find(x=>x.code==="xu8");
        const text=reply?.choice==="pick0"?"“刚才你在黑板上写的‘外出人口’，当年记的是‘暂时没回来的人’。你发现了吧，咱们也算。”":
          reply?.choice==="pick1"?"“翻了翻你们重印的讲义。连那页折角也印出来了。旁边写着‘回去再问’，是你当年的字。”":
          "“那天果然有个学生问了第二个问题。我没答上来。下次你在课上替我讲吧。”";
        oldMail8(s,"farewell8","许承平","钥匙还了，粉笔我带走了",text,"许承平教授退休，办公室的门牌换了。",events);
      }
      const handover=students.length?students.length+" 位博士生转由"+substitute.name+"指导。":"";
      events.push(f.name+outcome+(outcome==="按期退休"?"（"+root.People.profile(s,f,"faculty").retireAge+" 岁）":"")+"。"+handover+(assignments.length?assignments.join("，")+"。":""));
    }
    if(s.pendingHires.length){
      for(const f of s.pendingHires)root.Honors?.arrival(s,f,s.term+1);
      events.push(s.pendingHires.map(f=>f.name).join("、")+"将在新学期到岗。");s.faculty.push(...s.pendingHires);s.pendingHires=[];
    }
  }
  function oldMail8(s,code,person,title,body,summary,events){
    if(!s.chair8 || s.prologue8 || !s.office || s.office.history.some(x=>x.code===code))return;
    s.office.history.push({term:s.term,type:"story",story8:true,code,person,title,body,summary});
    events.unshift(person+"来信 · "+title+"　"+body);
  }
  function reviewMail8(s,r,events){
    if(!s.chair8 || s.prologue8)return;
    const other=r.table.find(x=>x.id==="r18");
    if(!other)return;
    const record="第 "+r.cycle+" 轮正式评估，东岭第 "+r.rank+" 名，栖霞第 "+other.rank+" 名。";
    if(r.rank<other.rank){
      oldMail8(s,"won8","章明远","这回得把榜单倒过来看了",
        "“排名看到了。干得不错。对了，听说你们在招一位很好的年轻人，栖霞也有兴趣。这个消息，请不要写在贺信里。”",record,events);
    }else if(!s.ended && (r.cycle===1 || r.challenge?.id==="r18")){
      const advice=[["代表作质量",r.quality,"最好的三项成果，得给人留时间慢慢磨。"],
                    ["学术影响",r.influence,"本地在读什么，外面又在讨论什么？"],["学术传承",r.heritage,"有人做研究，也得有人接着做。"],["社会贡献",r.service,"隔壁街道还等着你们的报告呢。"],
                    ["博士发展",r.phd,"带学生的人，课表上得留出指导时间。"],
                    ["本科教学",r.teaching,"先看看谁的课还排着长队。"]].sort((a,b)=>a[1]-b[1])[0];
      oldMail8(s,"advice8","章明远",r.challenge?.id==="r18"?"挑战书，我还留着":"第一份成绩单",
        "“看了你们的分项，"+advice[0]+"这回吃了亏。"+advice[2]+"至于那份五年规划，别全交给最会写规划的人。”",record,events);
    }else if(s.ended && !s.won){
      oldMail8(s,"leaving8","章明远","下周的午饭",
        "“有空回来一趟吧。老地方，食堂二楼。这回我们只吃饭，不谈排名。”",record,events);
    }
  }
  // One optional public target for each five-year review. No changes to the review weights.
  function invite(s, id, sign=false) {
    const period=cycle(s.term);
    if (s.ended || (s.term-1)%10>=2 || s.challenges?.some(c=>c.cycle===period))
      return result(false,"本轮承诺已封存。下轮前两学期可再报名。");
    const table=ranks(s), opp=table.find(r=>!r.self&&r.id===id), me=table.find(r=>r.self);
    if(!opp || opp.rank>Math.max(3,me.rank-1))return result(false,"请选择排名更靠前的院系，或挑战前三名。");
    const level=opp.rank<=3?3:opp.rank<=8?2:1;
    const plan={id,cycle:period,term:s.term,name:opp.name,start:opp.rank,bonus:2*level+1,prestige:level};
    if(!sign)return plan;
    (s.challenges||=[]).push(plan);
    return noted(s,"本轮立下目标，五年评估时超过"+plan.name+"。");
  }
  function settleChallenge(s,record,events){
    const c=s.challenges?.find(x=>x.cycle===record.cycle&&!x.closed);
    if(!c)return;
    const other=record.table.find(r=>r.id===c.id);
    if(!other)return;
    c.closed=true;c.won=record.rank<other.rank;c.theirs=other.rank;c.ours=record.rank;
    const note=c.won?"目标达成，获经费 +"+c.bonus+"、声望 +"+c.prestige+"。":"未能超越，声望 −1。";
    if(c.won)s.cash=round(s.cash+c.bonus);
    root.ChairOffice.adjustReputation(s,c.won?c.prestige:-1,"校际挑战 · "+c.name);
    c.outcome="校际挑战 · 东岭第 "+c.ours+" 名，"+c.name+"第 "+c.theirs+" 名。"+note;
    record.challenge={...c};events.unshift(c.outcome);
  }
  // A plan is a bookmark in this term of office. Read existing evidence instead of
  // incrementing counters during UI previews, imports, or retries of a settlement.
  const plans12Spec={
    teaching:{title:'最后三次点名',condition:'本届最后 3 学期，核心课每期都没有候补',total:3},
    bookTop:{title:'让一本书进入前三',condition:'本届评估封存时，三席代表作中至少有 1 部本届获录用的专著',total:1},
    report:{title:'把研究带回社区',condition:'本届有 1 项研究报告获采纳',total:1},
    book:{title:'给下一代留一本书',condition:'本届有 1 部学术专著获录用',total:1},
    survey:{title:'留下一套可追踪的数据',condition:'本届交付 2 轮调查数据，基线也计入',total:2},
    career:{title:'让学生走上想去的岗位',condition:'本届有 2 名博士毕业且首份工作符合入学志向',total:2}
  };
  function planEvidence12(s,kind,c=cycle(s.term)){
    const from=10*c-9,to=Math.min(s.term,c*10),items=new Map();
    function note(id,term,text){
      if(!id||!Number.isInteger(term)||term<from||term>to)return;
      if(!items.has(id)||items.get(id).term>term)items.set(id,{id,term,text});
    }
    if(kind==='teaching'){
      for(const r of s.history||[])if(r.term>=10*c-2&&r.waitlist===0)
        note('class-'+r.term,r.term,'核心课零候补');
    }else if(kind==='bookTop'){
      // Only the final three count. During settlement the ledger still belongs to this cycle.
      const best=s.assessments?.find(r=>r.cycle===c)?.bestWorks||
        (s.term===10*c&&s.history.at(-1)?.term===s.term?[...s.ledger.works].sort((a,b)=>b.quality-a.quality).slice(0,3):[]);
      for(const w of best){
        const p=s.papers.find(p=>p.id===w.id&&p.stage==='录用'&&p.target==='book');
        if(p)note(p.id,p.accepted,'《'+p.title+'》入选本届代表作，质量 '+p.quality);
      }
    }else if(kind==='report'||kind==='book'){
      for(const p of s.papers||[])if(p.stage==='录用'&&p.target===kind)
        note(p.id,p.accepted,'《'+p.title+'》'+(kind==='book'?'获录用':'获采纳'));
    }else if(kind==='survey'){
      const a=s.soc?.assets||{};
      for(const w of s.ledger?.works||[]){
        if(w.kind!=='data')continue;
        // v1 / v1.1 recorded the date in semester minutes, not in the ledger.
        const term=w.term??(w.id==='panel-'+a.waves?a.last:null)??
          (s.reports||[]).find(r=>r.term>=from&&r.term<=to&&r.events?.some(t=>typeof t==='string'&&t.includes('《'+w.title+'》已入库')))?.term;
        if(term==null&&w.id&&!items.has(w.id))items.set(w.id,{id:w.id,term:null,text:w.title+'已入库'});
        else note(w.id,term,w.title+'已入库');
      }
    }else if(kind==='career'){
      for(const d of s.alumni||[]){
        const p=d.placement;
        if(!p?.matched||d.goal!==(d.intakeGoal||d.goal)||!d.term||!p.term)continue;
        note(d.id,Math.max(d.term,p.term),d.name+'博士毕业，首份工作在'+p.destination+'，符合'+d.goal+'志向');
      }
    }
    return [...items.values()].sort((a,b)=>(a.term??0)-(b.term??0));
  }
  function readPlan12(s,kind){
    const spec=plans12Spec[kind],evidence=planEvidence12(s,kind);
    return {cycle:cycle(s.term),kind,...spec,progress:Math.min(spec.total,evidence.length),
      done:evidence.length>=spec.total,evidence:evidence.slice(0,spec.total),
      reason:'',targetId:null,chosenAt:null,closedAt:null};
  }
  const goalKind13=k=>k==='bookTop'?'book':k;
  function paperPlan12(s,goal,end,preferred=null){
    const kind=goalKind13(goal.kind);
    if(kind==='report'&&s.soc?.service>=70&&!preferred)return null;
    const list=[];
    for(const p of s.papers){
      if(p.stage!=='工作论文'&&!(p.target===kind&&['在审','返修'].includes(p.stage)))continue;
      const f=s.faculty.find(x=>x.id===p.leadId);
      if(!f||!f.slots.includes('research'))continue;
      if(kind==='book'&&p.target!=='book'&&p.id!==preferred&&root.SocPeople.methods(s,f)[2]<80&&f.skill[1]<84)continue;
      const due=paperView(s,{...p,target:kind}).earliestTerm;
      const leave=Math.min(f.retire??Infinity,f.departAfter??Infinity);
      if(!due||due>end||due>leave)continue;
      list.push({p,f,due,leave,change:p.target!==kind});
    }
    list.sort((a,b)=>Number(b.p.id===preferred)-Number(a.p.id===preferred)||Number(a.change)-Number(b.change)||a.due-b.due);
    if(!list.length)return null;
    const {p,f,due,leave,change}=list[0];
    goal.targetId=p.id;
    goal.starter13=change?'改投':'沿用';
    goal.reason=f.name+'《'+p.title+'》'+(change?'需改投'+journalNames[kind]:'已按此方向推进')+
      '。审稿顺利时最快第 '+due+' 学期，'+(due===end?'恰逢届末':'距届末 '+(end-due)+' 学期')+
      (due===50?'。若延期将超出任期。':leave<50&&leave<=end?'。主笔第 '+leave+' 学期末离任，若延期需交接。':'。');
    return goal;
  }
  function surveyPlan12(s,goal,end){
    const a=s.soc?.assets;
    if(!a)return null;
    const need=goal.total-goal.progress,launches=need-Number(a.left>0);
    const waitForAction=!a.left&&s.interventions<1?1:0;
    const time=(a.left||0)+4*launches+waitForAction;
    const firstFee=a.left||(a.waves&&s.term+waitForAction-a.last<=2)?4:6;
    const cost=launches?firstFee+4*(launches-1):0;
    if(s.term+time-1>end||(cost&&(s.frozenSince||round(freeCash(s))<cost)))return null;
    goal.starter13=a.left?'沿用':'启动';
    const latest=end-4*launches+1;
    const expires=a.left?s.term+a.left+1:a.waves?a.last+2:0;
    goal.reason='本届已入库 '+goal.progress+' 轮。'+(a.left?'第 '+(a.waves+1)+' 轮预计第 '+(s.term+a.left-1)+' 学期入库。':'')+
      (cost?'下一轮最晚第 '+latest+' 学期启动。'+(expires>=s.term&&expires<latest?'保留原样本须在第 '+expires+' 学期或之前续访。':'')+
       '按最早安排还需 '+cost+' 经费、'+launches+' 次介入。':'本轮已付费，无需再启动。');
    return goal;
  }
  function careerPlan12(s,goal,end){
    const ids=new Set(goal.evidence.map(x=>x.id)),available=[];
    function candidate(d){
      if(!d.id||ids.has(d.id)||d.goal!==(d.intakeGoal||d.goal))return;
      ids.add(d.id);available.push(d);
    }
    for(const d of s.alumni)if(d.awaitingMarket&&!d.placement&&d.goal==='学术研究'&&s.term+s.term%2<=end)candidate(d);
    for(const d of s.students){
      if(d.progress<65||d.placement&&!d.placement.matched)continue;
      const f=s.faculty.find(x=>x.id===d.mentorId)||s.faculty[0];
      if(!f)continue;
      const load=s.students.filter(x=>x.mentorId===f.id).length||1;
      const attention=Math.min(1.8,f.slots.filter(k=>k==='mentor').length/load);
      // Project the actual learning curve on a private student copy, never advancing RNG.
      const copy=deep(d),state={...s,cohortCourses:{...s.cohortCourses}};
      for(let t=s.term;t<=end;t++){
        state.term=t;
        copy.progress=round(copy.progress+root.Careers.learn(state,copy,f,attention));
        if(copy.progress>=100){candidate(d);break;}
      }
    }
    if(available.length+goal.progress<goal.total)return null;
    const seeking=new Set(root.Careers.view(s).market.map(d=>d.id));
    available.sort((a,b)=>Number(seeking.has(b.id))-Number(seeking.has(a.id))||(b.progress||0)-(a.progress||0));
    goal.starter13='沿用';
    goal.targetId=available[0].id;
    goal.reason='已对口 '+goal.progress+' 人。'+available.slice(0,2).map(d=>d.name).join('、')+'有望本届完成毕业与求职，按毕业和首份工作中较晚的学期计。';
    return goal;
  }
  function eligiblePlan12(s,kind){
    if(!Object.hasOwn(plans12Spec,kind)||!s||s.ended||s.prologue8||s.term<11||s.term>50)return null;
    const goal=readPlan12(s,kind),end=goal.cycle*10;
    if(goal.done)return null;
    if(kind==='teaching'){
      if(s.term>end-2)return null;
      goal.reason='第 '+(end-2)+'–'+end+' 学期逐期记录。现在有 '+wait(s)+' 人候补，留意这三期的教师离任与课位变化。';
      return goal;
    }
    if(kind==='bookTop'){
      const q=[...s.ledger.works].sort((a,b)=>b.quality-a.quality)[2]?.quality||0;
      if(q>=100||s.papers.some(p=>p.stage==='录用'&&p.accepted>end-10&&p.target==='book'))return null;
    }
    if(kind==='survey')return surveyPlan12(s,goal,end);
    if(kind==='career')return careerPlan12(s,goal,end);
    return paperPlan12(s,goal,end);
  }
  function chosenPlan12(s){
    const p=s?.plans12;
    return p&&p.cycle===cycle(s.term)&&s.term>10&&(p.kind==='skip'||Object.hasOwn(plans12Spec,p.kind))?p:null;
  }
  function choices12(s){
    if(!s||s.ended||s.prologue8||s.term<11||s.term>50||chosenPlan12(s))return [];
    const previous=s.assessments?.at(-1)?.plan12?.kind;
    const score=k=>Number(k!==goalKind13(previous))+2*Number(k==='book'&&s.soc.focus===2||k==='survey'&&(s.soc.focus===0||s.soc.assets?.left)||k==='report'&&s.soc.service<55);
    const pool=['report','career','survey','book'].sort((a,b)=>score(b)-score(a)).map(k=>eligiblePlan12(s,k)).filter(Boolean);
    const res=[];
    function take(test){
      const i=pool.findIndex(test);
      if(i>=0)res.push(pool.splice(i,1)[0]);
    }
    take(g=>g.starter13==='沿用');
    take(g=>g.starter13==='改投');
    if(res.length<2)take(g=>g.starter13!=='沿用');
    take(g=>g.kind!==goalKind13(previous));
    return [...res,...pool].slice(0,3);
  }
  function challenge13(s){
    if(!s||s.ended||s.prologue8||s.term<31||s.term>50||chosenPlan12(s))return null;
    const c=cycle(s.term),last=s.assessments.slice(-2);
    if(last.length!==2||!last.every((a,i)=>a.cycle===c-2+i&&a.plan12?.done&&a.plan12.closedAt===a.term))return null;
    const order=last[1].plan12.kind!=='bookTop'&&(s.soc.focus===2||last.some(a=>a.plan12.kind==='book'))?['bookTop','teaching']:['teaching','bookTop'];
    return eligiblePlan12(s,order[0])||eligiblePlan12(s,order[1]);
  }
  function followup13(s,g){
    const kind=goalKind13(g?.kind);
    if(!g?.closedAt||g.done||!g.targetId||!['report','book'].includes(kind))return null;
    const p=s.papers.find(x=>x.id===g.targetId&&x.target===kind&&x.stage==='录用'&&x.accepted>g.closedAt);
    if(!p)return null;
    const c=cycle(p.accepted),r=s.assessments.find(x=>x.cycle===c);
    const best=!!r?.bestWorks?.some(w=>w.id===p.id);
    return {term:p.accepted,cycle:c,best,id:p.id,title:p.title,author:p.leadName||'',
      text:(p.leadName?p.leadName+'的':'')+'《'+p.title+'》'+(kind==='book'?'获录用':'获采纳')+
        '，质量 '+p.quality+'。'+(best?'第 '+c+' 届把它列入了三件代表作。':'')};
  }
  function nextStep13(s,g){
    if(!g||g.done||s.ended)return null;
    const end=g.cycle*10,kind=goalKind13(g.kind);
    if(g.kind==='teaching'){
      const lost=s.history.some(r=>r.term>=end-2&&r.term<=end&&r.waitlist>0);
      return {reason:lost?'已结算学期出现过候补，本次挑战未能达成。仍可继续补足课位。':
        '第 '+(end-2)+'–'+end+' 学期逐期记录。本学期预计 '+wait(s)+' 人候补。'};
    }
    if(g.kind==='bookTop'){
      const w=[...s.ledger.works].sort((a,b)=>b.quality-a.quality).slice(0,3).find(w=>s.papers.some(p=>p.id===w.id&&p.target==='book'&&p.stage==='录用'));
      if(w)return {pending:true,reason:'《'+w.title+'》暂列本届前三，正式评估封存后确认。'};
    }
    const live={...g};
    if(kind==='survey'){
      const a=s.soc.assets;
      const missed=s.term+(a.left||0)+4*(g.total-g.progress-Number(a.left>0))-1>end;
      return surveyPlan12(s,live,end)||{reason:missed?'按当前进度，本届已来不及交付两轮。仍可为下届准备数据。':'当前经费或介入安排不足。请先核对调查费用和最迟启动时间。'};
    }
    if(kind==='career'){
      const next=careerPlan12(s,live,end);
      if(next)return next;
      const d=[...s.alumni.filter(x=>x.awaitingMarket),...s.students.filter(x=>!x.placement).sort((a,b)=>b.progress-a.progress)].find(x=>x.goal===(x.intakeGoal||x.goal));
      return {targetId:d?.id,reason:'按现有安排，对口人选暂不足。'+(d?'可先查看'+d.name+'的培养与求职情况。':'可在博士培养中查看去向。')};
    }
    const best=paperPlan12(s,live,end,g.targetId);
    if(best){
      if(best.targetId!==g.targetId)best.reason='原稿按现安排难以达成，可另选项目。'+best.reason;
      return best;
    }
    const p=s.papers.find(x=>x.id===g.targetId&&x.stage!=='录用'&&(x.target===kind||x.stage==='工作论文'));
    const f=p&&s.faculty.find(x=>x.id===p.leadId);
    const leave=Math.min(f?.retire??Infinity,f?.departAfter??Infinity);
    return {targetId:p?.id,reason:p?'《'+p.title+'》按现安排难在本届完成。'+(leave<50&&leave<=end?'主笔第 '+leave+' 学期末离任，请检查交接。':'可调整科研时间并核对返修期限。'):'原项目已结项或去向已锁定，暂无能按期完成的同类候选。'};
  }
  function activePlan12(s){
    const chosen=chosenPlan12(s);
    if(!chosen||chosen.kind==='skip')return null;
    const {kind,targetId,reason,chosenAt}=chosen;
    return {...readPlan12(s,kind),targetId,reason,chosenAt};
  }
  function status12(s){
    if(!s||s.ended||s.term>50)return 'ended';
    if(s.prologue8||s.term<11)return 'first';
    const p=chosenPlan12(s);
    return p?p.kind==='skip'?'skipped':'active':choices12(s).length||challenge13(s)?'open':'none';
  }
  function choosePlan12(s,kind){
    if(!s||s.ended||s.prologue8||s.term<11||s.term>50||chosenPlan12(s))return {ok:false,message:'本届无法再选目标。'};
    const goal=kind==='skip'?null:[...choices12(s),challenge13(s)].find(g=>g?.kind===kind);
    if(!goal&&kind!=='skip')return {ok:false,message:'当前条件已变化，请重新查看本届目标。'};
    s.plans12={cycle:cycle(s.term),kind,targetId:goal?.targetId??null,reason:goal?.reason||'',chosenAt:s.term};
    return {ok:true,message:goal?'本届目标 · '+goal.title:'本届不另设目标。'};
  }
  function sealPlan12(s,record){
    const goal=activePlan12(s);
    if(goal)record.plan12={...goal,closedAt:s.term};
    delete s.plans12;
  }
  function planHistory12(s){
    const closed=(s?.assessments||[]).map(x=>x.plan12).filter(Boolean);
    const interrupted=s?.reports?.at(-1)?.plan12;
    if(interrupted)closed.push(interrupted);
    return deep(closed);
  }
  root.Plans12=Object.freeze({active:activePlan12,choices:choices12,choose:choosePlan12,
    history:planHistory12,status:status12,eligible:eligiblePlan12,evidence:planEvidence12,challenge:challenge13,next:nextStep13,followup:followup13});

  // A margin note belongs to the settled term. Only draw on durable events
  // from the same career. No RNG, additional action or reward is involved.
  function rememberPeople12(s,report){
    const t=report.term;
    if(s.prologue8||s.ended||t<4||t%10===0)return;
    const written=s.reports.filter(r=>r.echo12);
    if(written.some(r=>t-r.term<3))return;
    function add(key,title,text){
      if(written.some(r=>r.echo12.key===key))return false;
      report.echo12={key,title,text};return true;
    }
    // A confirmed place in the top three can only be mentioned after the review.
    for(const r of [...s.assessments].reverse()){
      const n=followup13(s,r.plan12);
      if(!n?.best||t<=10*n.cycle||t>10*n.cycle+4)continue;
      if(add('book-later:'+n.id,'夹在旧规划里的书签','第 '+r.cycle+' 届的目标旁还留着一道铅笔印。'+n.text+'系办把两页纪要夹在了一起。'))return;
    }
    // A temporary successor, a broken friendship and a later second handover
    // do not imply a successful visit with Xu.
    const bay=s.soc?.assets?.sites?.[0],heir=s.faculty.find(f=>f.id===bay?.lead);
    if(bay?.passed&&bay.trust>0&&heir&&t<=9&&s.reports.some(r=>r.term<=2&&r.events.some(e=>e.includes('江湾村的老朋友认出了'+heir.name+'，')))){
      if(add('jiangwan','江湾村的回访本',heir.name+'把江湾村的回访本放在你桌上。扉页还是许老师的字。翻过一页，已经是学生的笔迹了。'))return;
    }
    const recent=x=>Number.isInteger(x)&&x>=t-2&&x<=t;
    const handovers=s.alumni.filter(d=>{
      const b=s.honorBook,h=b?.handovers?.[d.id];
      return h&&h.to===d.mentorId&&h.retirement===b.retired?.[h.from]&&d.term>h.retirement;
    });
    for(const d of handovers){
      if(!recent(d.term)||!s.faculty.some(f=>f.id===d.mentorId))continue;
      const prev=handovers.find(a=>a.id!==d.id&&a.mentorId===d.mentorId&&a.term<d.term);
      if(!prev)continue;
      const h=s.honorBook.handovers[d.id];
      if(add('advisers-again','又一页致谢','上次是'+prev.name+'，这次是'+d.name+'。两位博士生都在原导师退休前转到'+h.newName+'门下。如今，第二份毕业论文也已装订好。'))return;
    }
    for(const d of s.alumni){
      const book=s.honorBook,h=book?.handovers?.[d.id];
      if(!h||h.to!==d.mentorId||h.retirement!==book.retired?.[h.from]||d.term<=h.retirement||!recent(d.term))continue;
      if(add('advisers','致谢里的两个名字',h.oldName+'退休前，你请'+h.newName+'接着指导'+d.name+'。如今博士论文装订好了。封面只能列一位导师，致谢倒有整整两页。'))return;
    }
    for(const d of [...s.alumni].reverse()){
      if(!d.applicationId||!(d.intakeSeen||d.dossier?.inspected)||!d.placement?.destination||!d.intakeTerm)continue;
      const when=Math.max(d.term,d.placement.term);
      if(!recent(when)||d.intakeTerm+2>when)continue;
      const wish=d.intakeGoal||d.goal,job=d.placement.destination;
      const text='你翻到'+date(d.intakeTerm)+'的面谈记录。'+d.name+'在志向一栏写了“'+wish+'”。'+(d.placement.matched&&wish===d.goal?'如今，'+job+'的第一份工作让这个愿望有了着落。':'如今，第一份工作落在了'+job+'。两张表隔着好几年的日子。');
      const growth=[['methods','研究方法'],['feedback','回应反馈'],['originality','原创能力']].map(([k,n])=>[n,Math.round(d.initialTraits?.[k]),Math.round(d.graduateTraits?.[k])]).filter(([n,a,b])=>b>a).sort((a,b)=>(b[2]-b[1])-(a[2]-a[1]))[0];
      if(add('intake','面谈记录的下一页',text))return;
      if(growth&&add('growth','两次评语',d.name+'入学前，你在面谈时看过一份研究样稿。毕业时再看档案，变化最大的一项是'+growth[0]+'，从 '+growth[1]+' 分到 '+growth[2]+' 分。如今，去向一栏也填上了'+job+'。'))return;
    }
    for(const a of s.honorBook?.arrivals||[]){
      if(!a.term||t-a.term<2)continue;
      const p=s.papers.find(p=>p.leadId===a.id&&p.stage==='录用'&&p.accepted>a.term&&recent(p.accepted));
      if(!p)continue;
      const msg=p.target==='report'?'获采纳':'获录用';
      if(add('hire','当年的聘书',date(a.term)+'，'+a.name+'到东岭报到。今天翻看系里的成果目录，那份聘书上的名字又出现了。由'+a.name+'主笔的《'+p.title+'》已'+msg+'。'))return;
    }
    for(const p of s.papers){
      if(p.stage!=='录用'||!recent(p.accepted)||!p.leadName)continue;
      if(p.target==='book'&&add('monograph','书脊上的名字','《'+p.title+'》获录用后，'+p.leadName+'送来一份厚厚的清样。系里那台只订得下五十页的装订机，终于有了拒绝工作的正当理由。'))return;
      if(p.target==='report'&&add('report','报告的最后一页',p.leadName+'主笔的《'+p.title+'》被采纳了。正文后面，系办特地附了一页不带图表的摘要，方便想知道结果的读者带走。'))return;
    }
    const a=s.soc?.assets;
    if(a?.streak>=2&&recent(a.last))add('wave:2','第二次敲门','访员翻到上次那张家庭成员表，先问了一句：“上回说要搬出去的孩子，后来搬了吗？”第 '+a.waves+' 轮数据入库后，同一家人的两次回答可以并排读了。');
  }

  function advance(s){
    const unhandled13=suggestion12(s);
    if(unhandled13&&!unhandled13.retry13)
      s.advice13={...s.advice13,ignored:{term:s.term,target:unhandled13.target}};
    root.ChairOffice.settleDefault(s);
    const wasFrozen=!!s.frozenSince;
    const events=[],t=s.term,fin=finance(s),teaching=academicTeaching(s),waiting=wait(s);
    s.cash=round(s.cash+fin.net);
    root.Honors?.paid(s);
    for(const p of s.promises){
      if(p.kind!=="meeting"||p.status!=="待兑现")continue;
      const d=s.students.find(x=>x.id===p.person)||root.Careers.pending(s,p.person);
      if(!d){p.status="已毕业";continue;}
      if(p.due===s.term){p.status="失约";d.trust=(d.trust||0)-1;d.prep=Math.max(0,d.prep-4);root.ChairOffice.adjustReputation(s,-1.6,"未兑现对"+d.name+"的个人辅导承诺");events.push("没有兑现对"+p.name+"的个人辅导，其求职准备和对系里的信任受损。");}
    }
    const beforeTraining=root.FacultyPromotion.startTermReview(s);
    if(t%2){s.cohortCourses||={};s.cohortCourses[t]||=root.Careers.plan(s).course;}
    const pairs=jointPairs(s);
    const socPrior=[...s.soc.trad,s.soc.local,s.soc.world];const phd=training(s,events,pairs);research(s,events,pairs);
    SocAssets.tick(s,events);Soc.tick(s,events,socPrior);
    if(pairs.length)events.push("导学共研："+pairs.map(x=>x.teacher+"与"+x.student+"合作《"+x.title+"》").join("、")+"。");
    root.FacultyPromotion.recordTerm(s,beforeTraining);
    root.AcademicMarket.train(s,events,beforeTraining.students);
    root.Scholars.settle(s,events,beforeTraining);
    s.ledger.n++;s.ledger.teaching+=teaching;s.ledger.phd+=phd;
    events.push("本学期提供 "+seats(s)+" 个本科席位，"+(waiting?waiting+" 人仍在候补":"选课需求全部满足")+"；经常性收支 "+(fin.net>=0?"+":"")+fin.net+"。");
    for(const p of s.promises){
      if((p.kind==="coach"||p.kind==="relief")&&p.due<=s.term&&p.status!=="已兑现"){p.status="已兑现";events.push("已兑现对"+p.name+"的承诺："+p.text+"。");}
    }
    if(t%2===0){
      for(const c of s.candidates){
        if(c.status==="counter"){s.reserved-=c.offer.startup;c.status="lost";rivalHire(s,c);}
        else if(c.status==="open"&&rand(s)<.55){c.status="lost";rivalHire(s,c);}
      }
      s.reserved=Math.max(0,s.reserved);
    }
    runRivals(s);root.AcademicMarket.settleSpring(s,events);
    const table=ranks(s,t%10===0),self=table.find(x=>x.self);
    s.history.push({term:t,cash:round(s.cash),rank:self.rank,score:self.score,teaching:self.teaching,phd:self.phd,quality:self.quality,quantity:self.quantity,...Soc.extra(self),waitlist:waiting});
    const report={term:t,title:date(t)+"系务纪要",events:[],assessment:null};
    if(s.cash<0&&!s.frozenSince){s.frozenSince=t%2===0?t+2:t+1;events.unshift("刚性支出出现缺口，学校垫付。招聘和新增博士资助冻结至"+date(s.frozenSince)+"审查。");}
    else if(s.frozenSince&&t>=s.frozenSince){
      if(s.cash<0){s.ended=true;s.ending="财务解聘";events.unshift("到期审查仍有 "+round(-s.cash)+" 单位缺口，校方终止本届主任任期。");}
      else{s.frozenSince=0;events.push("完成财务整改，招聘与资助权限恢复。");}
    }
    if(s.chair8&&!s.prologue8&&t>=4&&t<=12&&!s.office?.history.some(r=>r.code==="colleague8")){
      const colleague=s.scholarWorld.external.find(x=>x.id==="league-r18-1"&&x.schoolId==="r18"&&!x.signedAway&&x.retire>t+5);
      if(colleague&&s.faculty.length+s.pendingHires.length<12&&
        seedInt(String(s.seed)+"-qixia-"+t)%100<7&&root.AcademicMarket.view(s).external.find(x=>x.id===colleague.id&&x.status==="open")){
        oldMail8(s,"colleague8",colleague.name,"那篇返修稿的下文",
        "“还记得那篇问谁算村里人的文章吗？稿子上个月见刊了。我的晋升材料倒还在外审。听说东岭要招人，方便的话，哪天聊聊？”",
        "可到「师资与引才」的在职引才中联系"+colleague.name+"。是否签约取决于双方条件。",events);
      }
    }
    if(s.challenges?.some(c=>c.term===t && c.id==="r18")){
      oldMail8(s,"challenge8","章明远","挑战书收到",
        "“听说你要超过栖霞。我把这封信带去了系务会。这些年第一次，没人提议把讨论留到下次开会。”",
        "本轮评估封存时，东岭名次要排在栖霞之前。",events);
    }
    if(t%10===0){
      const done=cycle(t);
      const record={cycle:done,term:t,cutoff:cutoff(s),rank:self.rank,grade:self.grade,score:self.score,quality:self.quality,quantity:self.quantity,...Soc.extra(self),teaching:self.teaching,phd:self.phd,table:deep(table),bestWorks:[...s.ledger.works].sort((a,b)=>b.quality-a.quality).slice(0,3),graduates:s.ledger.outcomes.length};
      record.rivalsReplaced=table.filter(x=>!x.self&&x.rank>record.cutoff).map(x=>x.name);
      settleChallenge(s,record,events);
      s.history.at(-1).cash=round(s.cash);
      record.socioReview=SocLegacy.result(s,record);sealPlan12(s,record);s.assessments.push(record);report.assessment=record;
      events.unshift("第 "+done+" 轮评估封存，全体 20 系中排名第 "+self.rank+"，评级 "+self.grade+"。");
      replaceChair(s,record);
      if(!s.ended){
        if(self.rank>record.cutoff){s.ended=true;s.ending="评估解聘";}
        else if(t===50){s.ended=true;s.won=true;s.ending="五届圆满卸任";}
        else{s.grant=self.rank<=4?4:self.rank<=10?2:0;s.grantUntil=t+10;root.ChairOffice.adjustReputation(s,self.rank<=4?8:self.rank<=10?4:1,"第"+done+"轮学科评估获"+self.grade+"档");events.push("成功续任。下一周期获每学期 "+s.grant+" 单位专项经费。");}
      }
      reviewMail8(s,record,events);
      if(!s.ended){s.previous=scores(s,true);s.ledger=stats();}
    }else if(t%2===0){
      const two=[["代表作",self.quality],["学术影响",self.influence],["学术传承",self.heritage],["社会贡献",self.service],["博士培养",self.phd],["本科教学",self.teaching]].sort((a,b)=>a[1]-b[1]).slice(0,2).map(x=>x[0]);
      events.push("年度通报：目前预计第 "+self.rank+" 名；相对薄弱的两项为"+two.join("、")+"。");
    }
    root.ChairOffice.completeTerms(s);
    root.Honors?.settle(s,t,waiting,wasFrozen,events);
    if(!s.ended){
      nextCohort(s,teaching,events);transition(s,events);
      s.term++;s.interventions=2;s.discount=false;s.lecturer=false;s.assistSpent=0;
      root.FacultyPromotion.applyRaises(s);
      root.ChairOffice.applyTerms(s,events);
      if(s.term%2===1)market(s);
      root.ChairOffice.openTerm(s);remember(s);root.Honors?.opening(s);
    }
    if(s.ended&&!report.assessment)sealPlan12(s,report);
    rememberPeople12(s,report);
    report.events=[...events,...s.actionsLog];s.actionsLog=[];s.reports.push(report);
    return {ok:true,message:s.ended?s.ending:date(t)+"已结算。",report};
  }

  // Use exactly the same workload, assistant, reviewer and deadline rules as the project page.
  // Nothing in these selectors samples the simulation RNG or schedules a submission.
  function routes12(s,id){
    const p=s.papers.find(x=>x.id===id);
    if(!p||p.stage!=='工作论文'||s.ended||s.prologue8)return [];
    const f=s.faculty.find(x=>x.id===p.leadId);
    if(!f)return [];
    const tr=Soc.track(s,p,f);
    return ['field','top','quick','book','report'].map(target=>{
      const t=paperView(s,{...p,target}),r=journalRules[target],at=t.earliestTerm;
      const valid=at!=null&&at<=50,within=valid&&cycle(at)===cycle(s.term);
      const intl=target!=='report'&&target!=='book'&&tr.h!==0;
      const retire=Math.min(f.retire??Infinity,f.departAfter??Infinity);
      return {id:p.id,title:p.title,author:f.name,target,label:journalNames[target],journal:t.journalInfo.name,
        slots:t.authorSlots,gain:t.plannedGain,rev13:t.rev13,leadId:p.leadId,at,valid,within,handover:t.rev13?.handover||(valid&&retire<at),
        intl,review:r.review,low:r.min,high:r.max,reject:Math.round(r.reject*100),final:Math.round((1-r.accept)*100),
        method:tr.m,current:target===p.target};
    });
  }
  function suggestion12(s){
    if(!s||s.prologue8||s.ended||s.term>=50)return null;
    const memo=s.advice13||{};
    if(memo.term===s.term)return null;
    const batch=s.papers.filter(p=>p.newDraft12===s.term);
    if(batch.some(p=>p.considered12))return null;
    // The existing late-return branch leaves progress at 28 and retains the
    // missed deadline. Older saves already hold all the evidence needed.
    if(s.term<=48)for(const p of s.papers){
      if(p.stage!=='工作论文'||p.progress!==28||p.deadline!==s.term-1||!p.deadline)continue;
      const route=routes12(s,p.id).find(x=>x.current);
      if(route?.rev13?.late)return {...route,retry13:true,reason:'上期返修逾期'};
    }
    if(!batch.length)return null;
    const plan=root.Plans12?.active(s),goal=plan?.done?null:plan?.kind==='bookTop'?'book':plan?.kind,z=s.soc;
    const claimed=k=>s.papers.some(p=>p.target===k&&(p.stage!=='录用'||cycle(p.accepted)===cycle(s.term)));
    const reportOpen=!claimed('report'),bookOpen=!claimed('book');
    const third=s.ledger.works.map(w=>w.quality).sort((a,b)=>b-a)[2]||0;
    const pool=[];
    for(const p of batch){
      if(p.stage!=='工作论文'||p.target!=='field'||p.chosen12||p.submitted||p.submittedJournal)continue;
      const [field,top,quick,book,report]=routes12(s,p.id);
      if(!field||!field.slots)continue;
      const add=(r,weight,reason)=>{
        if(!r.valid||r.handover)return;
        const matches=goal===r.target&&r.within;
        const urgent=matches&&(plan.chosenAt===s.term||r.at>=cycle(s.term)*10-1)||
          r.target==='quick'&&r.intl&&r.within&&s.term<=10&&r.at>=9&&(z.international||0)<4;
        if(!urgent&&memo.muted?.[r.target]>=s.term)return;
        const repeat=!urgent&&memo.ignored?.term===s.term-1&&memo.ignored.target===r.target;
        if(repeat&&!matches&&weight<=75)return;
        pool.push({...r,reason,weight:weight-(repeat?55:0)});
      };
      const community=goal==='report'&&report.within;
      if(reportOpen&&(community||z.service<60||z.reach===0)){
        add(report,community?110:report.within?75:45,community?'本届目标还缺一份报告':z.service<60?'社会贡献只有 '+round(z.service)+' 分':'本系选择了本土深耕');
      }
      const legacy=goal==='book'&&book.within;
      if(bookOpen&&(legacy||z.focus===2)&&(book.method===2||book.slots>=2||legacy)){
        add(book,(legacy?105:book.within?85:60)+(book.method===2?3:0),legacy?'可争取完成本届专著目标':book.method===2?'理论方向与主笔专长相合':'理论方向，主笔有足够科研时间');
      }
      // A fast review alone is not a speed advantage when the writing/return dates coincide.
      const faster=quick.within&&(!field.valid||quick.at<field.at)&&(!top.valid||quick.at<top.at);
      const catchUp=quick.intl&&quick.within&&s.term<=10&&(z.international||0)<4&&(!field.within||quick.at>=9);
      if(faster||catchUp)add(quick,!field.within?90:catchUp?70:35,
        !field.within?'领域期刊按现排班赶不上本届':faster?'比领域期刊最快早 '+(field.at-quick.at)+' 学期':'校长寄望还差 '+(4-(z.international||0))+' 篇，快刊外审退稿风险较低');
      if(top.within&&top.at<cycle(s.term)*10&&third<top.low){
        add(top,50,third?'现有第三篇代表作低于顶刊质量下限':'本届代表作尚未满三篇');
      }
    }
    return pool.sort((a,b)=>b.weight-a.weight||a.at-b.at||b.slots-a.slots)[0]||null;
  }
  root.Research12=Object.freeze({compare:routes12,suggest:suggestion12,extra:extraResearch13});
  root.Game={create,view,act,invite,grade,date,journalNames,offerOutlook,cutoff,initiative,VERSION:8};
})(typeof globalThis!=="undefined"?globalThis:window);

;/* chair module */
/* Yearbook portraits. Keep the same sitter through all four age plates. */
(function (root) {
  "use strict";
  const escapeName = name => String(name ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);

  function face(bio) {
    const seed = bio.portraitSeed >>> 0;
    const column = seed % 12;
    const agePlate = bio.age < 32 ? 0 : bio.age < 46 ? 1 : bio.age < 59 ? 2 : 3;
    const row = agePlate + (bio.gender === "女" ? 0 : 4);
    const mirrored = (seed >>> 12) & 1;
    const ink = (seed >>> 16) % 5;
    const style = '--face-x:' + (100 * column / 11) + '%;--face-y:' + (100 * row / 7) +
      '%;--face-direction:' + (mirrored ? -1 : 1) + ';';
    return '<span aria-hidden="true" class="person-face face-ink-' + ink + '" data-portrait-id="' +
      seed + '" data-gender="' + bio.gender + '" style="' + style + '"></span>';
  }

  function label(bio, options) {
    const retirement = options?.retirement && bio.retireAge ? ' · ' + bio.retireAge + ' 岁退休' : '';
    return '<span class="facecard-caption">' + bio.gender + ' · ' + bio.age + ' 岁' + retirement + '</span>';
  }

  root.FaceCard = {
    portrait8:face,
    avatar(state, p, kind) { return face(root.People.profile(state, p, kind)); },
    caption(state, p, kind, options) { return label(root.People.profile(state, p, kind), options); },
    person(state, p, kind, options) {
      const bio = root.People.profile(state, p, kind);
      return '<span class="facecard-person' + (options?.compact ? ' facecard-compact' : '') + '">' +
        face(bio) + '<span class="facecard-copy"><span class="facecard-name">' + escapeName(p.name) +
        (state.chair8 && p.id==="f2" ? '<small class="self-mark8" style="display:inline-block;margin-inline-start:4px;padding:1px 5px;border-radius:5px;font-size:11px;line-height:1.4;font-weight:650;background:#e0e9ff;color:#2748ac">你</small>':'') +
        '</span>' + label(bio, options) + '</span></span>';
    }
  };
})(globalThis);
