export function ErrorSparkline({
  buckets,
  label,
}: {
  buckets: Array<{ start: Date; count: number }>;
  label?: string;
}) {
  const width = 240;
  const height = 44;
  const pad = 4;
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const count = buckets.length;
  const points = buckets.map((bucket, index) => {
    const x = count <= 1 ? 0 : (index / (count - 1)) * width;
    const y = height - pad - (bucket.count / max) * (height - pad * 2);
    return { x, y, count: bucket.count };
  });
  const line = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = `0,${height} ${line} ${width},${height}`;
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const busiest = buckets.reduce(
    (best, bucket) => (bucket.count > best.count ? bucket : best),
    buckets[0] ?? { start: new Date(), count: 0 },
  );
  const description =
    label ??
    `${total} recorded occurrence${total === 1 ? "" : "s"} over the last ${count} hours, busiest hour ${busiest.count}.`;

  return (
    <div className="min-w-0" data-testid="admin-error-sparkline">
      <svg
        role="img"
        aria-label={description}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="h-11 w-full max-w-[420px] text-accent"
      >
        <line
          x1="0"
          y1={height - pad}
          x2={width}
          y2={height - pad}
          className="stroke-border"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <polygon points={area} fill="currentColor" opacity="0.12" />
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <p className="sr-only">{description}</p>
      <div className="mt-1 flex items-center justify-between gap-3 text-[11px] tabular-nums text-text-muted">
        <span>{buckets[0] ? `${buckets[0].start.getHours() % 24}:00` : "24h ago"}</span>
        <span>last 24 h</span>
      </div>
    </div>
  );
}
