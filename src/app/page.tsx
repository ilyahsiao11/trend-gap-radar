export default function Home() {
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-semibold">TrendGap Radar</h1>
      <a className="mt-4 inline-block underline" href="/api/radar">
        查看热点与内容缺口数据
      </a>
    </main>
  );
}
