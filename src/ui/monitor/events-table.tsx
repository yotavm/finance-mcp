import { auditEvents, type AuditEvent, type AuditRow } from '../../audit.js';
export function EventsTable({
  events,
  filter,
}: {
  events: AuditRow[];
  filter?: AuditEvent;
}) {
  return (
    <section>
      <div className="row">
        <h2>Recent events</h2>
        <form className="filters" method="get" action="/monitor">
          <label>
            Event
            <select name="event" defaultValue={filter ?? ''}>
              <option value="">All events</option>
              {auditEvents.map((event) => (
                <option key={event} value={event}>
                  {event.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <button>Filter</button>
          <a className="button" href="/monitor">
            Refresh
          </a>
        </form>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {[
                'Time · UTC',
                'Event',
                'Count',
                'Client',
                'Outcome',
                'Detail',
                'HTTP',
                'Duration',
                'Network peer',
              ].map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.length ? (
              events.map((event) => {
                const time = new Date(event.time).toISOString();
                return (
                  <tr key={event.id}>
                    <td>
                      <time dateTime={time}>
                        {time.replace('T', ' ').slice(0, 19)}
                      </time>
                    </td>
                    <td>{event.event.replaceAll('_', ' ')}</td>
                    <td>{event.occurrences}</td>
                    <td>{event.actor}</td>
                    <td className={event.outcome}>{event.outcome}</td>
                    <td>
                      <code>{event.reason ?? '—'}</code>
                    </td>
                    <td>{event.status ?? '—'}</td>
                    <td>
                      {event.durationMs === null
                        ? '—'
                        : `${event.durationMs} ms`}
                    </td>
                    <td>
                      <code>{event.peer ?? '—'}</code>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={9} className="empty">
                  No events yet. New activity will appear here.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {events.length === 100 && (
        <p>
          <a
            href={`/monitor?before=${events.at(-1)!.id}&event=${filter ?? ''}`}
          >
            Older events →
          </a>
        </p>
      )}
    </section>
  );
}
