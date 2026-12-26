export const baseCss = `
:root {
  --bg: #0a0a0a;
  --fg: #ededed;
  --muted: #a1a1a1;
  --subtle: #888;
  --border: #262626;
  --border-strong: #333;
  --border-active: #777;
  --surface: #111;
  --hover: #1a1a1a;
  --secondary: #ccc;
  --chart: #b0b0b0;
  --danger: #ff8b8b;
  --danger-border: #603535;
  --danger-bg: #271212;
  --warning: #f5af80;
  color-scheme: dark;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: var(--bg);
  color: var(--fg);
  font-size: 14px;
}
:root[data-theme="light"] {
  --bg: #fff;
  --fg: #171717;
  --muted: #666;
  --subtle: #767676;
  --border: #e5e5e5;
  --border-strong: #d4d4d4;
  --border-active: #888;
  --surface: #fafafa;
  --hover: #f0f0f0;
  --secondary: #404040;
  --chart: #737373;
  --danger: #b42318;
  --danger-border: #f2b8b5;
  --danger-bg: #fff1f0;
  --warning: #9a4d0b;
  color-scheme: light;
}
.theme-toggle {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 10;
  background: var(--surface);
  box-shadow: 0 2px 8px #00000018;
  font-size: 12px;
}
* {
  box-sizing: border-box;
}
body {
  margin: 0;
}
a {
  color: inherit;
  text-underline-offset: 4px;
}
main {
  max-width: 1180px;
  margin: 0 auto;
  padding: 40px 24px;
}
header,
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
h1 {
  font-size: clamp(28px, 4vw, 36px);
  font-weight: 600;
  letter-spacing: -0.045em;
  margin: 10px 0;
}
h2 {
  font-size: 17px;
  font-weight: 600;
  margin: 0;
  letter-spacing: -0.02em;
}
h3 {
  color: var(--fg);
  font-size: 14px;
  font-weight: 600;
  margin: 0 0 8px;
}
p,
.muted {
  color: var(--muted);
  line-height: 1.65;
}
.brand,
.eyebrow {
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--muted);
  text-transform: uppercase;
}
button,
.button,
select,
input {
  font: inherit;
  border-radius: 6px;
  border: 1px solid var(--border-strong);
  background: var(--bg);
  color: var(--fg);
  padding: 9px 13px;
}
button,
.button {
  cursor: pointer;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
}
button:hover,
.button:hover {
  background: var(--hover);
  border-color: var(--border-active);
}
button:disabled {
  opacity: 0.5;
  cursor: wait;
}
button.primary,
.login button {
  background: var(--fg);
  border-color: var(--fg);
  color: var(--bg);
}
button.primary:hover,
.login button:hover {
  background: var(--secondary);
  border-color: var(--secondary);
}
button.danger {
  color: var(--danger);
  border-color: var(--danger-border);
}
button.danger:hover {
  background: var(--danger-bg);
}
input {
  display: block;
  width: 100%;
  margin: 9px 0 18px;
  padding: 10px 12px;
}
input::placeholder {
  color: var(--subtle);
}
input:focus,
select:focus {
  border-color: var(--muted);
}
input[type="hidden"] {
  display: none;
}
label {
  display: block;
  color: var(--fg);
  font-size: 13px;
  font-weight: 500;
}
select {
  display: block;
  width: 100%;
  margin: 9px 0 18px;
  min-height: 40px;
}
:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 3px;
}
section,
.card {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 22px;
}
section {
  margin: 16px 0;
}
.pill,
.status-label {
  border: 1px solid var(--border-strong);
  border-radius: 5px;
  padding: 3px 8px;
  font-size: 11px;
  color: var(--secondary);
  line-height: 1.5;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  margin: 28px 0;
}
.card span {
  display: block;
  color: var(--muted);
  font-size: 12px;
}
.card strong {
  display: block;
  font-size: 36px;
  margin-top: 12px;
  font-weight: 550;
}
.chart {
  height: 100px;
  display: flex;
  gap: 5px;
  align-items: end;
  margin-top: 22px;
}
.bar {
  flex: 1;
  background: var(--chart);
  border-radius: 2px 2px 0 0;
  min-width: 2px;
}
.ticks {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--muted);
  margin-top: 10px;
}
.table-wrap {
  overflow: auto;
  max-height: 480px;
}
thead th {
  position: sticky;
  top: 0;
  background: var(--bg);
}
table {
  border-collapse: collapse;
  width: 100%;
  font-size: 12px;
  white-space: nowrap;
}
th {
  text-align: left;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--muted);
  font-weight: 500;
}
td,
th {
  padding: 15px 12px;
  border-bottom: 1px solid var(--border);
}
th:first-child,
td:first-child {
  padding-left: 0;
}
.success {
  color: var(--fg);
}
.error,
.denied,
.cancelled {
  color: var(--warning);
}
.notice {
  border: 1px solid var(--border-active);
  border-radius: 6px;
  padding: 14px 16px;
  background: var(--surface);
  color: var(--fg);
}
.empty {
  text-align: center;
  padding: 40px;
  color: var(--muted);
}
.filters {
  display: flex;
  gap: 8px;
  align-items: center;
}
.filters label {
  display: flex;
  gap: 8px;
  align-items: center;
}
.filters select {
  margin: 0;
}
footer {
  font-size: 12px;
  color: var(--muted);
  margin-top: 24px;
  line-height: 1.8;
}
code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.login {
  max-width: 460px;
  margin: 9vh auto;
}
.login button {
  width: 100%;
}
.login section {
  padding: 24px;
}

.page-header {
  margin-bottom: 24px;
}
.header-copy {
  flex: 1 1 360px;
  min-width: 0;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 0 0 auto;
  margin-left: auto;
}
.header-actions form {
  margin: 0;
}
`;
