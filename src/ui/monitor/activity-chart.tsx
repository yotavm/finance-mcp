export function ActivityChart({
  hours,
}: {
  hours: { hour: number; count: number }[];
}) {
  const endHour = Math.floor(Date.now() / 3_600_000);
  const bins = Array.from({ length: 25 }, (_, index) => {
    const hour = endHour - 24 + index;
    return {
      hour,
      count: Number(hours.find((item) => item.hour === hour)?.count ?? 0),
    };
  });
  const maximum = Math.max(1, ...bins.map((bin) => bin.count));
  return (
    <section>
      <div className="row">
        <h2>Request activity</h2>
        <span className="muted">Hourly · UTC</span>
      </div>
      <div
        className="chart"
        role="img"
        aria-label="Hourly MCP request counts for the last 24 hours"
      >
        {bins.map((bin) => (
          <div
            key={bin.hour}
            className="bar"
            style={{ height: Math.max(2, (bin.count / maximum) * 100) + '%' }}
            title={`${new Date(bin.hour * 3_600_000).toISOString().slice(11, 16)} UTC: ${bin.count} requests`}
          />
        ))}
      </div>
      <div className="ticks">
        <span>24 hours ago</span>
        <span>Now</span>
      </div>
    </section>
  );
}
