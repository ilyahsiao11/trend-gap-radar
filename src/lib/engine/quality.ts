import type { LowSignalReason, SourceItem, TopicCluster } from "../types";
import { categorizeKeywords, extractKeywords } from "./keywords";

export const lowSignalReasonLabels: Record<LowSignalReason, string> = {
  gossip: "娱乐八卦",
  giveaway: "抽奖营销",
  clickbait: "标题党",
  promo: "广告引流",
  fluff: "灌水闲聊",
};

const gossip = /恋情|官宣(?:结婚|分手|领证|复合)|离婚|热搜爆|红毯|塌房|狗仔|网红(?:互撕|开撕)|饭圈(?:互撕|大战|控评|打榜)|粉丝(?:互撕|掐架|控评|打投|应援)|(?:综艺|真人秀).{0,18}(?:剧透|今晚|预告|嘉宾)|\b(?:celebrity gossip|celebrity breakup|dating rumors?|red carpet looks?)\b/iu;
const gossipContext = /(?:明星|艺人|爱豆|偶像|演员|网红|饭圈|综艺|粉丝).{0,24}(?:生图|剧透|互撕|嗑糖|绯闻)|(?:生图|剧透|互撕|嗑糖|绯闻).{0,24}(?:明星|艺人|爱豆|偶像|演员|网红|饭圈|综艺|粉丝)/u;
const entertainmentTag = /^(?:娱乐|娱乐八卦|明星|明星八卦|综艺|饭圈|celebrity|gossip|fandom)$/iu;
const taggedGossip = /生图|剧透|互撕|嗑糖|绯闻|吃瓜|应援/u;
const celebritySighting = /(?:现身|偶遇).{1,18}演唱会|娱乐圈.{0,16}(?:在看|齐聚).{0,18}演唱会/u;
const relationshipRumor = /(?:网传|传闻|曝出).{0,20}(?:明星|艺人|爱豆|偶像|演员|网红|运动员|歌手).{0,32}(?:结婚|领证|隐婚|复合|分手)/u;
const petPhotoThread = /\b(?:dev pet corner|show us your pets)\b/iu;
const entertainmentClipTag = /^(?:mad[·・/]amv|影视剪辑)$/iu;
const fanClip = /翻唱.{0,24}《[^》]+》|AI\s*MV\s*大赛|AI全民制作人/iu;
const sensationalClip = /每天一遍.{0,10}(?:防止|治好|告别)(?:抑郁|焦虑).{0,10}9{2,}(?:\.\d+)?\s*%/u;
const promotionalTag = /^(?:推广|广告)$/u;
const rechargeSeller = /(?:我们?|本人)(?:自己)?(?:是)?(?:做|提供|经营).{0,8}代充/u;

const solicitation = /抽(?:一|[1-9]\d*)台|(?:转发|关注|点赞|评论).{0,8}抽奖|抽奖.{0,16}(?:转发|关注|点赞|评论)|福利抽奖|评论区抽|抽(?:奖|个奖)送|(?:求|跪求)(?:点赞|三连|互赞)|(?:三连|点赞)\s*[+加]\s*关注|一键三连.{0,8}(?:领|送|抽)|\b(?:retweet to (?:enter|win)|like and (?:share|subscribe) to (?:enter|win)|giveaway entry|like for like)\b/iu;
const water = /^(?:[\s【[(#]|纯|日常|例行|今[天日](?:又)?|来|上班|随便|发个)*(?:每日打卡|打卡第[\d零一二三四五六七八九十]+天|水(?:一|个)[帖贴]|灌水|摸鱼(?:打卡|水[帖贴]|了)?|求安慰|闲聊几句)(?=$|[\s。！!？?，,：:【】\]])|^(?:just chatting|daily check-in|off-topic rambling|just a random thought)\b/iu;
const advertisement = /领(?:优惠)?券\s*(?:立减|满减|下单)|扫码(?:加(?:群|微)|进群|入群).{0,12}(?:领|拿|领取)|(?:扫码|进群)(?:立即|免费)?领(?:券|资料)|薅羊毛攻略|限时免费领|(?:专属|无门槛)优惠券.{0,16}(?:返利|下单|抢购)|(?:限时福利|限时秒杀|全网最低|内部优惠|惊爆价|今日特价|闭眼入).{0,36}(?:下单|购买|进群|扫码|领券|抢购|返现)|(?:下单|购买|进群|扫码|领券|抢购).{0,24}(?:限时福利|限时秒杀|全网最低|内部优惠|惊爆价|今日特价)|^[【\[](?:推广|广告)[】\]]|\b(?:promo[- ]codes?|affiliate[- ]deals?|buy now with code)\b/iu;
const clickbait = /^(?:[\s【[(#“「『]*)(?:震惊(?=\s*[:!？！。]|$)|看完我傻了|看了就知道)|不转不是|99\s*%\s*的?人(?:都)?不知道|(?:真的|直接|全网|看得)?看哭了|一夜暴富|\b(?:you\s+(?:won['’]t|will not)\s+believe|doctors\s+hate\s+this|one\s+weird\s+trick)\b/iu;
const wealthHype = /(?:凭|靠|教你|让你|用).{0,12}一夜暴富|一夜暴富.{0,10}(?:秘诀|攻略)|\b(?:get rich (?:quick|overnight)|make money overnight)\b/iu;

const emptyHeadline = /^(?:进来看看|来看一眼|随便聊聊|看完我傻了|震惊|绝了|太绝了|今天发生了什么|看了就知道|有点东西|what do you think|you won't believe this)[\s。！!？?…]*$/iu;

// Strong evidence can override a distracting headline or a call to action.
const substantive = /基准测试|性能实测|对照实验|可复现|复现步骤|实测数据|量化分析|统计分析|实证研究|数据分析|原理解析|失效机理|作用机制|技术选型|行业(?:分析|研究|趋势|报告|观察)|产业链|供应链|财报|股东大会|降息|加息|央行|证监会|流动性|劳动仲裁|裁判文书|法院判决|法律分析|媒体伦理|公共安全|应急(?:管理|响应|预案|救援)|反诈|诈骗|中毒|火灾|踩踏|地震|暴雨|洪涝|防汛|交通事故|食品安全|网络安全|数据泄露|漏洞(?:披露|利用|修复)|安全召回|科研项目|医学研究|临床试验|论文(?:研究|发表|解读)|\b(?:benchmarks?|reproducible|case study|earnings report|stock market|public safety|fire safety|road safety|emergency response|security advisory|data breach|supply chain|market analysis|controlled trial|scientific research)\b/iu;
const technicalDepth = /(?:算法|性能|功耗|源码|架构|漏洞).{0,8}(?:原理|解析|复盘|评测|对比|测评|分析)|(?:解析|拆解|比较|解读|研究|实现|调优|排查).{0,12}(?:算法|性能|功耗|源码|架构|漏洞)|(?:编写|实现|重构|部署).{0,10}(?:代码|脚本|组件|驱动|协议)|\b(?:rust|python|typescript|sql|javascript)\b.{0,12}(?:实现|编译|调试|优化|工程)|\b(?:performance analysis|technical deep dive|source code review|security analysis)\b/iu;
const publicInterest = /应急通报|事故调查|消防通报|灾情通报|安全隐患|公共卫生|校园安全|食品召回|药品召回|(?:政策|法规|监管|法案)(?:解读|征求意见|草案|修订|实施|措施|改革|调整|影响|发布)|(?:解读|落实|调整|公布|制定|修订|废止).{0,14}(?:政策|法规|条例|法案)|\b(?:public health|consumer protection|policy analysis|regulatory (?:change|investigation)|safety recall|civil protection|legislative reform)\b/iu;

// Brand names can be prizes. Generic marketing terms and channels also do not by themselves establish a subject.
const weakSubjects = new Set(["营销", "marketing", "sales", "上市", "市值", "降价", "涨价", "消费", "收入", "二手", "电商", "零售", "黄金", "游戏", "api"]);
const specialistPhrase = /传感器|电路设计|激光雷达|示波器|微控制器|芯片良率|摩擦系数|材料力学|劳动法|社会保障|消防疏散|建筑结构|\b(?:microcontrollers?|lidar|semiconductors?|electrical engineering|optical sensors?|circuit design)\b/iu;
const specificTag = /^(?:人工智能|开源|开发技术|网络安全|公共安全|财经|科学|科学科普|hardware|opensource|machine learning|cybersecurity|economics|finance|engineering|physics|rust|python|typescript)$/iu;
const contribution = /发布|实现|重构|运行时|任务队列|源码|驱动|协议|解析|教程|测评|验证|维护|故障|调查|排查|预警|github.{0,12}(?:仓库|开源)|\b(?:release[sd]?|implement(?:ed|ation)?|runtime|benchmark|architecture|protocol|tutorial|investigat(?:e|ed|ion)|github repository)\b/iu;
const prizeContext = /抽奖|抽取|抽一台|奖品|中奖|送出|赠送|福利|领券|下单|扫码|限时免费领|进群.{0,12}(?:领|拿)|\b(?:giveaway|prizes?|entry|retweet|win|buy now|promo[- ]codes?|affiliate[- ]deals?)\b/iu;
const offeredAsset = /(?:(?:限时|免费|扫码|进群).{0,8}(?:领|拿|下载)).{0,28}(?:资料|教程|课程|报告|书籍)|(?:资料|教程|课程)(?:包|合集)\s*$/iu;

function normalize(text: string) {
  return text.normalize("NFKC").replace(/https?:\/\/\S+/giu, " ").replace(/\s+/gu, " ").trim();
}

function matchNoise(text: string, entertainment: boolean): LowSignalReason | undefined {
  if (solicitation.test(text)) return "giveaway";
  if (advertisement.test(text)) return "promo";
  if (gossip.test(text) || gossipContext.test(text) || celebritySighting.test(text) || relationshipRumor.test(text)
    || (entertainment && taggedGossip.test(text))) return "gossip";
  if (clickbait.test(text)) return "clickbait";
  if (water.test(text)) return "fluff";
}

function hasSpecialistSubject(text: string) {
  return specialistPhrase.test(text) || categorizeKeywords(extractKeywords(text).filter(term => !weakSubjects.has(term))) !== "general";
}

function hasIndependentContribution(text: string) {
  return text.split(/[。!！?？,，;；|]|\.(?=\s|$)/u).some(clause => {
    if (offeredAsset.test(clause) || wealthHype.test(clause)) return false;
    return substantive.test(clause) || technicalDepth.test(clause)
      || (contribution.test(clause) && !prizeContext.test(clause) && hasSpecialistSubject(clause));
  });
}

type QualityItem = Pick<SourceItem, "title" | "description" | "tags">;
type QualityTopic = Pick<TopicCluster, "primaryItem" | "relatedItems" | "lowSignalReason">;

export function classifyLowSignalItem(item: QualityItem): LowSignalReason | undefined {
  const title = normalize(item.title);
  const description = normalize(item.description.slice(0, 1200));
  const excerpt = description.startsWith(title) ? description.slice(title.length).trim() : description;
  const tags = item.tags.map(normalize);
  const entertainment = tags.some(tag => entertainmentTag.test(tag));
  const entertainmentClip = tags.some(tag => entertainmentClipTag.test(tag));
  const paidRecharge = tags.some(tag => promotionalTag.test(tag)) && title.includes("代充") && rechargeSeller.test(excerpt);
  const casualThread = tags.some(tag => tag.toLowerCase() === "watercooler") && petPhotoThread.test(title);
  const clipReason = entertainmentClip && (sensationalClip.test(title) ? "clickbait" : fanClip.test(title) ? "fluff" : undefined);
  const reason = (emptyHeadline.test(title) ? matchNoise(excerpt, entertainment) : undefined) ?? matchNoise(title, entertainment)
    ?? (paidRecharge ? "promo" : clipReason || (casualThread ? "fluff" : undefined));
  const evidence = [title, excerpt];
  if (!reason || evidence.some(text => publicInterest.test(text))) return undefined;

  // An AI tool used to make a clip is distinct from a technical explanation of that tool.
  if (reason === "giveaway" || reason === "promo" || reason === clipReason || (reason === "clickbait" && evidence.some(text => wealthHype.test(text)))) {
    return evidence.some(hasIndependentContribution) ? undefined : reason;
  }

  return evidence.some(text => substantive.test(text) || technicalDepth.test(text) || hasSpecialistSubject(text))
    || tags.some(tag => specificTag.test(tag)) ? undefined : reason;
}

export function isLowSignalItem(item: QualityItem) {
  return classifyLowSignalItem(item) !== undefined;
}

function classifyLowSignalTopic(topic: QualityTopic): LowSignalReason | undefined {
  // Keep cross-source clusters if at least one discussion brings substantive context.
  const primaryReason = classifyLowSignalItem(topic.primaryItem);
  return primaryReason && topic.relatedItems.every(isLowSignalItem) ? primaryReason : undefined;
}

export function getLowSignalReason(topic: QualityTopic) {
  return topic.lowSignalReason ?? classifyLowSignalTopic(topic);
}

export function isLowSignalTopic(topic: QualityTopic) {
  return getLowSignalReason(topic) !== undefined;
}

export function restoreTopicQuality(topic: TopicCluster): TopicCluster {
  const lowSignalReason = classifyLowSignalTopic(topic);
  if (!lowSignalReason) {
    if (topic.lowSignal === undefined && topic.lowSignalReason === undefined) return topic;
    const { lowSignal: _, lowSignalReason: __, ...rest } = topic;
    return rest;
  }
  return topic.lowSignal && topic.lowSignalReason === lowSignalReason ? topic : { ...topic, lowSignal: true, lowSignalReason };
}
