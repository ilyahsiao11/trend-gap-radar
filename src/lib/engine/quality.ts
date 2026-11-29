import type { SourceItem, TopicCluster } from "../types";
import { categorizeKeywords, extractKeywords } from "./keywords";

const gossip = /恋情|官宣(?:结婚|分手|领证|复合)|离婚|热搜爆|红毯|塌房|狗仔|网红(?:互撕|开撕)|饭圈(?:互撕|大战|控评|打榜)|粉丝(?:互撕|掐架|控评|打投|应援)|(?:综艺|真人秀).{0,18}(?:剧透|今晚|预告|嘉宾)|\b(?:celebrity gossip|celebrity breakup|dating rumors?|red carpet looks?)\b/iu;
const gossipContext = /(?:明星|艺人|爱豆|偶像|演员|网红|饭圈|综艺|粉丝).{0,24}(?:生图|剧透|互撕|嗑糖|绯闻)|(?:生图|剧透|互撕|嗑糖|绯闻).{0,24}(?:明星|艺人|爱豆|偶像|演员|网红|饭圈|综艺|粉丝)/u;
const entertainmentTag = /^(?:娱乐|娱乐八卦|明星|明星八卦|综艺|饭圈|celebrity|gossip|fandom)$/iu;
const taggedGossip = /生图|剧透|互撕|嗑糖|绯闻|吃瓜|应援/u;

const solicitation = /抽(?:一|[1-9]\d*)台|(?:转发|关注|点赞|评论).{0,8}抽奖|抽奖.{0,16}(?:转发|关注|点赞|评论)|福利抽奖|评论区抽|抽(?:奖|个奖)送|(?:求|跪求)(?:点赞|三连|互赞)|(?:三连|点赞)\s*[+加]\s*关注|一键三连.{0,8}(?:领|送|抽)|\b(?:retweet to (?:enter|win)|like and (?:share|subscribe) to (?:enter|win)|giveaway entry|like for like)\b/iu;
const water = /^(?:[\s【[(#]|纯|日常|例行|今[天日](?:又)?|来|上班|随便|发个)*(?:每日打卡|打卡第[\d零一二三四五六七八九十]+天|水(?:一|个)[帖贴]|灌水|摸鱼(?:打卡|水[帖贴]|了)?|求安慰)(?=$|[\s。！!？?，,：:【】\]])/u;
const advertisement = /(?:限时福利|限时秒杀|全网最低|内部优惠|惊爆价|进群领券|扫码领券|今日特价|闭眼入).{0,36}(?:下单|购买|进群|扫码|领券|抢购|返现)|(?:下单|购买|进群|扫码|领券|抢购).{0,24}(?:限时福利|限时秒杀|全网最低|内部优惠|惊爆价|今日特价)|^[【\[](?:推广|广告)[】\]]|\b(?:use (?:my|our) promo code|buy now with code)\b/iu;

const emptyHeadline = /^(?:进来看看|来看一眼|随便聊聊|看完我傻了|震惊|绝了|太绝了|今天发生了什么|看了就知道|有点东西|what do you think|you won't believe this)[\s。！!？?…]*$/iu;

// Strong evidence can override a distracting headline or a call to action.
const substantive = /基准测试|性能实测|对照实验|可复现|复现步骤|实测数据|量化分析|统计分析|实证研究|数据分析|原理解析|失效机理|作用机制|技术选型|行业(?:分析|研究|趋势|报告|观察)|产业链|供应链|财报|股东大会|降息|加息|央行|证监会|流动性|劳动仲裁|裁判文书|法院判决|法律分析|媒体伦理|公共安全|应急(?:管理|响应|预案|救援)|反诈|诈骗|中毒|火灾|踩踏|地震|暴雨|洪涝|防汛|交通事故|食品安全|网络安全|数据泄露|漏洞(?:披露|利用|修复)|安全召回|科研项目|医学研究|临床试验|论文(?:研究|发表|解读)|\b(?:benchmarks?|reproducible|case study|earnings report|stock market|public safety|fire safety|road safety|emergency response|security advisory|data breach|supply chain|market analysis|controlled trial|scientific research)\b/iu;
const technicalDepth = /(?:算法|性能|功耗|源码|架构|漏洞).{0,8}(?:原理|解析|复盘|评测|对比|测评|分析)|(?:解析|拆解|比较|解读|研究|实现|调优|排查).{0,12}(?:算法|性能|功耗|源码|架构|漏洞)|(?:编写|实现|重构|部署).{0,10}(?:代码|脚本|组件|驱动|协议)|\b(?:rust|python|typescript|sql|javascript)\b.{0,12}(?:实现|编译|调试|优化|工程)|\b(?:performance analysis|technical deep dive|source code review|security analysis)\b/iu;

// Brand names can be prizes. Generic marketing terms and channels also do not by themselves establish a subject.
const weakSubjects = new Set(["营销", "marketing", "sales", "上市", "市值", "降价", "涨价", "消费", "收入", "二手", "电商", "零售", "黄金", "游戏", "api"]);
const specialistPhrase = /传感器|电路设计|激光雷达|示波器|微控制器|芯片良率|摩擦系数|材料力学|劳动法|社会保障|消防疏散|建筑结构|\b(?:microcontrollers?|lidar|semiconductors?|electrical engineering|optical sensors?|circuit design)\b/iu;
const specificTag = /^(?:人工智能|开源|开发技术|网络安全|公共安全|财经|科学|科学科普|hardware|opensource|machine learning|cybersecurity|economics|finance|engineering|physics|rust|python|typescript)$/iu;
const contribution = /发布|实现|重构|运行时|任务队列|源码|驱动|协议|解析|测评|验证|维护|故障|调查|预警|\b(?:release[sd]?|implement(?:ed|ation)?|runtime|benchmark|architecture|protocol|investigat(?:e|ed|ion))\b/iu;
const prizeContext = /抽奖|抽取|抽一台|奖品|中奖|送出|赠送|福利|领券|下单|扫码|\b(?:giveaway|prizes?|entry|retweet|win|buy now)\b/iu;

function normalize(text: string) {
  return text.normalize("NFKC").replace(/https?:\/\/\S+/giu, " ").replace(/\s+/gu, " ").trim();
}

function isNoise(text: string, entertainment: boolean) {
  return gossip.test(text) || gossipContext.test(text) || (entertainment && taggedGossip.test(text))
    || solicitation.test(text) || water.test(text) || advertisement.test(text);
}

function hasSpecialistSubject(text: string) {
  return specialistPhrase.test(text) || categorizeKeywords(extractKeywords(text).filter(term => !weakSubjects.has(term))) !== "general";
}

function hasIndependentContribution(text: string) {
  return text.split(/[。!！?？,，;；|]|\.(?=\s|$)/u).some(clause =>
    contribution.test(clause) && !prizeContext.test(clause) && hasSpecialistSubject(clause));
}

export function isLowSignalItem(item: Pick<SourceItem, "title" | "description" | "tags">) {
  const title = normalize(item.title);
  const excerpt = normalize(item.description.slice(0, 1200)).replace(title, "").trim();
  const tags = item.tags.map(normalize);
  const entertainment = tags.some(tag => entertainmentTag.test(tag));
  if (!isNoise(title, entertainment) && !(emptyHeadline.test(title) && isNoise(excerpt, entertainment))) return false;

  if ([title, excerpt].some(text => substantive.test(text) || technicalDepth.test(text))) return false;
  const promotion = (text: string) => solicitation.test(text) || advertisement.test(text);
  if (promotion(title) || (emptyHeadline.test(title) && promotion(excerpt))) {
    return !hasIndependentContribution(title) && !hasIndependentContribution(excerpt);
  }

  return !hasSpecialistSubject(title) && !hasSpecialistSubject(excerpt) && !tags.some(tag => specificTag.test(tag));
}

export function isLowSignalTopic(topic: Pick<TopicCluster, "primaryItem" | "relatedItems">) {
  // Keep cross-source clusters if at least one discussion brings substantive context.
  return isLowSignalItem(topic.primaryItem) && topic.relatedItems.every(isLowSignalItem);
}

export function restoreTopicQuality(topic: TopicCluster): TopicCluster {
  if (!isLowSignalTopic(topic)) {
    if (topic.lowSignal === undefined) return topic;
    const { lowSignal: _, ...rest } = topic;
    return rest;
  }
  return topic.lowSignal ? topic : { ...topic, lowSignal: true };
}
