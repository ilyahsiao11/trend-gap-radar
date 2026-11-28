import { useEffect, useRef, useState } from "react";

export function useNearbyTopics(ids: readonly string[]) {
  const list = useRef<HTMLDivElement>(null);
  const [nearby, setNearby] = useState<ReadonlySet<string>>(() => new Set());
  const signature = JSON.stringify(ids);

  useEffect(() => {
    function remember(ids: readonly string[]) {
      setNearby(current => ids.some(id => !current.has(id)) ? new Set([...current, ...ids]) : current);
    }
    if (typeof IntersectionObserver !== "function") {
      remember(JSON.parse(signature) as string[]);
      return;
    }
    const observer = new IntersectionObserver(changes => {
      const ids = changes.flatMap(({ isIntersecting, target }) => {
        const id = target.getAttribute("data-topic-id");
        if (!isIntersecting || id === null) return [];
        observer.unobserve(target);
        return [id];
      });
      if (ids.length) remember(ids);
    }, { rootMargin: "400px 0px" });
    for (const element of list.current?.querySelectorAll("[data-topic-id]") ?? []) observer.observe(element);
    return () => observer.disconnect();
  }, [signature]);

  return { list, nearby };
}
