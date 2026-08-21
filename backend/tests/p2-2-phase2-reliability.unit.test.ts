import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { isMongoReady, readinessPayload, sendReadinessResponse } from '../src/common/health/readiness';
import {
  DEFAULT_SHUTDOWN_DEADLINE_MS,
  gracefulShutdown,
  resetShutdownStateForTests,
} from '../src/common/lifecycle/graceful-shutdown';
import { assertProductionAdminCors } from '../src/modules/auth/assert-admin-cors';
import { assertSocketIoDeploymentSafety } from '../src/modules/chat/assert-socket-deployment';
import {
  assertTessdataPresentForProduction,
  dirHasBothLanguages,
  ensureMyanmarTessdata,
} from '../src/modules/verification/ocr/ensure-tessdata';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('P2-2-04 readiness', () => {
  it('reports ready only when mongoose readyState is 1', () => {
    expect(isMongoReady({ readyState: 1 })).toBe(true);
    expect(isMongoReady({ readyState: 0 })).toBe(false);
    expect(readinessPayload({ readyState: 1 }).ready).toBe(true);
    expect(readinessPayload({ readyState: 2 }).ready).toBe(false);
  });

  it('HTTP handler returns 200 when ready and 503 when not', async () => {
    const app = express();
    app.get('/ready-up', (_req, res) => sendReadinessResponse(res, { readyState: 1 }));
    app.get('/ready-down', (_req, res) => sendReadinessResponse(res, { readyState: 0 }));

    const up = await request(app).get('/ready-up');
    expect(up.status).toBe(200);
    expect(up.body.success).toBe(true);
    expect(up.body.data.checks.mongodb).toBe('up');

    const down = await request(app).get('/ready-down');
    expect(down.status).toBe(503);
    expect(down.body.success).toBe(false);
    expect(down.body.error.code).toBe('NOT_READY');
  });
});

describe('P2-2-05 tessdata production behavior', () => {
  it('fails production assert when packs are missing', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'op-tess-empty-'));
    expect(() => assertTessdataPresentForProduction({ cwd: empty, dirname: empty })).toThrow(
      /tessdata/,
    );
    fs.rmSync(empty, { recursive: true, force: true });
  });

  it('passes production assert when both language packs exist', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'op-tess-ok-'));
    const dir = path.join(root, 'tessdata');
    fs.mkdirSync(dir);
    for (const lang of ['mya', 'eng']) {
      fs.writeFileSync(path.join(dir, `${lang}.traineddata.gz`), Buffer.alloc(60_000, 1));
    }
    expect(dirHasBothLanguages(dir)).toBe(true);
    expect(assertTessdataPresentForProduction({ cwd: root, dirname: root })).toBe(dir);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('does not download when allowDownload is false and packs missing', async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'op-tess-nodl-'));
    await expect(
      ensureMyanmarTessdata({ allowDownload: false, cwd: empty, dirname: empty }),
    ).rejects.toMatchObject({ code: 'OCR_LANGDATA_MISSING' });
    fs.rmSync(empty, { recursive: true, force: true });
  });
});

describe('P2-2-06 socket deployment mode', () => {
  it('allows single mode in production and rejects multi', () => {
    expect(() =>
      assertSocketIoDeploymentSafety({
        NODE_ENV: 'production',
        SOCKET_IO_DEPLOYMENT_MODE: 'single',
      }),
    ).not.toThrow();
    expect(() =>
      assertSocketIoDeploymentSafety({
        NODE_ENV: 'production',
        SOCKET_IO_DEPLOYMENT_MODE: 'multi',
      }),
    ).toThrow(/multi/);
  });
});

describe('P2-2-08 graceful shutdown deadline', () => {
  it('forces exit when shutdown hangs past the deadline', async () => {
    resetShutdownStateForTests();
    vi.useFakeTimers();
    const exits: number[] = [];
    const pending = gracefulShutdown({
      signal: 'SIGTERM',
      deadlineMs: 100,
      stopWorkers: () => undefined,
      closeMongo: () => new Promise(() => undefined), // never resolves
      exit: (code) => {
        exits.push(code);
      },
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (t) => clearTimeout(t as NodeJS.Timeout),
    });

    await vi.advanceTimersByTimeAsync(100);
    expect(exits).toEqual([1]);
    resetShutdownStateForTests();
    vi.useRealTimers();
    void pending;
  });

  it('exits 0 after successful shutdown before deadline', async () => {
    resetShutdownStateForTests();
    const exits: number[] = [];
    await gracefulShutdown({
      signal: 'SIGINT',
      deadlineMs: DEFAULT_SHUTDOWN_DEADLINE_MS,
      stopWorkers: () => undefined,
      closeMongo: async () => undefined,
      exit: (code) => {
        exits.push(code);
      },
    });
    expect(exits).toEqual([0]);
  });

  it('is idempotent', async () => {
    resetShutdownStateForTests();
    const exits: number[] = [];
    const deps = {
      signal: 'SIGTERM',
      deadlineMs: 5_000,
      stopWorkers: () => undefined,
      closeMongo: async () => undefined,
      exit: (code: number) => {
        exits.push(code);
      },
    };
    await gracefulShutdown(deps);
    await gracefulShutdown(deps);
    expect(exits).toEqual([0]);
  });
});

describe('P2-2-10 admin CORS https hardening', () => {
  it('requires https non-loopback CORS origins and PUBLIC_BASE_URL in production', () => {
    expect(() =>
      assertProductionAdminCors({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://admin.example.com',
        PUBLIC_BASE_URL: 'https://api.example.com',
      }),
    ).not.toThrow();

    expect(() =>
      assertProductionAdminCors({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'http://admin.example.com',
        PUBLIC_BASE_URL: 'https://api.example.com',
      }),
    ).toThrow(/https:\/\//);

    expect(() =>
      assertProductionAdminCors({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://127.0.0.1:5173',
        PUBLIC_BASE_URL: 'https://api.example.com',
      }),
    ).toThrow(/localhost|loopback/i);

    expect(() =>
      assertProductionAdminCors({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://admin.example.com',
      }),
    ).toThrow(/PUBLIC_BASE_URL/);
  });
});
