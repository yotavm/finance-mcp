export function FinanceBrand() {
  return (
    <span className="finance-brand">
      <span className="project-mark" aria-hidden="true" />
      Finance MCP
    </span>
  );
}

export function ThemeToggle() {
  return (
    <button
      type="button"
      className="theme-toggle"
      data-theme-toggle=""
      aria-label="Switch to light mode"
    >
      Light mode
    </button>
  );
}
export function SignOutButton({
  csrf,
  compact = false,
}: {
  csrf: string;
  compact?: boolean;
}) {
  return (
    <form method="post" action="/monitor/logout">
      <input type="hidden" name="csrf" value={csrf} />
      <button className={compact ? 'small-button' : undefined}>Sign out</button>
    </form>
  );
}
export function OwnerConfirmation({
  csrf,
  passkeyConfirmed = false,
}: {
  csrf: string;
  passkeyConfirmed?: boolean;
}) {
  return (
    <div className="confirmation">
      <input type="hidden" name="csrf" value={csrf} />
      {!passkeyConfirmed && (
        <>
          <label>
            Recovery access key
            <input
              type="password"
              name="ownerKey"
              maxLength={512}
              autoComplete="current-password"
              placeholder="Enter key to confirm this change"
            />
          </label>
          <p className="field-help">
            Confirm with your recovery access key, or verify a passkey in
            Security.
          </p>
        </>
      )}
    </div>
  );
}
