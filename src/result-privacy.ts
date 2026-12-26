// Agent guidance only. The server cannot delete results already delivered to a client.
const minutes = 15;
export const privacyReminder = `Private. Use only for the current request, for at most ${minutes} minutes. Do not store, share or reuse results for later requests.`;

export const agentPrivacy = [
  privacyReminder,
  'Do not save financial data, profile details or derived summaries to memory, files, notes, logs or other tools. Do not send them to another service.',
  'Return only the minimum detail requested. Discard results when the request ends or the time limit passes, whichever comes first.',
  'For a new request use fresh data only when requested. If the result expires, ask before fetching again. Never retry a failed bank login automatically.',
].join(' ');

export function resultTime() {
  const now = Date.now();
  return {
    fetchedAt: new Date(now).toISOString(),
    useBy: new Date(now + minutes * 60_000).toISOString(),
    handling: privacyReminder,
  };
}
