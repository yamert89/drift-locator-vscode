import type { OutputChannel } from 'vscode';
import { DbConnection } from '../core/types';

type OutputChannelLike = Pick<OutputChannel, 'appendLine' | 'show'>;

let outputChannel: OutputChannelLike | undefined;

function getVscodeModule():
  | {
      window?: {
        createOutputChannel?: (name: string) => OutputChannelLike;
      };
    }
  | undefined {
  try {
    // Keep logger usable in plain Node/Jest environments where `vscode` is unavailable.
    // eslint-disable-next-line @typescript-eslint/no-var-requires -- Load the optional VS Code API synchronously only when logging.
    return require('vscode') as {
      window?: {
        createOutputChannel?: (name: string) => OutputChannelLike;
      };
    };
  } catch {
    return undefined;
  }
}

function getOutputChannel(): OutputChannelLike {
  const createOutputChannel = getVscodeModule()?.window?.createOutputChannel;
  if (!createOutputChannel) {
    return {
      appendLine: (value: string) => console.log(value),
      show: () => undefined,
    };
  }

  outputChannel ??= createOutputChannel('Drift Locator');
  return outputChannel;
}

/**
 * In test environments, logError/logWarn write to console.error/console.warn
 * so Jest can surface unexpected errors more prominently.
 */
const isTestEnv =
  typeof process !== 'undefined' &&
  (process.env?.NODE_ENV === 'test' || process.env?.JEST_INTEGRATION === '1');

function getErrorOutputChannel(): OutputChannelLike {
  if (!isTestEnv) {
    return getOutputChannel();
  }
  return {
    appendLine: (value: string) => console.error(value),
    show: () => undefined,
  };
}

function getWarnOutputChannel(): OutputChannelLike {
  if (!isTestEnv) {
    return getOutputChannel();
  }
  return {
    appendLine: (value: string) => console.warn(value),
    show: () => undefined,
  };
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return '[unserializable]';
  }
}

function normalizeError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      message: error.message,
      stack: error.stack,
    };
  }

  return {
    message: typeof error === 'string' ? error : safeJson(error),
  };
}

export function sanitizeConnection(connection: DbConnection): Record<string, unknown> {
  return {
    id: connection.id,
    name: connection.name,
    host: connection.host,
    port: connection.port,
    database: connection.database,
    schema: connection.schema,
    username: connection.username,
    filePath: connection.filePath,
    savePassword: connection.savePassword,
    isValid: connection.isValid,
    dbType: connection.dbType,
  };
}

function appendError(message: string, meta?: unknown): void {
  const timestamp = new Date().toISOString();
  const suffix = meta === undefined ? '' : ` ${safeJson(meta)}`;
  getErrorOutputChannel().appendLine(`[${timestamp}] [ERROR] ${message}${suffix}`);
}

function appendWarn(message: string, meta?: unknown): void {
  const timestamp = new Date().toISOString();
  const suffix = meta === undefined ? '' : ` ${safeJson(meta)}`;
  getWarnOutputChannel().appendLine(`[${timestamp}] [WARN] ${message}${suffix}`);
}

export function logWarn(message: string, error?: unknown, meta?: unknown): void {
  const normalized = error === undefined ? undefined : normalizeError(error);
  appendWarn(message, {
    ...((meta as Record<string, unknown> | undefined) ?? {}),
    ...(normalized ?? {}),
  });
}

export function logError(message: string, error?: unknown, meta?: unknown): void {
  const normalized = error === undefined ? undefined : normalizeError(error);
  appendError(message, {
    ...((meta as Record<string, unknown> | undefined) ?? {}),
    ...(normalized ?? {}),
  });
}

export function showLogs(preserveFocus = true): void {
  getOutputChannel().show(preserveFocus);
}
