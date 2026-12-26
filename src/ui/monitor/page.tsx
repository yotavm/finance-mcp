import type { AuditEvent, AuditStore } from '../../audit.js';
import { PageDocument, renderPage } from '../document.js';
import { WorkspaceHeader } from '../workspace-header.js';
import { ActivityChart } from './activity-chart.js';
import { EventsTable } from './events-table.js';

type MonitorProps = {
  snapshot: ReturnType<AuditStore['snapshot']>;
  profileCount: number;
  accountName?: string;
  csrf: string;
  filter?: AuditEvent;
};
function MonitorPage({
  snapshot,
  profileCount,
  csrf,
  filter,
  accountName,
}: MonitorProps) {
  const { counts, hours, events, healthy } = snapshot;
  const metrics = [
    ['MCP requests', counts.requests],
    ['Tool calls', counts.tools],
    ['MCP access denials', counts.mcpDenied],
    ['Monitor access denials', counts.monitorDenied],
    ['Other access denials', counts.otherDenied],
    ['Scrape errors', counts.scrapeErrors],
  ] as const;
  return (
    <PageDocument title="Finance · Monitor" refresh>
      <WorkspaceHeader
        active="Activity"
        csrf={csrf}
        accountName={accountName}
      />
      <main>
        <div className="page-heading">
          <h1>Usage &amp; security</h1>
          <p>Activity from your connected agents. Updated every 30 seconds.</p>
        </div>
        {profileCount === 0 && (
          <section className="card">
            <h2>Set up your first connection</h2>
            <p>
              Secure your sign-in, add a bank or card and choose what your
              assistant can read.
            </p>
            <a className="button" href="/monitor/settings">
              Open setup checklist →
            </a>
          </section>
        )}
        {!healthy && (
          <p className="notice" role="alert">
            Audit storage is unavailable. Some recent events may be missing.
          </p>
        )}
        <div className="row">
          <span className="pill">
            {healthy ? 'Audit logging active' : 'Audit logging needs attention'}
          </span>
          <span className="muted">
            {profileCount} configured{' '}
            {profileCount === 1 ? 'profile' : 'profiles'} · Last 24 hours
          </span>
        </div>
        <div className="cards">
          {metrics.map(([label, value]) => (
            <div className="card" key={label}>
              <span>{label}</span>
              <strong>{Number(value)}</strong>
            </div>
          ))}
        </div>
        <p className="muted">
          MCP denials are blocked agent requests; the requested tool is unknown
          before authentication. Monitor denials include sign-in, passkey and
          console access failures. Other denials include OAuth authorization.
        </p>
        <ActivityChart hours={hours} />
        <EventsTable events={events} filter={filter} />
        <footer>
          Showing up to 100 recent events. Retained for 30 days: up to 8,000
          owner/client events and 2,000 anonymous summaries. Anonymous events
          are grouped by minute; Count shows requests represented. Pending
          summaries may be lost on a crash.
          <br />
          Network peer is the direct connection address, usually your tunnel.
          Visitor addresses are not stored.
          <br />
          Passwords, tokens, request payloads and financial data are never
          included in this log.
        </footer>
      </main>
    </PageDocument>
  );
}
export function renderMonitorPage(props: MonitorProps) {
  return renderPage(<MonitorPage {...props} />);
}
