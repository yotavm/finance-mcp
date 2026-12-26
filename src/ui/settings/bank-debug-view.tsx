import type { DebugReport, DebugEvent } from '../../bank-debug.js';
import { PageDocument, renderPage } from '../document.js';
import { OwnerConfirmation } from '../components.js';

const seconds = (ms: number) => (ms / 1000).toFixed(3) + 's';
function EventLog({ events }: { events: DebugEvent[] }) {
  return (
    <ol className="debug-events">
      {events.map((e, i) => (
        <li key={i}>
          <time>{seconds(e.elapsedMs)}</time>
          <span>{e.phase}</span>
          <code>
            {[
              e.event,
              e.requestId && '#' + e.requestId,
              e.method,
              e.resource,
              e.status !== undefined ? 'HTTP ' + e.status : '',
              e.failure,
            ]
              .filter(Boolean)
              .join(' ')}
          </code>
        </li>
      ))}
    </ol>
  );
}

export function renderBankDebug(
  report: DebugReport,
  id: string,
  csrf: string,
  passkeyConfirmed: boolean,
) {
  const base = '/monitor/settings/debug/' + id;
  const events = report.events ?? [];
  const highlights = events.filter(
    (e) => !['REQUEST', 'RESPONSE'].includes(e.event) || (e.status ?? 0) >= 400,
  );
  const frames = report.frames ?? [];
  return renderPage(
    <PageDocument title="Private connection debug · Finance">
      <main className="debug-report">
        <a href="/monitor/integrations">← Integrations</a>
        <h1>Connection test {report.outcome ?? 'report'}</h1>
        <p>
          {report.reason && <strong>{report.reason} · </strong>}
          {report.phase} · {seconds(report.elapsedMs)} · Private for 15 minutes
        </p>
        <a className="button" href={base + '/log'} download>
          Download event log (JSON)
        </a>
        <section>
          <h2>
            Screenshots (
            {frames.filter((f) => f.image).length + (report.screenshot ? 1 : 0)}
            )
          </h2>
          <p>
            Images may contain private account details. Select an image to open
            it at full size.
          </p>
          {report.screenshot && (
            <a href={base + '/image'}>Open private screenshot</a>
          )}
          {!report.screenshot && !frames.length && (
            <p>
              No image was captured. Standard Max tests omit screenshots to
              protect private response data. The browser may have stopped before
              a page loaded, or this provider may use an API without a browser
              page.
            </p>
          )}
          <div className="debug-gallery">
            {frames.map((f, i) => (
              <figure key={i}>
                {f.image ? (
                  <a
                    href={base + '/image/' + i}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img
                      loading="lazy"
                      src={base + '/image/' + i}
                      alt={f.phase + ' screenshot at ' + seconds(f.elapsedMs)}
                    />
                  </a>
                ) : (
                  <p>Capture skipped · {f.status.replaceAll('_', ' ')}</p>
                )}
                <figcaption>
                  {seconds(f.elapsedMs)} · {f.phase} · {f.trigger}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
        <section>
          <h2>Key events</h2>
          {events.length ? (
            <EventLog events={highlights} />
          ) : (
            <ol>
              {report.timeline.map((item, i) => (
                <li key={i}>
                  {seconds(item.elapsedMs)} · {item.phase}
                </li>
              ))}
            </ol>
          )}
          {events.length > 0 && (
            <details>
              <summary>Full event log ({events.length})</summary>
              <p>
                Match requests and responses by number. A failed resource may be
                unrelated to the login.
              </p>
              <EventLog events={events} />
            </details>
          )}
          {!!report.omitted && (
            <p>{report.omitted} events omitted after reaching the log limit.</p>
          )}
          <p>
            Logs exclude URLs, headers, cookies, payloads and raw console or
            exception text. Downloaded files remain on your device after the
            report expires.
          </p>
        </section>
        <form method="post" action={base + '/delete'}>
          <OwnerConfirmation csrf={csrf} passkeyConfirmed={passkeyConfirmed} />
          <button className="danger">Delete debug report now</button>
        </form>
      </main>
    </PageDocument>,
  );
}
