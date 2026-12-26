export function BankTestDialog() {
  return (
    <dialog
      id="bank-test-dialog"
      aria-labelledby="bank-test-title"
      aria-describedby="bank-test-description"
    >
      <span className="test-status-icon" data-test-icon aria-hidden="true" />
      <h2 id="bank-test-title">Bank connection test</h2>
      <p id="bank-test-description">
        Checks whether we can connect using your saved details. Financial
        results are discarded.
      </p>
      <div role="status" aria-live="polite" aria-atomic="true">
        <h3 data-test-heading />
        <p data-test-message />
        <div data-test-guidance hidden>
          <h4>What to do next</h4>
          <ol data-test-steps />
        </div>
      </div>
      <div
        className="test-progress"
        data-test-progress
        role="progressbar"
        aria-label="Bank connection test running"
      >
        <span />
      </div>
      <div data-max-verification hidden>
        <p role="status" data-max-status>
          Waiting for a Max verification prompt…
        </p>
        <canvas
          data-max-widget
          hidden
          aria-label="Max verification. Select the requested items to continue."
        />
        <button type="button" data-max-cancel>
          Cancel test
        </button>
      </div>
      <p className="muted" data-test-elapsed />
      <p className="muted" data-test-running-note>
        The test can take up to 90 seconds. Detailed bank login stages are
        unavailable.
      </p>
      <details className="test-response" data-test-response hidden>
        <summary>View technical details</summary>
        <p className="muted">
          HTTP status describes the server response, not whether the bank
          connection succeeded. No credentials or financial data are included.
        </p>
        <pre>
          <code data-test-json />
        </pre>
      </details>
      <p data-test-debug-note hidden />
      <p>
        <a
          className="button"
          data-test-debug-link
          hidden
          target="_blank"
          rel="noreferrer"
        >
          View log and screenshots ↗
        </a>
      </p>
      <button type="button" data-test-close>
        Close
      </button>
    </dialog>
  );
}
