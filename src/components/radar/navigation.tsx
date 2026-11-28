"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Activity, ArrowUpRight, Bookmark, Check, CircleHelp, FileText, Menu, Monitor, Moon, RefreshCw, Rows3, Sun, X } from "lucide-react";
import { sources } from "@/config/sources";
import { describeHealth } from "@/lib/client/source-health";
import { shortcutViews } from "@/lib/client/shortcuts";
import { matchesSourcePreset, sourcesForPreset, toggleSoloSource } from "@/lib/client/source-presets";
import { tabLink } from "@/lib/client/tabs";
import { readTheme, THEME_KEY, type Theme } from "@/lib/client/theme";
import { useBilingualPreference } from "@/lib/client/translations";
import type { RadarSnapshot } from "@/lib/radar";
import type { SourceId } from "@/lib/types";

export const views = {
  feed: { label: "精选", icon: Rows3 }, ranking: { label: "飙升榜", icon: Activity },
  digest: { label: "缺口日报", icon: FileText }, library: { label: "选题库", icon: Bookmark },
} as const;
export type View = keyof typeof views;

export function Brand() {
  return <span className="brand"><svg viewBox="0 0 36 36" aria-hidden="true" fill="none">
    <rect x="1" y="1" width="34" height="34" rx="9" fill="currentColor"/>
    <g stroke="var(--brand-ink)" strokeWidth="1.6" strokeLinecap="round">
      <path d="M8 23a12 12 0 0 1 19-13M12 23a8 8 0 0 1 12-9M16 23a4 4 0 0 1 6-5"/>
      <path d="m11 26 15-15"/>
    </g><circle cx="26" cy="11" r="2.2" fill="var(--brand-ink)"/>
  </svg><span>TrendGap <strong>Radar</strong></span></span>;
}

const modes = [
  { id: "system", label: "跟随系统", Icon: Monitor },
  { id: "light", label: "浅色", Icon: Sun }, { id: "dark", label: "深色", Icon: Moon },
] as const;

const presets = [
  { label: "全选", ids: sourcesForPreset("all") },
  { label: "海外", ids: sourcesForPreset("overseas") },
  { label: "中文", ids: sourcesForPreset("cn") },
];
const sourceList = Object.values(sources);

interface NavProps {
  view: View; enabled: SourceId[]; data: Pick<RadarSnapshot, "sourceHealth" | "fetchedAt" | "dataMode"> | null;
  busy: boolean; cache: string; local: boolean; syncError: string;
  autoRefresh: boolean; onAutoRefresh: (enabled: boolean) => void;
  onPreset: (ids: SourceId[]) => void; onHelp: () => void;
  savedCount: number; onToggle: (id: SourceId) => void; onView: (view: View) => void; onRefresh: () => void;
}

export function Navigation(props: NavProps) {
  const { data, busy, cache, local, syncError, enabled, savedCount, view, onToggle, onView, onRefresh } = props;
  const sourceSelection = `${enabled.length}/${sourceList.length}`;
  const hasSourceSubset = enabled.length < sourceList.length;
  const bilingual = useBilingualPreference();
  const [theme, setTheme] = useState<Theme>("system");
  const [open, setOpen] = useState(false);
  const [activeTip, setActiveTip] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const sync = () => {
      const next = readTheme();
      document.documentElement.dataset.theme = next;
      setTheme(next);
    };
    sync();
    const listen = (event: StorageEvent) => {
      if (!event.key || event.key === THEME_KEY) sync();
    };
    window.addEventListener("storage", listen);
    return () => window.removeEventListener("storage", listen);
  }, []);
  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    element?.showModal();
    const query = matchMedia("(min-width: 821px)");
    const closeOnDesktop = () => { if (query.matches) setOpen(false); };
    query.addEventListener("change", closeOnDesktop);
    return () => { element?.close(); query.removeEventListener("change", closeOnDesktop); };
  }, [open]);
  function changeTheme(next: Theme) {
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* Continue with the session preference. */ }
  }
  function navigate(next: View) { setOpen(false); onView(next); }
  const lastFetch = data ? new Date(data.fetchedAt) : null;
  const fullStamp = lastFetch?.toLocaleString("zh-CN", { hour12:false, timeZone:"Asia/Shanghai" });
  const stamp = lastFetch?.toLocaleTimeString("zh-CN", {hour:"2-digit", minute:"2-digit", hourCycle:"h23", timeZone:"Asia/Shanghai"}) ?? "—";
  function freshnessLabel() {
    if (busy) return data ? "同步中…" : "抓取中";
    if (local) return "本地快照";
    if (syncError) return "同步失败";
    if (!data) return "待连接";
    if (data.dataMode === "stale") return "历史缓存";
    if (data.dataMode === "offline") return "离线";
    return cache === "hit" ? "缓存命中" : "已更新";
  }
  const sidebar = (mobile: boolean) => <>
    <div className="brand-row"><Brand/>{mobile && <button className="icon-control" aria-label="关闭导航" onClick={()=>setOpen(false)}><X size={18}/></button>}</div>
    <div className="nav-scroll">
    <div className="sync-row">
      <div className="sync-status" role="status">
        <span className="cache-state">{freshnessLabel()}</span>
        <time dateTime={data?.fetchedAt} title={fullStamp && "快照时间 " + fullStamp}>{stamp}</time>
      </div>
      <button className="icon-control" onClick={onRefresh} disabled={busy} aria-label="手动刷新" aria-keyshortcuts={mobile ? undefined : "r"} title="重新抓取所有信源"><RefreshCw size={15} className={busy ? "refreshing" : ""}/></button>
      <button className="auto-refresh" type="button" role="switch" aria-checked={props.autoRefresh}
        title="页面可见时，每 15 分钟自动刷新" onClick={() => props.onAutoRefresh(!props.autoRefresh)}>
        15 分钟自动刷新<span className="auto-track" aria-hidden="true" />
      </button>
    </div>
    <nav className="main-nav" aria-label="主导航">{shortcutViews.map((key, index) => {
      const { icon: Icon, label } = views[key];
      return <a key={key} href={tabLink(key)} aria-current={key === view ? "page" : undefined} aria-keyshortcuts={mobile ? undefined : String(index + 1)} onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();navigate(key);}}>
        <Icon size={18}/><span>{label}</span>{key === "library" && <span className="nav-count">{savedCount}</span>}{key === view && key !== "library" && <ArrowUpRight className="nav-current" size={14}/>}
      </a>;
    })}</nav>
    <section className="sources-panel">
      <div className="sources-heading"><h2>信源监测 <span>{sourceSelection}</span></h2>
        <div className="source-presets" role="group" aria-label="信源地区预设">
          {presets.map(({ label, ids }) => <button type="button" key={label}
            aria-pressed={matchesSourcePreset(enabled, ids)} onClick={() => props.onPreset(ids)}>{label}</button>)}
        </div>
      </div>
      {sourceList.map(source => {
        const health = data?.sourceHealth.find(h=>h.source === source.id);
        const checked = enabled.includes(source.id);
        const solo = enabled.length === 1 && checked;
        const tip = `health-${mobile ? "mobile" : "desktop"}-${source.id}`;
        const inputId = `source-${mobile ? "mobile" : "desktop"}-${source.id}`;
        const dismiss = () => setActiveTip(current => current === tip ? "" : current);
        return <div className="source-row" key={source.id} data-enabled={checked} style={{ "--source-color": source.color } as CSSProperties}
          onPointerEnter={e => { if (e.pointerType !== "touch") setActiveTip(tip); }}
          onPointerLeave={e => { if (!e.currentTarget.contains(document.activeElement)) dismiss(); }}
          onFocus={() => setActiveTip(tip)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) dismiss(); }}
          onKeyDown={e => { if (e.key === "Escape" && activeTip === tip) { e.preventDefault(); dismiss(); } }}>
          <button type="button" className="health-control" aria-label={source.name+" 抓取诊断"} aria-describedby={tip}
            onClick={() => setActiveTip(tip)}><span className={"health-dot "+(health?.status ?? "unknown")} /></button>
          <label className="source-meta" htmlFor={inputId}>
            <span className="source-name">{source.name}</span>
            <span className="source-count">{health?.itemCount ?? "—"}</span>
          </label>
          <button type="button" className="source-solo" data-solo={solo || undefined}
            aria-label={solo ? "恢复全部信源" : `只看${source.name}`} onClick={() => {
              props.onPreset(toggleSoloSource(enabled, source.id));
              dismiss();
              if (mobile) setOpen(false);
            }}>{solo ? "全部" : "只看"}</button>
          <label className="source-switch"><input id={inputId} type="checkbox" checked={checked} onChange={()=>onToggle(source.id)}
            aria-label={source.name+" 信源"} aria-describedby={tip}/>
            <span className="check-box" aria-hidden="true">{checked && <Check size={10} strokeWidth={3}/>}</span>
          </label>
          <span id={tip} role="tooltip" className="source-diagnostic" hidden={activeTip !== tip}>{describeHealth(health)}</span>
        </div>;
      })}
    </section>
    </div>
    {bilingual.setEnabled && <button type="button" role="switch" className="bilingual-control"
      aria-checked={bilingual.enabled} onClick={() => bilingual.setEnabled?.(!bilingual.enabled)}>
      双语对照<span className="auto-track" aria-hidden="true" />
    </button>}
    <div className="theme-footer"><div className="theme-switch" role="group" aria-label="外观">
      {modes.map(({id,label,Icon})=><button key={id} data-mode={id} aria-pressed={id===theme} title={label} onClick={()=>changeTheme(id)}><Icon size={14}/>{id==="system"?"系统":label}</button>)}
    </div>
      <button className="help-trigger" type="button" aria-haspopup="dialog" aria-label="快捷键速查"
        title="快捷键速查 (?)" aria-keyshortcuts="Shift+/" onClick={props.onHelp}><CircleHelp size={16} /></button>
    </div>
  </>;
  return <>
    <aside className="desktop-nav">{sidebar(false)}</aside>
    <div className="mobile-bar">
      <button type="button" className="icon-control mobile-menu-toggle" aria-haspopup="dialog" aria-expanded={open}
        aria-label={hasSourceSubset ? `打开导航菜单，当前已选 ${sourceSelection} 个信源` : "打开导航"}
        onClick={() => setOpen(true)}><Menu size={20} aria-hidden="true" />
        {hasSourceSubset && <span className="mobile-source-count" aria-hidden="true">{sourceSelection}</span>}
      </button>
      <Brand />
      <button type="button" className="icon-control" onClick={onRefresh} disabled={busy} aria-label="手动刷新" aria-keyshortcuts="r">
        <RefreshCw size={16} className={busy ? "refreshing" : ""} />
      </button>
    </div>
    {open && <dialog className="mobile-nav" ref={dialog} aria-label="导航与信源" onCancel={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget && e.clientX >= e.currentTarget.getBoundingClientRect().right)setOpen(false);}}>
      <div className="mobile-nav-body">{sidebar(true)}</div></dialog>}
  </>;
}
