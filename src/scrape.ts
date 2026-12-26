import type { Verification, Prompt } from './max-verification.js';
import { fork } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import {
  maxEvents,
  maxFrames,
  type DebugReport,
  type DebugEvent,
  type DebugFrame,
} from './bank-debug.js';
import type { TraceMessage } from './bank-trace.js';
import type { Profile } from './config.js';

export type ScrapeResult = (
  { success: true; accounts: unknown[] } | { success: false; error: string }
) & { debug?: DebugReport };
export interface ScrapeJob {
  profile: Profile;
  startDate: string;
  executablePath: string;
  userDataDir: string;
  debug?: boolean;
  interactive?: boolean;
  windowed?: boolean;
}

function killTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    // Freeze before enumerating: Chrome may start a separate process group during launch.
    process.kill(pid, 'SIGSTOP');
    const children = readFileSync(
      `/proc/${pid}/task/${pid}/children`,
      'utf8',
    ).trim();
    for (const child of children.split(/\s+/).filter(Boolean))
      killTree(Number(child));
  } catch {
    /* Process already exited. */
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    /* Not a process-group leader. */
  }
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    /* Process already exited. */
  }
}

export async function runScraper(
  profile: Profile,
  startDate: string,
  executablePath: string,
  signal: AbortSignal,
  timeoutMs = 90_000,
  debug = false,
  verification?: Verification,
  windowed = false,
): Promise<ScrapeResult> {
  const directory = await mkdtemp(join(tmpdir(), 'finance-browser-'));
  try {
    return await new Promise<ScrapeResult>((resolve) => {
      const sourceMode = import.meta.url.endsWith('.ts');
      const worker = fork(
        new URL(
          sourceMode ? './scrape-worker.ts' : './scrape-worker.js',
          import.meta.url,
        ),
        [],
        {
          detached: true,
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
          env: {
            PATH: process.env.PATH,
            HOME: directory,
            TMPDIR: directory,
            TZ: 'Asia/Jerusalem',
            LANG: 'C.UTF-8',
          },
          execArgv: sourceMode ? ['--import', 'tsx'] : [],
        },
      );
      const interactive = profile.company === 'max' && !!verification;
      if (interactive)
        verification.tap = (tap) => {
          if (worker.connected) worker.send({ tap }, () => {});
        };
      const started = Date.now();
      const events: DebugEvent[] = [],
        frames: DebugFrame[] = [];
      let omitted = 0,
        stopped = false;
      let browserPid: number | undefined;
      let result: ScrapeResult = { success: false, error: 'SCRAPE_FAILED' };
      const killGroup = (pid: number | undefined) => {
        if (!pid) return;
        try {
          process.kill(-pid, 'SIGKILL');
        } catch {
          /* Already exited. */
        }
      };
      const stop = (error: string) => {
        stopped = true;
        result = { success: false, error };
        killTree(worker.pid);
        killGroup(browserPid);
      };
      const timer = setTimeout(() => stop('TIMEOUT'), timeoutMs);
      const abort = () => stop('CANCELLED');
      signal.addEventListener('abort', abort, { once: true });
      worker.on(
        'message',
        (message: {
          browserPid?: number;
          result?: ScrapeResult;
          trace?: TraceMessage;
          prompt?: Prompt | null;
        }) => {
          if (message.browserPid) browserPid = message.browserPid;
          if (stopped) return;
          if (interactive && 'prompt' in message)
            verification.prompt = message.prompt ?? undefined;
          const trace = message.trace;
          if (debug && trace) {
            if ('event' in trace && events.length < maxEvents)
              events.push(trace.event);
            if ('frame' in trace && frames.length < maxFrames)
              frames.push(trace.frame);
            if ('omitted' in trace) omitted = trace.omitted;
          }
          if (message.result) result = message.result;
        },
      );
      worker.on('error', () => stop('SCRAPE_FAILED'));
      worker.on('close', () => {
        clearTimeout(timer);
        if (verification) {
          verification.prompt = undefined;
          verification.tap = undefined;
        }
        signal.removeEventListener('abort', abort);
        killGroup(browserPid);
        if (debug) {
          const elapsedMs = Math.min(120_000, Date.now() - started);
          const phase = events.at(-1)?.phase ?? 'browser';
          const outcome = result.success
            ? 'passed'
            : result.error === 'TIMEOUT'
              ? 'timeout'
              : result.error === 'CANCELLED'
                ? 'cancelled'
                : events.at(-1)?.event === 'TEST_FAILED'
                  ? 'failed'
                  : 'interrupted';
          if (
            outcome !== 'passed' &&
            outcome !== 'failed' &&
            events.length < maxEvents
          )
            events.push({ phase, elapsedMs, event: 'WORKER_STOPPED' });
          result.debug = {
            phase,
            elapsedMs,
            outcome,
            timeline: [],
            events,
            frames,
            omitted,
            screenshotStatus: frames.some((f) => f.image)
              ? 'captured'
              : 'unavailable',
          };
        }
        resolve(result);
      });
      if (signal.aborted) abort();
      else
        worker.send(
          {
            profile,
            startDate,
            executablePath,
            userDataDir: directory,
            interactive,
            windowed,
            debug,
          } satisfies ScrapeJob,
          (error) => {
            if (error) stop('SCRAPE_FAILED');
          },
        );
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
