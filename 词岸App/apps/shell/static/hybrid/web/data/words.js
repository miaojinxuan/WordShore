/* ============================================================
 * 词岸 CET-4 参赛版 · 词库数据
 * 收录 142 条 CET-4 考纲核心 / 高频词，字段：
 *   w 单词 · ipa 音标 · pos 词性 · zh 中文释义 · en 英文释义
 *   ex 典型例句 · exZh 例句翻译 · tag 题型标签 · src 出处标注
 *   syn 近义词 · root 词根助记 · coll 常见搭配（可选）
 * 出处说明：src 标注取自考纲核心词汇表与历年高频词表；
 * 例句为贴合考题语境的教学典型句，第二阶段将逐条替换为
 * 已核验的真题原句（对应排期 12.15）。
 * ============================================================ */
var WORDS = window.WORDS || [];
window.WORDS = WORDS;
function W(w, ipa, pos, zh, en, ex, exZh, tag, src, syn, root, coll){
  if (WORDS.some(item => item.w === w)) return false;
  WORDS.push({ w, ipa, pos, zh, en, ex, exZh, tag, src: src || '考纲核心词', syn: syn || '', root: root || '', coll: coll || '' });
  return true;
}
/* ---------- 高频 + 阅读（学术动词类） ---------- */
W('abandon','/əˈbændən/','v.','放弃，抛弃','give up completely','He had to abandon the plan due to lack of funds.','由于资金不足，他不得不放弃该计划。',['high','read'],'高频词表','quit, give up','ab-(离开)+bandon(控制)→彻底放手','');
W('absorb','/əbˈzɔːb/','v.','吸收；使专心','take in; hold one\'s attention','Paper towels absorb water quickly.','纸巾吸水很快。',['read'],'考纲核心词','','','');
W('accelerate','/əkˈseləreɪt/','v.','加速，促进','move faster','The car accelerated to overtake the truck.','汽车加速超过了卡车。',['read'],'考纲核心词','','','');
W('accomplish','/əˈkʌmplɪʃ/','v.','完成，实现','successfully finish','The company has accomplished its annual goal.','该公司已完成其年度目标。',['high','read'],'高频词表','achieve, complete','ac+compl(充满)+ish→圆满完成','accomplish a goal');
W('accumulate','/əˈkjuːməleɪt/','v.','积累，积聚','gather over time','Dust quickly accumulates on unused shelves.','闲置的架子上灰尘积得很快。',['read'],'考纲核心词','','','');
W('accurate','/ˈækjərət/','adj.','准确的，精确的','correct and exact','The report gives an accurate description of the event.','该报告对事件做了准确的描述。',['read'],'考纲核心词','precise','','');
W('acknowledge','/əkˈnɒlɪdʒ/','v.','承认；致谢','accept the truth of','She acknowledged that the mistake was hers.','她承认错误在她自己。',['read'],'考纲核心词','admit','','');
W('acquire','/əˈkwaɪə/','v.','获得，习得','gain or obtain','Students acquire knowledge through practice.','学生通过练习习得知识。',['read'],'考纲核心词','obtain','','');
W('adapt','/əˈdæpt/','v.','适应；改编','adjust to new conditions','Animals must adapt to the changing climate.','动物必须适应变化的气候。',['read'],'考纲核心词','adjust','','adapt to the environment');
W('adequate','/ˈædɪkwət/','adj.','足够的，充分的','enough for a purpose','The city has an adequate supply of drinking water.','这座城市饮用水供应充足。',['read'],'考纲核心词','sufficient','','');
W('advantage','/ədˈvɑːntɪdʒ/','n.','优势，有利条件','a benefit or superiority','Speaking two languages gives her an advantage in the interview.','会讲两种语言让她在面试中占优势。',['high'],'高频词表','','','take advantage of');
W('analyze','/ˈænəlaɪz/','v.','分析','examine in detail','Scientists analyze the data before drawing conclusions.','科学家在下结论前先分析数据。',['read'],'考纲核心词','','','');
W('anticipate','/ænˈtɪsɪpeɪt/','v.','预期，期望','expect something to happen','We anticipate strong demand for the new product.','我们预期新产品需求旺盛。',['read'],'考纲核心词','expect','','');
W('apparent','/əˈpærənt/','adj.','明显的；表面上的','clear and obvious','It was apparent that he had not prepared for the speech.','很显然他没有准备这场演讲。',['read'],'考纲核心词','obvious','','');
W('approach','/əˈprəʊtʃ/','n.','方法 v. 接近','a way of dealing with something','We need a new approach to the problem.','我们需要解决这个问题的新方法。',['high','read'],'高频词表','method','','an approach to');
W('appropriate','/əˈprəʊpriət/','adj.','恰当的，合适的','suitable for the situation','Jeans are not appropriate for a formal interview.','牛仔裤不适合正式面试场合。',['read'],'考纲核心词','suitable','','');
W('assess','/əˈses/','v.','评估，评定','judge the quality of','Teachers assess students\' progress each term.','教师每学期评估学生的进步。',['read'],'考纲核心词','evaluate','','');
W('assume','/əˈsjuːm/','v.','假定；承担','take as true without proof','Let us assume the plan works as scheduled.','让我们假定该计划按期推进。',['read'],'考纲核心词','suppose','','');
W('available','/əˈveɪləbl/','adj.','可获得的，可用的','able to be obtained','No tickets were available for Saturday\'s show.','周六的演出票已无处可买。',['high'],'高频词表','','','be available for');
W('average','/ˈævərɪdʒ/','n.','平均 adj. 平均的','the usual level','The average temperature in July is 32 degrees.','七月的平均气温是32度。',['high'],'高频词表','','','on average');
W('barrier','/ˈbæriə/','n.','障碍，屏障','something that blocks progress','Language is no longer a barrier to communication.','语言不再是交流的障碍。',['read'],'考纲核心词','obstacle','','a barrier to');
W('benefit','/ˈbenɪfɪt/','n.','利益 v. 有益于','advantage or profit','Regular exercise benefits both body and mind.','规律锻炼对身心都有益。',['high','read'],'高频词表','advantage','','benefit from');
W('challenge','/ˈtʃælɪndʒ/','n.','挑战 v. 质疑','a difficult task','Climate change is the greatest challenge of our time.','气候变化是我们时代最大的挑战。',['high','read'],'高频词表','','','');
W('circumstance','/ˈsɜːkəmstəns/','n.','环境，情况','conditions affecting an event','Under no circumstances should you share the password.','任何情况下都不应共享密码。',['read'],'考纲核心词','condition','','under ... circumstances');
W('collaborate','/kəˈlæbəreɪt/','v.','协作，合作','work together','The two universities collaborate on the research project.','两所大学在该研究项目上合作。',['read'],'考纲核心词','cooperate','','collaborate with');
W('compete','/kəmˈpiːt/','v.','竞争','take part in a contest','Dozens of companies compete for the contract.','数十家公司竞争这份合同。',['high'],'高频词表','','','compete with/for');
W('complete','/kəmˈpliːt/','v.','完成 adj. 完整的','finish fully','Please complete the form before Friday.','请在周五前填写完表格。',['high'],'高频词表','finish','','');
W('consequence','/ˈkɒnsɪkwəns/','n.','后果，结果','a result of an action','He lost his job as a consequence of the accident.','那次事故的后果是他失去了工作。',['trans','read'],'考纲核心词','result','','as a consequence of');
W('conservative','/kənˈsɜːvətɪv/','adj.','保守的，传统的','favoring tradition','The committee took a conservative approach to investment.','委员会对投资采取了保守做法。',['read'],'考纲核心词','','','');
W('considerable','/kənˈsɪdərəbl/','adj.','相当大（多）的','large in amount','The project requires a considerable amount of time.','该项目需要相当多的时间。',['read'],'考纲核心词','substantial','','');
W('consistent','/kənˈsɪstənt/','adj.','一致的，始终如一的','always behaving the same way','Her answers were consistent with the facts.','她的回答与事实一致。',['write','read'],'考纲核心词','constant','','be consistent with');
W('contemporary','/kənˈtemprəri/','adj.','当代的，同时期的','of the present time','The museum exhibits contemporary Chinese art.','该博物馆展出当代中国艺术。',['read','high'],'高频词表','current','con-(共同)+tempor(时代)→同处一个时代','');
W('contribute','/kənˈtrɪbjuːt/','v.','贡献，捐助','give to a common cause','Volunteers contribute their time to the community.','志愿者把时间贡献给社区。',['high','write'],'高频词表','donate','','contribute to');
W('crucial','/ˈkruːʃl/','adj.','关键的，决定性的','extremely important','Timing is crucial to the success of the plan.','时机是计划成败的关键。',['read'],'考纲核心词','critical','','');
W('demonstrate','/ˈdemənstreɪt/','v.','证明；演示','show clearly by evidence','The study demonstrates the link between sleep and memory.','该研究证明了睡眠与记忆之间的联系。',['high','read'],'高频词表','show, prove','','demonstrate the importance of');
W('derive','/dɪˈraɪv/','v.','源自，获得','obtain from a source','The word derives from an old French term.','这个词源自一个古法语词。',['read'],'考纲核心词','originate','de-(向下)+rive(河流)→从源头流下','derive from');
W('design','/dɪˈzaɪn/','n.','设计 v. 设计','a plan or drawing','The bridge won an award for its design.','这座桥因设计而获奖。',['high'],'高频词表','','','');
W('device','/dɪˈvaɪs/','n.','设备，装置','a machine or tool','Wearable devices track your daily steps.','可穿戴设备记录你的每日步数。',['high'],'高频词表','equipment','','');
W('distinguish','/dɪˈstɪŋɡwɪʃ/','v.','区分，辨别','tell the difference between','Children learn to distinguish right from wrong early.','孩子很早就学会分辨对错。',['read'],'考纲核心词','differentiate','','distinguish A from B');
W('diverse','/daɪˈvɜːs/','adj.','多样的，不同的','varied and different','The city attracts people from diverse cultures.','这座城市吸引着多元文化背景的人。',['read'],'考纲核心词','various','','');
W('efficient','/ɪˈfɪʃnt/','adj.','高效的','working well without waste','The new engine is more efficient than the old one.','新发动机比旧的效率更高。',['high'],'高频词表','effective','','');
W('eliminate','/ɪˈlɪmɪneɪt/','v.','消除，淘汰','remove completely','The team was eliminated in the first round.','该队在第一轮即被淘汰。',['read'],'考纲核心词','remove','','');
W('enable','/ɪˈneɪbl/','v.','使能够','make possible','The app enables users to book tickets in advance.','这款应用使用户可以提前订票。',['high','write'],'高频词表','','','');
W('encourage','/ɪnˈkʌrɪdʒ/','v.','鼓励，促进','give support or hope','Teachers encourage students to ask questions.','老师鼓励学生提问。',['high'],'高频词表','','','');
W('enormous','/ɪˈnɔːməs/','adj.','巨大的，庞大的','extremely large','The internet has an enormous influence on daily life.','互联网对日常生活有巨大影响。',['high'],'高频词表','huge','','');
W('ensure','/ɪnˈʃʊə/','v.','确保，保证','make certain','Please ensure that all doors are locked.','请确保所有门都已上锁。',['high','write'],'高频词表','guarantee','','');
W('environment','/ɪnˈvaɪrənmənt/','n.','环境','natural surroundings','We must protect the environment for future generations.','我们必须为子孙后代保护环境。',['high','trans'],'高频词表','','','');
W('establish','/ɪˈstæblɪʃ/','v.','建立，创办','set up firmly','The university established the center in 1998.','该大学于1998年建立了这个中心。',['high','trans'],'高频词表','found','','establish a system');
W('estimate','/ˈestɪmət/','v.','估计 n. 估计','judge approximately','Experts estimate that the repair will take a week.','专家估计修理需要一周。',['read'],'考纲核心词','assess','','');
W('evaluate','/ɪˈvæljueɪt/','v.','评估，评价','judge the value of','The program will be evaluated at the end of the year.','该项目将在年底接受评估。',['read'],'考纲核心词','assess','','');
W('evidence','/ˈevɪdəns/','n.','证据，迹象','facts proving something','There is growing evidence that exercise improves mood.','越来越多的证据表明锻炼能改善情绪。',['write','read'],'考纲核心词','proof','','provide evidence');
W('exaggerate','/ɪɡˈzædʒəreɪt/','v.','夸大，夸张','make seem bigger','Don\'t exaggerate the difficulties of the task.','不要夸大任务的难度。',['read'],'考纲核心词','overstate','','','');
W('expand','/ɪkˈspænd/','v.','扩大，扩张','become larger','The company plans to expand its business overseas.','公司计划向海外扩张业务。',['high'],'高频词表','enlarge','','');
W('expect','/ɪkˈspekt/','v.','预期，预料','think something will happen','We expect the results to be published next month.','我们预计结果下月公布。',['high'],'高频词表','anticipate','','');
W('experience','/ɪkˈspɪəriəns/','n.','经验 v. 经历','knowledge from doing','She has ten years of teaching experience.','她有十年教学经验。',['high'],'高频词表','','','');
W('experiment','/ɪkˈsperɪmənt/','n.','实验，试验','a scientific test','The experiment confirmed the hypothesis.','实验证实了该假设。',['listen','read'],'考纲核心词','','','');
W('explore','/ɪkˈsplɔː/','v.','探索，勘探','travel through to learn','They explored the island for two days.','他们在岛上探索了两天。',['read'],'考纲核心词','','','');
W('expose','/ɪkˈspəʊz/','v.','暴露，使接触','uncover; make visible','The report exposes serious safety problems.','该报告暴露了严重的安全问题。',['read'],'考纲核心词','reveal','','be exposed to');
W('factor','/ˈfæktə/','n.','因素，要素','something that affects a result','Diet is an important factor in health.','饮食是影响健康的重要因素。',['high'],'高频词表','element','','');
W('figure','/ˈfɪɡə/','n.','数字；人物 v. 认为','a number; a person','Official figures show a fall in unemployment.','官方数字显示失业率下降。',['high'],'高频词表','','','');
W('flexible','/ˈfleksəbl/','adj.','灵活的，柔韧的','able to change easily','The company offers flexible working hours.','公司提供弹性工作时间。',['high'],'高频词表','','','');
W('focus','/ˈfəʊkəs/','n.','焦点 v. 集中','concentrate attention','Let us focus on the main issue first.','让我们先聚焦主要问题。',['high'],'高频词表','concentrate','','focus on');
W('frequent','/ˈfriːkwənt/','adj.','频繁的，经常的','happening often','He is a frequent visitor to the library.','他是图书馆的常客。',['high'],'高频词表','constant','','');
W('function','/ˈfʌŋkʃn/','n.','功能 v. 运行','the purpose something serves','The phone\'s key function is communication.','手机的核心功能是通讯。',['high'],'高频词表','operate','','');
W('fundamental','/ˌfʌndɪˈmentl/','adj.','基本的，根本的','forming the basis','Reading is a fundamental skill for learning.','阅读是学习的基本技能。',['read'],'考纲核心词','basic','','');
W('gradual','/ˈɡrædʒuəl/','adj.','逐渐的','happening slowly','There has been a gradual rise in living costs.','生活成本逐渐上涨。',['high'],'高频词表','slow','','');
W('guarantee','/ˌɡærənˈtiː/','v.','保证 n. 保证','promise something will happen','The shop guarantees a full refund within seven days.','该店保证七天内全额退款。',['high'],'高频词表','promise','','');
W('identify','/aɪˈdentɪfaɪ/','v.','识别，确认','recognize or name','Scientists have identified the cause of the disease.','科学家已确认该疾病的病因。',['read'],'考纲核心词','recognize','','');
W('illustrate','/ˈɪləstreɪt/','v.','说明，阐明','explain with examples','The chart illustrates the change in population.','这张图说明了人口的变化。',['read'],'考纲核心词','demonstrate','','');
W('impact','/ˈɪmpækt/','n.','影响，冲击','a strong effect','Social media has a deep impact on teenagers.','社交媒体对青少年影响很深。',['high','read'],'高频词表','effect','','');
W('imply','/ɪmˈplaɪ/','v.','暗示，含有…意味','suggest without saying directly','Her silence implied disagreement.','她的沉默暗示了反对。',['read'],'考纲核心词','suggest','','');
W('improve','/ɪmˈpruːv/','v.','改进，提高','make or become better','Reading aloud can improve your pronunciation.','朗读能改善你的发音。',['high'],'高频词表','enhance','','');
W('inevitable','/ɪnˈevɪtəbl/','adj.','不可避免的，必然的','certain to happen','Technological change is inevitable, but its pace can be managed.','技术变革不可避免，但其节奏可以掌控。',['read','high'],'高频词表','unavoidable','in-(不)+evit(避免)+able→无法避免的','');
W('influence','/ˈɪnfluəns/','n.','影响 v. 影响','the power to affect others','Parents have a strong influence on children\'s habits.','父母对孩子习惯的影响很大。',['high','write'],'高频词表','effect','','have an influence on');
W('innovation','/ˌɪnəˈveɪʃn/','n.','创新，新方法','new ideas or methods','Innovation drives the growth of the company.','创新驱动着公司的增长。',['read','write'],'考纲核心词','','','');
W('investigate','/ɪnˈvestɪɡeɪt/','v.','调查，研究','examine carefully','Police are investigating the cause of the fire.','警方正在调查起火原因。',['read'],'考纲核心词','examine','','');
W('involve','/ɪnˈvɒlv/','v.','涉及，包含','include as a part','The job involves a lot of travel.','这份工作需要经常出差。',['high','read'],'高频词表','include','','be involved in');
W('justify','/ˈdʒʌstɪfaɪ/','v.','证明…正当','show to be right','How can you justify spending so much money?','你怎么解释花这么多钱是合理的？',['write'],'考纲核心词','','','');
W('maintain','/meɪnˈteɪn/','v.','维持，保养','keep in good condition','It is not easy to maintain the old bridge.','维护这座旧桥并不容易。',['read'],'考纲核心词','keep','','');
W('obtain','/əbˈteɪn/','v.','获得，得到','get through effort','You must obtain permission before filming.','拍摄前必须获得许可。',['read'],'考纲核心词','acquire','','');
W('occur','/əˈkɜː/','v.','发生，出现','happen','Earthquakes occur frequently in this region.','该地区地震频发。',['high'],'高频词表','happen','','occur to sb');
W('opportunity','/ˌɒpəˈtjuːnəti/','n.','机会，时机','a chance to do something','Studying abroad is a great opportunity to broaden your horizons.','留学是开阔眼界的好机会。',['high','listen'],'高频词表','chance','','');
W('outline','/ˈaʊtlaɪn/','n.','大纲 v. 概述','a general plan','The teacher gave us an outline of the course.','老师给了我们课程大纲。',['write'],'考纲核心词','summary','','');
W('participate','/pɑːˈtɪsɪpeɪt/','v.','参与，参加','take part in','All students are welcome to participate in the contest.','欢迎所有学生参加竞赛。',['read'],'考纲核心词','join','','participate in');
W('potential','/pəˈtenʃl/','adj.','潜在的 n. 潜力','possible in the future','The area has great potential for tourism.','该地区旅游业潜力巨大。',['read'],'考纲核心词','','','');
W('previous','/ˈpriːviəs/','adj.','以前的，先前的','coming before in time','She worked here in the previous year.','她前一年在这里工作过。',['high'],'高频词表','prior','','');
W('priority','/praɪˈɒrəti/','n.','优先事项','what needs attention first','Safety is the top priority of the project.','安全是该项目的头等大事。',['write'],'考纲核心词','','','give priority to');
W('propose','/prəˈpəʊz/','v.','提议，求婚','put forward for consideration','He proposed a new plan to cut costs.','他提出了一个削减成本的新方案。',['write'],'考纲核心词','suggest','','');
W('pursue','/pəˈsjuː/','v.','追求，从事','follow in order to achieve','She decided to pursue a career in medicine.','她决定从事医学事业。',['write'],'考纲核心词','chase','','');
W('relevant','/ˈreləvənt/','adj.','相关的，切题的','connected to the subject','Please include all relevant experience in your CV.','请在简历中写上所有相关经历。',['write','read'],'考纲核心词','related','','be relevant to');
W('reluctant','/rɪˈlʌktənt/','adj.','不情愿的，勉强的','unwilling','She was reluctant to admit her mistake.','她不太愿意承认错误。',['listen','high'],'高频词表','unwilling','re-(回)+luct(挣扎)→不断往回缩','be reluctant to do');
W('reveal','/rɪˈviːl/','v.','揭示，显示','make known','The survey reveals what students really think.','这项调查揭示了学生的真实想法。',['read'],'考纲核心词','disclose','','');
W('significant','/sɪɡˈnɪfɪkənt/','adj.','重要的，显著的','large enough to matter','There has been a significant improvement in air quality.','空气质量已有显著改善。',['read','high'],'高频词表','considerable','sign(标记)+-ficant→值得标记的','play a significant role');
W('specific','/spəˈsɪfɪk/','adj.','具体的，特定的','clear and exact','The report gives specific examples of waste.','报告给出了浪费的具体例子。',['read'],'考纲核心词','particular','','');
W('strengthen','/ˈstreŋθn/','v.','加强，增强','make stronger','The city plans to strengthen flood defenses.','该市计划加强防洪设施。',['write'],'考纲核心词','enhance','','');
W('submit','/səbˈmɪt/','v.','提交，呈递','present for consideration','Please submit your application before Monday.','请在周一前提交申请。',['write','listen'],'考纲核心词','present','','');
W('substantial','/səbˈstænʃl/','adj.','大量的，坚固的','large in amount','The project received substantial government funding.','该项目获得了政府的大量资助。',['read'],'考纲核心词','considerable','','');
W('summarize','/ˈsʌməraɪz/','v.','总结，概括','give a brief statement','Please summarize the main points of the article.','请概括这篇文章的要点。',['write'],'考纲核心词','','','');
W('vary','/ˈveəri/','v.','变化，不同','differ from each other','Prices vary from shop to shop.','各家商店的价格各不相同。',['read'],'考纲核心词','differ','','vary from ... to ...');
W('thesis','/ˈθiːsɪs/','n.','论文，论点','a long essay','He is writing his graduation thesis on AI ethics.','他正在撰写关于AI伦理的毕业论文。',['write'],'考纲核心词','','','');
/* ---------- 写作衔接与论证类 ---------- */
W('emphasis','/ˈemfəsɪs/','n.','强调，重点','special importance','The school puts great emphasis on reading.','该校非常重视阅读。',['write'],'考纲核心词','','','place emphasis on');
W('furthermore','/ˌfɜːðəˈmɔː/','adv.','此外，而且','in addition','The plan is costly; furthermore, it is hard to carry out.','该计划成本高，而且难以执行。',['write'],'高频词表','besides','','');
W('moreover','/mɔːˈrəʊvə/','adv.','而且，此外','as well as what has been said','The food is fresh; moreover, the price is low.','食物新鲜，而且价格低。',['write'],'高频词表','furthermore','','');
W('nevertheless','/ˌnevəðəˈles/','adv.','然而，不过','in spite of that','The task was hard; nevertheless, they finished it on time.','任务艰难，但他们仍按时完成了。',['write'],'考纲核心词','however','','');
W('obvious','/ˈɒbviəs/','adj.','明显的','easy to see or understand','It is obvious that she enjoys teaching.','很明显她热爱教学。',['write'],'高频词表','apparent','','');
W('persuasive','/pəˈsweɪsɪv/','adj.','有说服力的','good at convincing people','He made a persuasive speech at the meeting.','他在会上做了很有说服力的发言。',['write'],'考纲核心词','convincing','','');
W('genuine','/ˈdʒenjuɪn/','adj.','真诚的，真正的','real and sincere','The letter shows her genuine concern for students.','信中体现出她对学生真诚的关怀。',['write'],'考纲核心词','sincere','','');
W('tendency','/ˈtendənsi/','n.','倾向，趋势','a general direction','There is a growing tendency to shop online.','网上购物的趋势日益增强。',['write'],'考纲核心词','trend','','');
/* ---------- 听力场景类（校园 / 日常） ---------- */
W('agenda','/əˈdʒendə/','n.','议程，日程表','a list of matters to discuss','The agenda includes three items for today\'s meeting.','今天会议的议程包括三项。',['listen'],'考纲核心词','','','');
W('appointment','/əˈpɔɪntmənt/','n.','预约，约会','an arranged meeting','I have a dental appointment at three o\'clock.','我约了三点看牙。',['listen'],'考纲核心词','','','make an appointment');
W('assignment','/əˈsaɪnmənt/','n.','作业，任务','a task given to someone','The assignment is due next Friday.','作业下周五截止。',['listen'],'考纲核心词','task','','');
W('apologize','/əˈpɒlədʒaɪz/','v.','道歉','express regret','He apologized for being late again.','他为再次迟到道歉。',['listen'],'考纲核心词','','','apologize for');
W('campus','/ˈkæmpəs/','n.','校园','university grounds','The new library is in the north of the campus.','新图书馆在校园北部。',['listen'],'考纲核心词','','','on campus');
W('certificate','/səˈtɪfɪkət/','n.','证书，证明','an official document','She received a certificate after the training course.','培训结束后她获得了证书。',['high','listen'],'高频词表','','','');
W('commute','/kəˈmjuːt/','v.','（长距离）通勤','travel to work daily','He commutes between the two cities every week.','他每周在两座城市之间通勤。',['listen'],'考纲核心词','','','');
W('deadline','/ˈdedlaɪn/','n.','截止期限','the latest time to finish','The deadline for applications is the 18th.','申请截止日期是18日。',['listen'],'考纲核心词','','','meet the deadline');
W('delay','/dɪˈleɪ/','v.','延误，推迟','make late','The flight was delayed by two hours.','航班延误了两小时。',['listen'],'考纲核心词','postpone','','');
W('emergency','/ɪˈmɜːdʒənsi/','n.','紧急情况','a sudden serious event','In an emergency, call this number first.','紧急情况下先拨打这个号码。',['listen'],'考纲核心词','','','');
W('entertainment','/ˌentəˈteɪnmənt/','n.','娱乐，消遣','shows and activities','The city offers rich entertainment for visitors.','该市为游客提供丰富的娱乐活动。',['listen'],'考纲核心词','','','');
W('facility','/fəˈsɪləti/','n.','设施，设备','a building or service','The sports facility is open to all students.','体育设施向所有学生开放。',['listen'],'考纲核心词','','','');
W('luggage','/ˈlʌɡɪdʒ/','n.','行李','bags for traveling','Passengers may carry one piece of luggage each.','每位乘客可携带一件行李。',['listen'],'考纲核心词','','','');
W('reservation','/ˌrezəˈveɪʃn/','n.','预订，预约','an arranged booking','I would like to make a reservation for two nights.','我想预订两晚。',['listen'],'考纲核心词','','','make a reservation');
W('schedule','/ˈʃedjuːl/','n.','时间表 v. 安排','a plan of activities','The train leaves ahead of schedule today.','今天的火车提前发车。',['listen'],'高频词表','','','on schedule');
W('scholarship','/ˈskɒləʃɪp/','n.','奖学金','money for study','She won a scholarship to study in the UK.','她获得了赴英留学的奖学金。',['listen'],'考纲核心词','','','');
W('seminar','/ˈsemɪnɑː/','n.','研讨课，研讨会','a small class for discussion','The seminar meets every Thursday afternoon.','研讨课每周四下午进行。',['listen'],'考纲核心词','','','');
W('substitute','/ˈsʌbstɪtjuːt/','v.','替代 n. 替代品','put in place of another','You can substitute honey for sugar in this recipe.','这个食谱里可用蜂蜜代替糖。',['read'],'考纲核心词','replace','sub-(下)+stitute(站)→站在下面候补','substitute A for B');
W('terminal','/ˈtɜːmɪnl/','n.','终端；航站楼','an airport building or end point','Check in at Terminal 2 for this flight.','本次航班请在2号航站楼办理登机。',['listen'],'考纲核心词','','','');
/* ---------- 翻译主题类（文化 / 经济） ---------- */
W('ancient','/ˈeɪnʃənt/','adj.','古代的，古老的','very old','Xi\'an is famous for its ancient city walls.','西安以古城墙闻名。',['trans'],'考纲核心词','old','','');
W('architecture','/ˈɑːkɪtektʃə/','n.','建筑学；建筑风格','the art of building','Traditional Chinese architecture values balance.','中国传统建筑讲究平衡。',['trans'],'考纲核心词','','','');
W('belief','/bɪˈliːf/','n.','信念，信仰','a strong idea held true','The custom reflects ancient beliefs about nature.','这一习俗反映了古人对自然的信仰。',['trans'],'考纲核心词','faith','','');
W('ceremony','/ˈserəməni/','n.','典礼，仪式','a formal event','The tea ceremony has a history of centuries.','茶道已有数百年历史。',['trans'],'考纲核心词','','','');
W('civilization','/ˌsɪvəlaɪˈzeɪʃn/','n.','文明','human society and culture','The river nurtured one of the oldest civilizations.','这条河孕育了最古老的文明之一。',['trans'],'考纲核心词','','','');
W('custom','/ˈkʌstəm/','n.','习俗，惯例','a traditional practice','It is a local custom to exchange gifts at the festival.','节日期间互赠礼物是当地习俗。',['trans'],'考纲核心词','tradition','','');
W('festival','/ˈfestɪvl/','n.','节日，节庆','a day of celebration','The Spring Festival is the most important holiday in China.','春节是中国最重要的节日。',['trans'],'考纲核心词','','','');
W('heritage','/ˈherɪtɪdʒ/','n.','遗产，传统','things passed from the past','Protecting cultural heritage matters to every citizen.','保护文化遗产与每个公民息息相关。',['trans'],'考纲核心词','','','');
W('historical','/hɪˈstɒrɪkl/','adj.','历史的，历史上的','about past events','The novel is based on a historical event.','这部小说取材于一段历史事件。',['trans'],'考纲核心词','','','');
W('import','/ˈɪmpɔːt/','v.','进口 n. 进口','bring in from abroad','The country imports most of its oil.','该国石油大部分依赖进口。',['trans'],'考纲核心词','','','');
W('export','/ˈekspɔːt/','v.','出口 n. 出口','send to another country','China exports large numbers of electric cars.','中国出口大量电动汽车。',['trans'],'考纲核心词','','','');
W('economy','/ɪˈkɒnəmi/','n.','经济','a country\'s money system','The local economy depends heavily on tourism.','当地经济高度依赖旅游业。',['trans'],'考纲核心词','','','');
W('industry','/ˈɪndəstri/','n.','工业，行业','production of goods','The service industry grows fastest in this city.','该市服务业增长最快。',['trans'],'考纲核心词','','','');
W('tradition','/trəˈdɪʃn/','n.','传统','long-established customs','The family keeps the tradition of making dumplings together.','这个家庭保留了一起包饺子的传统。',['trans'],'考纲核心词','custom','','');
W('merchant','/ˈmɜːtʃənt/','n.','商人','a person who trades','Silk Road merchants traded tea and silk.','丝绸之路上的商人交易茶叶和丝绸。',['trans'],'考纲核心词','trader','','');
