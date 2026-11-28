import type { Region, SourceId } from "../lib/types";

interface SourceConfig {
  id: SourceId;
  name: string;
  region: Region;
  color: string;
  type: "api" | "rss" | "api-rss";
  interactions: { points: boolean; comments: boolean };
  board?: true;
  itemLimit?: number;
  defaultEnabled: boolean;
  endpoints: readonly string[];
}

export const subreddits = [
  "SideProject", "Entrepreneur", "artificial", "productivity", "explainlikeimfive",
] as const;

const votesAndComments = { points: true, comments: true } as const;
const commentsOnly = { points: false, comments: true } as const;
const noInteractions = { points: false, comments: false } as const;

export const sources = {
  hackernews: {
    id: "hackernews", name: "Hacker News", region: "overseas", color: "#FF6600",
    type: "api", interactions: votesAndComments, defaultEnabled: true,
    endpoints: [
      "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=40",
      "https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&hitsPerPage=25",
    ],
  },
  reddit: {
    id: "reddit", name: "Reddit", region: "overseas", color: "#FF4500",
    type: "api-rss", interactions: votesAndComments, defaultEnabled: true,
    endpoints: subreddits.map((name) => `https://www.reddit.com/r/${name}/hot`),
  },
  producthunt: {
    id: "producthunt", name: "Product Hunt", region: "overseas", color: "#DA552F",
    type: "rss", interactions: noInteractions, defaultEnabled: true, endpoints: ["https://www.producthunt.com/feed"],
  },
  devto: {
    id: "devto", name: "Dev.to", region: "overseas", color: "#3B49DF",
    type: "api", interactions: votesAndComments, defaultEnabled: true, endpoints: ["https://dev.to/api/articles?top=1"],
  },
  lobsters: {
    id: "lobsters", name: "Lobsters", region: "overseas", color: "#A23846",
    type: "api", interactions: votesAndComments, defaultEnabled: true, itemLimit: 35,
    endpoints: ["https://lobste.rs/hottest.json", "https://lobste.rs/page/2.json"],
  },
  huggingface: {
    id: "huggingface", name: "HF Papers", region: "overseas", color: "#A97714",
    type: "api", interactions: votesAndComments, defaultEnabled: true, itemLimit: 30,
    endpoints: ["https://huggingface.co/api/daily_papers"],
  },
  arstechnica: {
    id: "arstechnica", name: "Ars Technica", region: "overseas", color: "#A16A3D",
    type: "rss", interactions: noInteractions, defaultEnabled: true, itemLimit: 30,
    endpoints: ["https://feeds.arstechnica.com/arstechnica/index"],
  },
  techcrunch: {
    id: "techcrunch", name: "TechCrunch", region: "overseas", color: "#328468",
    type: "rss", interactions: noInteractions, defaultEnabled: true, itemLimit: 30,
    endpoints: ["https://techcrunch.com/feed/"],
  },
  v2ex: {
    id: "v2ex", name: "V2EX", region: "cn", color: "#526F84",
    type: "api", interactions: commentsOnly, defaultEnabled: true,
    endpoints: [
      "https://www.v2ex.com/api/topics/hot.json",
      "https://www.v2ex.com/api/topics/latest.json",
    ],
  },
  sspai: {
    id: "sspai", name: "少数派", region: "cn", color: "#D71A1B",
    type: "rss", interactions: noInteractions, defaultEnabled: true, endpoints: ["https://sspai.com/feed"],
  },
  douyin: {
    id: "douyin", name: "抖音热榜", region: "cn", color: "#A65169",
    type: "api", interactions: noInteractions, board: true, defaultEnabled: true, itemLimit: 30,
    endpoints: ["https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/"],
  },
  zhihu: {
    id: "zhihu", name: "知乎热榜", region: "cn", color: "#347BCE",
    type: "api", interactions: commentsOnly, board: true, defaultEnabled: true, itemLimit: 30,
    endpoints: ["https://api.zhihu.com/topstory/hot-lists/total?limit=30"],
  },
  bilibili: {
    id: "bilibili", name: "B站热门", region: "cn", color: "#C66791",
    type: "api", interactions: votesAndComments, board: true, defaultEnabled: true, itemLimit: 35,
    endpoints: ["https://api.bilibili.com/x/web-interface/popular?ps=35&pn=1"],
  },
  juejin: {
    id: "juejin", name: "稀土掘金", region: "cn", color: "#686ECD",
    type: "api", interactions: votesAndComments, board: true, defaultEnabled: true, itemLimit: 30,
    endpoints: ["https://api.juejin.cn/content_api/v1/content/article_rank?category_id=1&type=hot"],
  },
  baidu: {
    id: "baidu", name: "百度热搜", region: "cn", color: "#4B53B9",
    type: "api", interactions: noInteractions, board: true, defaultEnabled: true, itemLimit: 30,
    endpoints: ["https://top.baidu.com/api/board?platform=wise&tab=realtime"],
  },
  ithome: {
    id: "ithome", name: "IT之家", region: "cn", color: "#B34436",
    type: "rss", interactions: noInteractions, defaultEnabled: true, itemLimit: 30, endpoints: ["https://www.ithome.com/rss/"],
  },
} satisfies Record<SourceId, SourceConfig>;

export type BoardSource = Extract<(typeof sources)[SourceId], { board: true }>["id"];

export function isBoardSource(source: SourceId): source is BoardSource {
  return "board" in sources[source];
}
