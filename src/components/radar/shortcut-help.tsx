"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import "./shortcut-help.css";

const groups = [
  { title: "精选与飙升榜", rows: [
    ["j / k", "选中下一条 / 上一条"],
    ["Enter", "打开选中话题的详情"],
    ["s", "收藏或取消收藏选中话题"],
    ["c", "复制选中话题的 Markdown 简报"],
    ["o", "在新标签页打开选中话题的原帖"],
  ] },
  { title: "详情抽屉内", rows: [
    ["[ / ]", "上一条 / 下一条"],
    ["s", "收藏或取消收藏当前话题"],
    ["c", "复制当前简报，含已保存的状态与备注"],
    ["o", "在新标签页打开当前话题的原帖"],
  ] },
  { title: "全站", rows: [
    ["/", "聚焦搜索，选题库内搜索收藏"],
    ["1–4", "切换精选、飙升榜、缺口日报、选题库"],
    ["r", "手动刷新信源"],
    ["Esc", "关闭弹窗或退出搜索焦点"],
    ["?", "打开快捷键速查"],
  ] },
] as const;

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={dialog} className="shortcut-help" aria-labelledby="shortcut-help-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="shortcut-help-content">
      <header><h2 id="shortcut-help-title">快捷键速查</h2>
        <button type="button" className="icon-control" aria-label="关闭快捷键速查" onClick={onClose}><X size={16} /></button>
      </header>
      {groups.map(group => <section key={group.title}>
        <h3>{group.title}</h3>
        <dl>{group.rows.map(([keys, action]) => <div key={keys}>
          <dt><kbd>{keys}</kbd></dt><dd>{action}</dd>
        </div>)}</dl>
      </section>)}
    </div>
  </dialog>;
}
