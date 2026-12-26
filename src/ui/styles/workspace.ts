export const workspaceCss = `
.client-credentials { max-width: 520px; overflow-wrap: anywhere; }
.client-credentials [data-client-credentials] { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; }
.client-credentials h1, .client-credentials p { margin: 0; }
.client-credentials h1 { font-size: 28px; line-height: 1.2; }
.client-credentials .credential-field { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.client-credentials input { margin: 8px 0 0; height: 42px; }
.client-credentials > a { display: inline-block; margin-top: 20px; }
.client-credentials .credential-actions { display: flex; gap: 10px; }
.client-credentials .credential-actions button { white-space: normal; }
.client-credentials .credential-actions .reveal-secret { color: var(--fg); background: var(--surface); width: auto; min-width: 84px; }
.clients-page { max-width: 880px; padding-bottom: 80px; overflow-wrap:anywhere; }
.clients-page .settings-card { margin-top: 22px; }
.clients-page summary { font-size: 14px; font-weight: 500; color: var(--fg); }
.clients-page #new-client { margin: 0; }
.clients-page form { margin-top: 18px; }
.clients-page .client-row { padding-top: 22px; margin-top: 22px; border-top: 1px solid var(--border); }
.clients-page .client-row h3 { margin:0; font-size:16px; }
.clients-page .client-row input[readonly] { font-family: monospace; font-size: 13px; }
.clients-page .client-row .item-header { flex-wrap:wrap; gap:10px; }
.clients-page .callback-field { display:none; }
.clients-page form:has(option[value="custom"]:checked) .callback-field { display:block; }
@media(max-width:380px) { nav.app-tabs { gap:12px; padding:0 12px; overflow-x:auto; } }
.signin-page { background:var(--surface); min-height:100dvh; }
.signin-page .login { margin:0 auto; padding:clamp(54px,16vh,170px) 20px 90px; max-width:444px; }
.signin-brand { display:flex; gap:10px; justify-content:center; align-items:center; font-size:16px; font-weight:600; margin-bottom:24px; }
.signin-brand .project-mark { width:34px; height:34px; }
.signin-brand .finance-brand { font-size:20px; }
.signin-page .first-signin { margin-top:24px; border-top:1px solid var(--border); padding-top:18px; }
.first-signin summary { display:flex; justify-content:space-between; align-items:center; gap:8px; }
.first-signin summary::after { content:'+'; font-size:18px; line-height:1; }
.first-signin[open] summary::after { content:'−'; }
.first-signin code { overflow-wrap:anywhere; color:var(--fg); }
.first-signin p:last-child { margin-bottom:0; }
.signin-page .workspace-switch { background:var(--surface); padding:12px; border:1px solid var(--border); border-radius:8px; }
.signin-page .workspace-switch summary { flex-wrap:wrap; }
.signin-page .workspace-switch[open] summary span { font-size:0; }
.signin-page .workspace-switch[open] summary span::after { content:'Cancel'; font-size:13px; }
.signin-page section { border-radius:16px; padding:30px; box-shadow:0 6px 24px #00000008; }
.signin-page h1 { font-size:27px; margin:0 0 20px; }
.signin-page button:not(.theme-toggle), .signin-page input { height:44px; border-radius:8px; }
.signin-page details { margin:0; }
.signin-page summary { list-style:none; font-size:13px; }
.signin-page summary::-webkit-details-marker { display:none; }
.signin-page summary:hover { color:var(--fg); }
.workspace-switch summary { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.workspace-switch strong { overflow-wrap:anywhere; font-weight:500; color:var(--fg); }
.workspace-switch span { white-space:nowrap; color:var(--muted); text-decoration:underline; text-underline-offset:3px; }
.signin-page form { margin-top:22px; }
.signin-page .workspace-switch[open] ~ * { display:none; }
.signin-page .recovery-login { margin-top:20px; }
.recovery-login summary { text-align:center; }
.signin-page p { font-size:12px; line-height:1.5; }
.signin-page [role=status]:empty { display:none; }
.signin-page #key-help { margin:-8px 0 20px; }
.integrations-page { max-width:1140px; padding-bottom:88px; }
.integrations-page h1 { color:var(--fg); margin:0 0 8px; font-size:30px; }
.integrations-intro p { margin:0; font-size:14px; }
.integrations-page .provider-mark { color:#171717; background:white; border:1px solid #0001; border-radius:10px; overflow:hidden; }
.provider-mark img { width:100%; height:100%; object-fit:contain; }
.integrations-page .provider-card { padding:22px; border-radius:14px; }
.integrations-page .provider-card h3 { font-size:16px; }
.integrations-page .provider-card-footer button { font-size:13px; }
.integrations-page .integration-section-heading h2 { font-size:19px; }
.integrations-page .provider-category { font-size:12px; }
.integrations-page .integration-toolbar { max-width:680px; }
.integrations-page .integration-identity > div { min-width:0; }
@media(min-width:900px) { .integrations-page [data-provider-catalog] { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@media(max-width:480px) { .signin-page section { padding:24px; } .app-tabs { gap:20px; } }
.remove-integration { width:min(420px, calc(100vw - 32px)); padding:24px; color:var(--fg); background:var(--bg); border:1px solid var(--border-strong); border-radius:14px; overflow-wrap:anywhere; }
.remove-integration::backdrop { background:rgb(0 0 0 / 60%); }
.remove-integration .button-row { justify-content:flex-end; }
.remove-integration .button-row button { font-size:13px; }
.remove-integration button.danger { color:white; background:#b42318; border-color:#b42318; }
.remove-integration button.danger:hover { background:#941d14; }
.recent-debug { margin:0 0 24px; padding:14px; border:1px solid var(--border); border-radius:10px; }
.debug-report section { margin:24px 0; }
.debug-gallery { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr)); gap:16px; }
.debug-gallery figure { margin:0; padding:10px; border:1px solid var(--border); border-radius:10px; }
.debug-gallery img { display:block; width:100%; max-height:260px; object-fit:contain; }
.debug-gallery figcaption { margin-top:10px; font-size:12px; }
.debug-events { list-style:none; padding:0; max-height:55vh; overflow:auto; }
.debug-events li { display:grid; grid-template-columns:68px 62px minmax(0,1fr); border-bottom:1px solid var(--border); padding:6px 0; font-variant-numeric:tabular-nums; }
.debug-events code { color:var(--fg); }
.debug-report summary { font-size:14px; font-weight:600; }
[data-max-widget] { display:block; max-width:100%; height:auto; margin:12px auto; cursor:pointer; touch-action:manipulation; }
[data-max-verification] { margin-top:16px; padding:12px; border:1px solid var(--border); border-radius:10px; }
[data-max-verification] p { margin-top:0; }
`;
