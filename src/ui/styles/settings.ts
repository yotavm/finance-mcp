export const settingsCss = `
.app-topbar {
  height: 72px;
  padding: 0 36px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 1px solid var(--border);
}
.wordmark {
  display: flex;
  align-items: center;
  gap: 12px;
  text-decoration: none;
  font-size: 15px;
  font-weight: 600;
}
.finance-brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  white-space: nowrap;
  letter-spacing: -0.035em;
}
.project-mark {
  width: 28px;
  height: 28px;
  background: currentColor;
  mask: url('/monitor/brand/mark.svg') center / contain no-repeat;
}
.workspace-separator {
  color: var(--border-strong);
  font-weight: 400;
  padding: 0 5px;
}
.workspace-name {
  color: var(--muted);
  font-size: 13px;
  font-weight: 400;
}
.small-button {
  font-size: 12px;
  padding: 5px 10px;
}
.app-tabs {
  height: 48px;
  display: flex;
  gap: 28px;
  align-items: stretch;
  padding: 0 36px;
  border-bottom: 1px solid var(--border);
}
.app-tabs a {
  display: flex;
  align-items: center;
  color: var(--muted);
  text-decoration: none;
  font-size: 13px;
  border-bottom: 2px solid transparent;
}
.app-tabs a[aria-current="page"] {
  color: var(--fg);
  border-color: var(--fg);
}
.settings-layout {
  display: grid;
  grid-template-columns: 210px minmax(0, 850px);
  gap: 48px;
  max-width: 1200px;
  margin: 0 auto;
  padding: 40px 32px 64px;
}
.settings-sidebar {
  padding-top: 8px;
}
.nav-heading {
  color: var(--muted);
  font-size: 11px;
  padding: 0 12px 16px;
}
.settings-sidebar nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.settings-sidebar nav a {
  text-decoration: none;
  color: var(--muted);
  font-size: 13px;
  padding: 10px 12px;
  border-radius: 6px;
}
.settings-sidebar nav a:hover {
  background: var(--hover);
  color: var(--fg);
}
.settings-sidebar nav a[aria-current="page"] {
  background: var(--hover);
  color: var(--fg);
  font-weight: 500;
}
.sidebar-note {
  margin: 36px 12px 0;
  padding-top: 20px;
  border-top: 1px solid var(--border);
  font-size: 11px;
  color: var(--muted);
}
.sidebar-note p {
  margin: 6px 0 0 13px;
  font-size: 11px;
  color: var(--subtle);
}
.status-dot {
  display: inline-block;
  height: 5px;
  width: 5px;
  border-radius: 50%;
  background: var(--chart);
  margin-right: 8px;
  vertical-align: middle;
}
.settings-main {
  padding: 0;
  margin: 0;
  max-width: none;
  min-width: 0;
}
.page-heading {
  margin-bottom: 28px;
}
.page-heading h1 {
  margin: 10px 0 8px;
  font-size: 30px;
}
.page-heading p {
  margin: 0;
  font-size: 13px;
}
.settings-card {
  padding: 0;
  margin: 0 0 24px;
  overflow: hidden;
}
.card-heading {
  padding: 22px 24px 0;
}
.card-heading p {
  margin: 7px 0 0;
  font-size: 13px;
}
.card-body {
  padding: 24px;
}
.card-body > p:first-child {
  margin-top: 0;
}
.card-body form {
  max-width: 600px;
}
.card-footer {
  border-top: 1px solid var(--border);
  background: var(--surface);
  padding: 14px 24px;
  color: var(--muted);
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}
.card-footer a {
  text-decoration: none;
  color: var(--secondary);
}
.setup-steps {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
}
.setup-steps li {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) auto;
  gap: 16px;
  padding: 24px;
  border-bottom: 1px solid var(--border);
  align-items: start;
}
.setup-steps li:last-child {
  border: 0;
}
.step-number {
  color: var(--subtle);
  font:
    11px ui-monospace,
    monospace;
  padding-top: 3px;
}
.setup-steps h3 {
  margin: 0;
  font-size: 14px;
}
.setup-steps p {
  margin: 7px 0 12px;
  max-width: 430px;
  font-size: 12px;
}
.setup-steps .button {
  font-size: 11px;
  padding: 5px 10px;
}
.endpoint {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  padding: 12px 14px;
  background: var(--surface);
}
.endpoint code {
  color: var(--secondary);
}
.field-help {
  color: var(--muted);
  font-size: 11px;
  font-weight: 400;
  line-height: 1.6;
  display: block;
}
label .field-help {
  margin: -9px 0 18px;
}
.confirmation {
  margin-top: 20px;
}
.confirmation input {
  margin-bottom: 6px;
}
.confirmation p {
  margin: 0 0 20px;
}
.button-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.onepassword-icon {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 1px solid currentColor;
  border-radius: 50%;
  font-size: 8px;
  font-weight: 700;
}
.instruction-box {
  padding: 16px 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  margin-bottom: 24px;
}
.instruction-box h3 {
  font-size: 12px;
  margin: 0;
}
ol {
  padding-left: 20px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.8;
}
.help-callout {
  display: flex;
  gap: 14px;
  margin: 24px 0;
  padding: 2px 0;
}
.help-icon {
  flex: 0 0 18px;
  width: 18px;
  height: 18px;
  display: inline-grid;
  place-items: center;
  border: 1px solid var(--border-active);
  color: var(--muted);
  border-radius: 50%;
  font-size: 11px;
  margin-top: 2px;
}
.help-callout p {
  margin: 6px 0;
  font-size: 12px;
}
.help-callout h3 {
  font-size: 12px;
  margin: 0;
  color: var(--secondary);
}
.help-details {
  margin-top: 22px;
  border-top: 1px solid var(--border);
  padding-top: 18px;
}
details {
  margin-top: 18px;
}
summary {
  cursor: pointer;
  color: var(--secondary);
  font-size: 12px;
  line-height: 1.8;
}
details p {
  font-size: 12px;
}
.saved-item {
  padding: 20px 0;
  border-bottom: 1px solid var(--border);
}
.saved-item:first-child {
  padding-top: 0;
}
.saved-item:last-child {
  border: 0;
  padding-bottom: 0;
}
.item-header {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  align-items: start;
}
.item-header p {
  margin: 5px 0 0;
  font-size: 12px;
}
.item-header h3 {
  margin: 0;
}
dl {
  margin: 16px 0;
  font-size: 12px;
}
dt {
  color: var(--muted);
  margin: 12px 0 4px;
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--secondary);
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}
.empty-state {
  text-align: center;
  padding: 26px 16px;
}
.empty-state h3 {
  margin-top: 14px;
}
.empty-state p {
  font-size: 12px;
  max-width: 300px;
  margin: 8px auto 0;
}
.empty-symbol {
  display: inline-grid;
  place-items: center;
  height: 40px;
  width: 40px;
  border: 1px solid var(--border-strong);
  background: var(--surface);
  border-radius: 8px;
  color: var(--muted);
  font-size: 20px;
}
.settings-footer {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding-top: 16px;
  margin-top: 32px;
  border-top: 1px solid var(--border);
  font-size: 10px;
}
@media (max-width: 900px) {
  .settings-layout {
    grid-template-columns: 170px minmax(0, 1fr);
    gap: 28px;
    padding: 32px 24px;
  }
  .setup-steps li {
    grid-template-columns: 24px minmax(0, 1fr);
  }
  .setup-steps .button {
    grid-column: 2;
    justify-self: start;
  }
}
@media (max-width: 640px) {
  main {
    padding: 24px 16px;
  }
  .cards {
    grid-template-columns: repeat(2, 1fr);
  }
  section {
    padding: 16px;
  }
  .filters {
    flex-wrap: wrap;
  }
  header {
    align-items: flex-start;
  }
  .app-topbar {
    padding: 0 20px;
    height: 64px;
  }
  .workspace-name,
  .workspace-separator {
    display: none;
  }
  .app-tabs {
    padding: 0 20px;
  }
  .settings-layout {
    display: block;
    padding: 20px 16px 40px;
  }
  .settings-sidebar {
    padding: 0;
    margin-bottom: 28px;
  }
  .nav-heading,
  .sidebar-note {
    display: none;
  }
  .settings-sidebar nav {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 4px;
  }
  .settings-sidebar nav a {
    padding: 8px 10px;
    font-size: 12px;
  }
  .settings-main {
    padding: 0;
  }
  .page-heading h1 {
    font-size: 26px;
  }
  .settings-card {
    padding: 0;
  }
  .card-heading {
    padding: 20px 20px 0;
  }
  .card-body {
    padding: 20px;
  }
  .card-footer {
    padding: 14px 20px;
  }
  .setup-steps li {
    padding: 22px 20px;
    gap: 12px;
  }
  .endpoint {
    align-items: start;
  }
  .endpoint code {
    font-size: 10px;
  }
  .endpoint .status-label {
    display: none;
  }
  .form-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
  .settings-footer {
    flex-direction: column;
    gap: 4px;
  }
}

#bank-test-dialog {
  width: min(480px, calc(100vw - 40px));
  box-sizing: border-box;
  padding: 28px;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background: var(--bg);
  color: var(--fg);
}
#bank-test-dialog::backdrop { background: rgb(0 0 0 / 65%); }
#bank-test-dialog { --test-accent: #34d399; }
:root[data-theme="light"] #bank-test-dialog { --test-accent: #047857; }
:root #bank-test-dialog[data-state="error"] { --test-accent: var(--danger); }
.test-status-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin-bottom: 18px;
  border: 2px solid var(--test-accent);
  border-radius: 50%;
  color: var(--test-accent);
  font-size: 24px;
  font-weight: 600;
}
[data-state="running"] .test-status-icon {
  border-color: var(--border);
  border-top-color: var(--test-accent);
  animation: test-spin 0.8s linear infinite;
}
.test-progress {
  overflow: hidden;
  height: 4px;
  border-radius: 4px;
  background: var(--border);
}
.test-progress span {
  display: block;
  width: 40%;
  height: 100%;
  background: var(--test-accent);
  animation: test-progress 1.4s ease-in-out infinite;
}
.test-progress[hidden], .test-response[hidden] { display: none; }
#bank-test-dialog[data-state="success"] [data-test-heading] { color: var(--test-accent); }
#bank-test-dialog[data-state="error"] [data-test-heading] { color: var(--test-accent); }
.test-response { margin: 20px 0; }
.test-response pre {
  max-height: 220px;
  overflow: auto;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 12px;
}
@keyframes test-spin { to { transform: rotate(360deg); } }
@keyframes test-progress {
  from { transform: translateX(-100%); }
  to { transform: translateX(350%); }
}
@media (prefers-reduced-motion: reduce) {
  [data-state="running"] .test-status-icon, .test-progress span { animation: none; }
}
#bank-test-dialog p { line-height: 1.6; }

#add-bank-dialog {
  width: min(520px, calc(100vw - 32px));
  max-height: 85dvh;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 24px;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background: var(--bg);
  color: var(--fg);
}
#add-bank-dialog::backdrop { background: rgb(0 0 0 / 65%); }
#add-bank-dialog fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
#add-bank-dialog [hidden] { display: none; }
#add-bank-dialog p { line-height: 1.6; }
#add-bank-dialog .row { margin-bottom: 12px; }

#bank-test-dialog [hidden] { display: none; }
#bank-test-dialog [data-test-guidance] { margin: 20px 0; }
#bank-test-dialog [data-test-guidance] h4 { margin: 0 0 10px; }
#bank-test-dialog [data-test-steps] { padding-left: 20px; line-height: 1.6; }
#bank-test-dialog [data-test-steps] li { margin: 8px 0; }


/* Bank integrations: saved connections and the provider catalog share one card system. */
.integrations-intro { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px; margin: 0 0 32px; }
.integrations-intro > div { color: var(--muted); font-size: 12px; }
.bank-integrations .integration-section { border: 0; padding: 0; margin: 0 0 36px; background: transparent; }
.integration-section-heading { margin-bottom: 18px; }
.integration-section-heading h2 { display: flex; align-items: center; gap: 10px; font-size: 16px; }
.integration-section-heading p { font-size: 12px; margin: 8px 0 0; }
.integration-count { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 6px; border: 1px solid var(--border); border-radius: 6px; color: var(--muted); font-size: 11px; font-weight: 400; }
.integration-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 14px; align-items: start; }
.integration-card { border: 1px solid var(--border); border-radius: 10px; background: var(--bg); padding: 20px; min-width: 0; transition: border-color .15s ease; }
.integration-card:hover { border-color: var(--border-strong); }
.provider-card { display: flex; flex-direction: column; height: 100%; }
.provider-card-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
.provider-mark { display: inline-grid; place-items: center; width: 40px; height: 40px; flex: 0 0 40px; border-radius: 10px; border: 1px solid var(--border-strong); background: var(--surface); color: var(--fg); font-size: 14px; font-weight: 650; letter-spacing: -.04em; }
.provider-mark[data-provider-group="Credit cards"] { border-radius: 7px; }
.provider-category { font-size: 10px; color: var(--muted); }
.integration-card h3 { font-size: 14px; margin: 0; overflow-wrap: anywhere; }
.provider-card > p { font-size: 12px; line-height: 1.6; margin: 9px 0 24px; flex: 1; }
.provider-card-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.provider-card-footer button { padding: 6px 10px; font-size: 11px; white-space: nowrap; }
.integration-identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
.saved-integration .item-header { gap: 8px; }
.saved-integration .item-header p { font-size: 11px; }
.saved-integration .status-label { font-size: 9px; }
.saved-integration details { border-top: 1px solid var(--border); padding-top: 12px; margin-top: 16px; }
.saved-integration .test-options { margin: 0 0 14px; }
.test-options summary span { display: none; }
.test-options:has(input:checked) summary span { display: inline; color: var(--fg); }
.saved-integration summary { border-radius: 4px; padding-block: 4px; font-size: 12px; }
.saved-integration summary:focus:not(:focus-visible) { outline: none; }
.test-option { margin-top: 10px; padding: 16px; background: var(--surface); border: 1px solid var(--border); border-radius: 9px; }
.test-option label { display: grid; grid-template-columns: 16px 1fr; gap: 10px; line-height: 20px; cursor: pointer; }
.test-option input[type="checkbox"] { width: 16px; height: 16px; padding: 0; margin: 2px 0 0; cursor: pointer; }
.test-option p { margin: 5px 0 0 26px; color: var(--muted); font-size: 12px; line-height: 1.55; }
.saved-integration [data-bank-test] > .field-help { margin: 8px 0 0; }

.saved-integration form { margin-top: 16px; }
.saved-integration .button-row button { font-size: 11px; }
.integration-toolbar { display: flex; align-items: end; gap: 12px; }
.integration-toolbar label { margin: 0; font-size: 11px; color: var(--muted); }
.integration-search { flex: 1; }
.integration-category { width: 170px; }
.integration-toolbar input, .integration-toolbar select { margin: 8px 0 0; width: 100%; height: 38px; font-size: 12px; }
.integration-empty { padding: 32px 24px; text-align: center; border: 1px dashed var(--border-strong); border-radius: 10px; background: var(--surface); }
.integration-empty h3 { margin: 16px 0 8px; font-size: 15px; }
.integration-empty p { margin: 0 auto 20px; max-width: 330px; font-size: 12px; }
.bank-integrations [hidden] { display: none; }
@media(max-width: 760px) { .integration-grid { grid-template-columns: 1fr; } }
@media(max-width: 420px) { .integration-toolbar { flex-direction: column; align-items: stretch; } .integration-category { width: auto; } .integration-card { padding: 16px; } }
`;
