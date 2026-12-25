import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cliDataListSchema,
  cliDataPathSchema,
  cliDataShowSchema,
  cliDoctorSchema,
  cliEventSchema,
  cliLogsSchema,
  cliVersionInfoSchema,
  datasetNotFoundErrorSchema,
  logNotFoundErrorSchema,
  cliSourcesSchema,
  sourceRequiredErrorSchema,
} from "../../src/core/cli-types.js";

const require = createRequire(import.meta.url);
const { version: PKG_VERSION } = require("../../package.json") as {
  version: string;
};

const mockListAvailableSources = vi.fn();
const mockDetectPersonalServerTarget = vi.fn();
const mockIngestResult = vi.fn();
const mockResolvePersonalServerAuthConfig = vi.fn();
const mockCreatePersonalServerClient = vi.fn();
const mockReadCliState = vi.fn();
const mockReadCliConfig = vi.fn();
const mockUpdateCliConfig = vi.fn();
const mockUpdateSourceState = vi.fn();
const exportAccount = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
function ownedReceipt(resultPath: string, address = exportAccount) {
  return {
    version: 1,
    id: "accepted-export",
    path: resultPath,
    sha256: "a".repeat(64),
    owner: { accountUrl: "https://account.vana.org", address },
  };
}
function selectExportAccount() {
  mockReadFileSync.mockReturnValue(
    JSON.stringify({
      account: {
        address: exportAccount,
        session_token: "fake-account-token",
        expires_at: "2999-01-01T00:00:00Z",
      },
      personal_server: null,
    }),
  );
}
const mockRecordScheduledRun = vi.fn();
const mockConfirm = vi.fn();
const mockInput = vi.fn();
const mockPassword = vi.fn();
const mockSelect = vi.fn();
const mockSearchSelect = vi.fn();
const mockReaddir = vi.fn();
// Never read or stop the real servers vana runs on this machine.
const mockRunningCliServers = vi.fn((): unknown[] | undefined => undefined);
const mockListServerDataDirs = vi.fn<
  (network?: string) => unknown[] | undefined
>(() => undefined);
const mockStopLocalServer = vi.fn(async () => "stopped");
// Never ask the real gateway for an owner's registrations.
const mockLookupRegisteredServers = vi.fn<
  (owner: string) => Promise<unknown[]>
>(async () => []);
const mockStopTunnelClients = vi.fn<(dir: string) => Promise<number[]>>(
  async () => [],
);
const mockReadFile = vi.fn();
const mockReadFileSync = vi.fn();
const mockExistsSync = vi.fn();
const mockCreateCliTelemetrySession = vi.fn();
const mockFlushTelemetryOutbox = vi.fn();
const mockGetTelemetryStatus = vi.fn();
const mockSetTelemetryEnabled = vi.fn();
const mockSetActiveTelemetrySession = vi.fn();
const mockGetActiveTelemetrySession = vi.fn();
const mockTrackActiveTelemetryEvent = vi.fn();
const telemetrySessionState = {
  session: null as null | {
    trackCliEvent: ReturnType<typeof vi.fn>;
    trackCustomEvent: ReturnType<typeof vi.fn>;
    markCommandResult: ReturnType<typeof vi.fn>;
    persist: ReturnType<typeof vi.fn>;
    flush: ReturnType<typeof vi.fn>;
  },
  createdSession: null as null | {
    trackCliEvent: ReturnType<typeof vi.fn>;
    trackCustomEvent: ReturnType<typeof vi.fn>;
    markCommandResult: ReturnType<typeof vi.fn>;
    persist: ReturnType<typeof vi.fn>;
    flush: ReturnType<typeof vi.fn>;
  },
};

class ExitPromptError extends Error {
  name = "ExitPromptError";
}

let runtimeState = "installed";
let fetchConnectorResult = {
  connectorPath: "/tmp/connectors/valve/steam-playwright.js",
  logPath: "/tmp/logs/fetch.log",
};
let runConnectorEvents: Array<Record<string, unknown>> = [];
let managedFetchCalls = 0;
let pdppRuntimeOptions: Array<Record<string, unknown>> = [];
let pdppRunConnectorEvents: Array<Record<string, unknown>> = [];
const mockRunSelfHostedLoginFlow = vi.fn();
const mockRunDeviceCodeFlow = vi.fn();
const mockSaveCredentials = vi.fn();
const mockFindRunningServers = vi.fn();
const mockStashPersonalServerSession = vi.fn(async () => true);
const mockTakeStashedPersonalServerSession = vi.fn(
  async (): Promise<unknown> => null,
);
const mockLoadCredentials = vi.fn(() => null);

vi.mock("../../src/runtime/index.js", () => ({
  findDataConnectorsDir: vi.fn(() => "/tmp/data-connectors"),
  ManagedPlaywrightRuntime: class {
    get installSummary() {
      return {
        lines: ["Connector runner", "Chromium browser engine"],
        phase: "Installing browser engine (one time, ~150MB)",
      };
    }

    get capabilities() {
      return {
        supportsHeaded: true,
        supportsManagedProfiles: true,
        supportsScreenshots: true,
      };
    }

    get state() {
      return runtimeState;
    }

    get runtimePath() {
      return runtimeState === "installed" ? "/tmp/playwright/chrome" : null;
    }

    async ensureInstalled() {
      runtimeState = "installed";
      return {
        runtime: "installed",
        runtimePath: "/tmp/playwright/chrome",
        logPath: "/tmp/logs/setup.log",
      };
    }

    async fetchConnector() {
      managedFetchCalls += 1;
      return fetchConnectorResult;
    }

    async *runConnector(options?: {
      noInput?: boolean;
      onNeedInput?: (payload: {
        message?: string;
        fields: string[];
      }) => Promise<Record<string, string>>;
    }) {
      for (const event of runConnectorEvents) {
        if (
          event.type === "needs-input" &&
          !options?.noInput &&
          options?.onNeedInput
        ) {
          await options.onNeedInput({
            message:
              typeof event.message === "string" ? event.message : undefined,
            fields: Array.isArray(event.fields)
              ? event.fields.filter(
                  (field): field is string => typeof field === "string",
                )
              : [],
          });
          continue;
        }
        yield event;
      }
    }
  },
}));

// The Collection Profile runtime, recording how connect constructed it so a
// test can tell a saved local connector was chosen over the legacy runtime.
vi.mock("../../src/pdpp/runtime.js", () => ({
  PdppRuntime: class {
    readonly kind = "pdpp";
    constructor(options: Record<string, unknown>) {
      pdppRuntimeOptions.push(options);
    }

    get installSummary() {
      return { lines: ["Node.js 24"], phase: "Installing Node.js 24" };
    }

    get state() {
      return "installed";
    }

    async ensureInstalled() {
      return { runtime: "installed", runtimePath: "/tmp/node" };
    }

    async fetchConnector(source: string) {
      return {
        connectorPath: `/abs/data-connectors/connectors/${source}/index.ts`,
        logPath: "/tmp/logs/fetch-pdpp.log",
        version: "0.1.0",
        localPath: "/abs/data-connectors",
      };
    }

    async *runConnector() {
      for (const event of pdppRunConnectorEvents) {
        yield event;
      }
    }
  },
}));

const mockReadCachedConnectorMetadata = vi.fn();

vi.mock("../../src/connectors/registry.js", () => ({
  listAvailableSources: mockListAvailableSources,
  readCachedConnectorMetadata: mockReadCachedConnectorMetadata,
}));

vi.mock("@inquirer/prompts", () => ({
  Separator: class {
    type = "separator";
    separator: string;

    constructor(separator = "") {
      this.separator = separator;
    }
  },
  confirm: mockConfirm,
  input: mockInput,
  password: mockPassword,
  select: mockSelect,
}));

// The EOF guard has its own tests (prompts.test.ts); here every prompt is
// the bare mock, so assertions see exactly the config a call site passed.
vi.mock("../../src/cli/prompts.js", async () => ({
  ...(await vi.importActual<object>("../../src/cli/prompts.js")),
  confirm: mockConfirm,
  input: mockInput,
  password: mockPassword,
}));

vi.mock("../../src/personal-server/local/server.js", async () => ({
  ...(await vi.importActual<object>(
    "../../src/personal-server/local/server.js",
  )),
  // Never probe the real localhost ports from a test.
  findRunningServers: mockFindRunningServers,
}));

vi.mock("../../src/personal-server/local/data-dir.js", async () => {
  const actual = await vi.importActual<
    typeof import("../../src/personal-server/local/data-dir.js")
  >("../../src/personal-server/local/data-dir.js");
  return {
    ...actual,
    runningCliServers: (network: "moksha" | "mainnet") =>
      mockRunningCliServers() ?? actual.runningCliServers(network),
    listServerDataDirs: (network: "moksha" | "mainnet") =>
      mockListServerDataDirs(network) ?? actual.listServerDataDirs(network),
  };
});

vi.mock("../../src/personal-server/local/detach.js", async () => ({
  ...(await vi.importActual<object>(
    "../../src/personal-server/local/detach.js",
  )),
  stopLocalServer: mockStopLocalServer,
}));

vi.mock("../../src/personal-server/registered.js", async () => ({
  ...(await vi.importActual<object>("../../src/personal-server/registered.js")),
  lookupRegisteredServers: mockLookupRegisteredServers,
}));

vi.mock("../../src/personal-server/local/tunnel-process.js", async () => ({
  ...(await vi.importActual<object>(
    "../../src/personal-server/local/tunnel-process.js",
  )),
  // Never look for, or stop, a real frpc from a test.
  stopTunnelClients: mockStopTunnelClients,
}));

vi.mock("../../src/cli/search-select.js", () => ({
  searchSelect: mockSearchSelect,
}));

vi.mock("../../src/skills/index.js", () => ({
  listAvailableSkills: vi.fn().mockResolvedValue([]),
  readSkillContent: vi.fn(),
  installSkill: vi.fn().mockResolvedValue({
    installedPath: "/tmp/skills",
    installedPaths: ["/tmp/skills"],
  }),
  readInstalledSkills: vi.fn().mockResolvedValue([]),
  fetchSkillToCache: vi.fn(),
  getSkillsCacheDir: vi.fn(() => "/tmp/.vana/skills"),
  findSkillsDir: vi.fn(() => null),
  getClaudeSkillsDir: vi.fn(() => "/tmp/.claude/skills"),
  getAgentsSkillsDir: vi.fn(() => "/tmp/.agents/skills"),
  getSkillInstallDirs: vi.fn(() => ["/tmp/.agents/skills"]),
  isClaudeCodeInstalled: vi.fn(() => false),
}));

vi.mock("../../src/personal-server/index.js", async () => {
  const actual = await vi.importActual<object>(
    "../../src/personal-server/index.js",
  );
  return {
    ...actual,
    detectPersonalServerTarget: mockDetectPersonalServerTarget,
    ingestResult: mockIngestResult,
    resolvePersonalServerAuthConfig: mockResolvePersonalServerAuthConfig,
  };
});

vi.mock("../../src/personal-server/client.js", () => ({
  createPersonalServerClient: mockCreatePersonalServerClient,
}));

vi.mock("../../src/core/index.js", async () => {
  const actual = await vi.importActual<object>("../../src/core/index.js");
  return {
    ...actual,
    readCliState: mockReadCliState,
    readCliConfig: mockReadCliConfig,
    updateCliConfig: mockUpdateCliConfig,
    updateSourceState: mockUpdateSourceState,
    recordScheduledRun: mockRecordScheduledRun,
    getBrowserProfilesDir: vi.fn(() => "/tmp/browser-profiles"),
    getSourceResultPath: vi.fn((s: string) => `/tmp/.vana/results/${s}.json`),
    rotateResult: vi.fn(),
  };
});

vi.mock("../../src/cli/telemetry.js", () => ({
  createCliTelemetrySession: mockCreateCliTelemetrySession,
  flushTelemetryOutbox: mockFlushTelemetryOutbox,
  getTelemetryStatus: mockGetTelemetryStatus,
  setTelemetryEnabled: mockSetTelemetryEnabled,
  setActiveTelemetrySession: mockSetActiveTelemetrySession,
  getActiveTelemetrySession: mockGetActiveTelemetrySession,
  trackActiveTelemetryEvent: mockTrackActiveTelemetryEvent,
}));

vi.mock("../../src/cli/auth.js", async () => {
  const actual = await vi.importActual<object>("../../src/cli/auth.js");
  return {
    ...actual,
    runDeviceCodeFlow: mockRunDeviceCodeFlow,
    runSelfHostedLoginFlow: mockRunSelfHostedLoginFlow,
    saveCredentials: mockSaveCredentials,
    stashPersonalServerSession: mockStashPersonalServerSession,
    takeStashedPersonalServerSession: mockTakeStashedPersonalServerSession,
    // Default to the real implementation; individual tests override it with
    // mockReturnValueOnce when they need a specific credential state.
    loadCredentials: (...args: unknown[]) =>
      mockLoadCredentials(...(args as [])) ??
      (
        actual as {
          loadCredentials: (...a: unknown[]) => unknown;
        }
      ).loadCredentials(...args),
  };
});

vi.mock("node:fs", () => ({
  default: {
    existsSync: mockExistsSync,
    readFileSync: mockReadFileSync,
  },
}));

vi.mock("node:fs/promises", () => ({
  default: {
    readdir: mockReaddir,
    readFile: mockReadFile,
  },
}));

describe("runCli", () => {
  let stdout = "";
  let stderr = "";
  let writeSpy: ReturnType<typeof vi.spyOn>;
  let stderrSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    stdout = "";
    stderr = "";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network unavailable in test")),
    );
    writeSpy = vi.spyOn(process.stdout, "write").mockImplementation(((
      chunk: string | Uint8Array,
    ) => {
      stdout += chunk.toString();
      return true;
    }) as typeof process.stdout.write);
    stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(((
      chunk: string | Uint8Array,
    ) => {
      stderr += chunk.toString();
      return true;
    }) as typeof process.stderr.write);

    mockListAvailableSources.mockReset();
    mockReadCachedConnectorMetadata.mockReset();
    mockReadCachedConnectorMetadata.mockResolvedValue(null);
    mockDetectPersonalServerTarget.mockReset();
    mockIngestResult.mockReset();
    mockReadCliState.mockReset();
    mockResolvePersonalServerAuthConfig.mockReset();
    mockCreatePersonalServerClient.mockReset();
    mockUpdateSourceState.mockReset();
    mockUpdateSourceState.mockResolvedValue(true);
    mockRecordScheduledRun.mockReset();
    mockRecordScheduledRun.mockResolvedValue(undefined);
    mockUpdateCliConfig.mockReset();
    mockUpdateCliConfig.mockResolvedValue(undefined);
    mockReadCliConfig.mockReset();
    mockReadCliConfig.mockResolvedValue({});
    managedFetchCalls = 0;
    pdppRuntimeOptions = [];
    pdppRunConnectorEvents = [];
    mockConfirm.mockReset();
    mockStashPersonalServerSession.mockReset();
    mockStashPersonalServerSession.mockResolvedValue(true);
    mockTakeStashedPersonalServerSession.mockReset();
    mockTakeStashedPersonalServerSession.mockResolvedValue(null);
    mockFindRunningServers.mockReset();
    mockFindRunningServers.mockResolvedValue([]);
    mockSelect.mockReset();
    mockSearchSelect.mockReset();
    mockInput.mockReset();
    mockPassword.mockReset();
    mockReaddir.mockReset();
    mockRunningCliServers.mockReset();
    mockRunningCliServers.mockReturnValue(undefined);
    mockListServerDataDirs.mockReset();
    mockListServerDataDirs.mockReturnValue(undefined);
    mockStopLocalServer.mockReset();
    mockStopLocalServer.mockResolvedValue("stopped");
    mockStopTunnelClients.mockReset();
    mockLookupRegisteredServers.mockReset();
    mockLookupRegisteredServers.mockResolvedValue([]);
    mockStopTunnelClients.mockResolvedValue([]);
    mockReadFile.mockReset();
    mockReadFileSync.mockReset();
    mockExistsSync.mockReset();
    mockCreateCliTelemetrySession.mockReset();
    mockFlushTelemetryOutbox.mockReset();
    mockGetTelemetryStatus.mockReset();
    mockSetTelemetryEnabled.mockReset();
    mockSetActiveTelemetrySession.mockReset();
    mockGetActiveTelemetrySession.mockReset();
    mockTrackActiveTelemetryEvent.mockReset();
    telemetrySessionState.session = null;
    telemetrySessionState.createdSession = null;

    runtimeState = "installed";
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/valve/steam-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [];

    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "unavailable",
      url: null,
    });
    mockIngestResult.mockResolvedValue([
      { type: "ingest-skipped", reason: "personal_server_unavailable" },
    ]);
    mockResolvePersonalServerAuthConfig.mockReturnValue(undefined);
    mockCreatePersonalServerClient.mockReturnValue({
      listScopes: vi.fn().mockResolvedValue([]),
    });
    mockReadCliState.mockResolvedValue({ version: 1, sources: {} });
    mockConfirm.mockResolvedValue(true);
    mockSelect.mockResolvedValue("github");
    mockSearchSelect.mockResolvedValue("github");
    mockInput.mockResolvedValue("testuser");
    mockPassword.mockResolvedValue("testpass");
    mockReaddir.mockRejectedValue(new Error("missing"));
    mockReadFile.mockRejectedValue(new Error("missing"));
    mockReadFileSync.mockImplementation(() => {
      throw new Error("missing");
    });
    mockExistsSync.mockReturnValue(false);
    const mockTelemetrySession = {
      trackCliEvent: vi.fn(),
      trackCustomEvent: vi.fn(),
      markCommandResult: vi.fn(),
      persist: vi.fn().mockResolvedValue(undefined),
      flush: vi.fn().mockResolvedValue(undefined),
    };
    telemetrySessionState.session = mockTelemetrySession;
    telemetrySessionState.createdSession = mockTelemetrySession;
    mockCreateCliTelemetrySession.mockResolvedValue(mockTelemetrySession);
    mockFlushTelemetryOutbox.mockResolvedValue(undefined);
    mockGetTelemetryStatus.mockResolvedValue({
      enabled: true,
      mode: "normal",
      reason: "default",
      installId: "inst_test",
      endpoint: "https://telemetry.opendatalabs.com/v1/cli/events",
      queuedBatches: 0,
    });
    mockSetTelemetryEnabled.mockResolvedValue(undefined);
    mockSetActiveTelemetrySession.mockImplementation((session) => {
      telemetrySessionState.session = session;
    });
    mockGetActiveTelemetrySession.mockImplementation(
      () => telemetrySessionState.session,
    );
    mockRunDeviceCodeFlow.mockReset();
    mockRunSelfHostedLoginFlow.mockReset();
    mockSaveCredentials.mockReset();
    mockSaveCredentials.mockResolvedValue(undefined);
    process.exitCode = 0;
  });

  afterEach(() => {
    writeSpy.mockRestore();
    stderrSpy.mockRestore();
    vi.clearAllMocks();
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function readyToCollect(): void {
    mockLoadCredentials.mockReturnValue(null);
    mockReadFileSync.mockImplementation((file: string) => {
      if (!/auth(?:\..+)?\.json$/.test(String(file)))
        throw new Error("missing");
      return JSON.stringify({
        account: {
          address: exportAccount,
          session_token: "account-session",
          expires_at: "2999-01-01T00:00:00.000Z",
        },
        personal_server: {
          url: "http://localhost:8080",
          session_token: "server-session",
          expires_at: "2999-01-01T00:00:00.000Z",
        },
      });
    });
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "config",
      health: { owner: exportAccount, status: "ok", version: "1", uptime: 1 },
    });
    mockResolvePersonalServerAuthConfig.mockReturnValue({
      type: "bearerToken",
      token: "server-session",
    });
  }

  function normalizeRenderedTimestamps(output: string): string {
    return output.replace(/Updated: .+/g, "Updated: <timestamp>");
  }

  async function atTerminal<T>(action: () => Promise<T>): Promise<T> {
    const streams = [process.stdin, process.stdout, process.stderr];
    const descriptors = streams.map((stream) =>
      Object.getOwnPropertyDescriptor(stream, "isTTY"),
    );
    streams.forEach((stream) =>
      Object.defineProperty(stream, "isTTY", {
        configurable: true,
        value: true,
      }),
    );
    try {
      return await action();
    } finally {
      streams.forEach((stream, i) => {
        if (descriptors[i])
          Object.defineProperty(stream, "isTTY", descriptors[i]!);
        else Reflect.deleteProperty(stream, "isTTY");
      });
    }
  }

  it("stops before provider access when the signed-in owner has no ready server", async () => {
    readyToCollect();
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "unavailable",
      url: null,
      source: null,
      health: null,
    });
    const { runCli } = await import("../../src/cli/index.js");
    expect(await runCli(["node", "vana", "connect", "github", "--json"])).toBe(
      5,
    );
    expect(managedFetchCalls).toBe(0);
    expect(mockPassword).not.toHaveBeenCalled();
    expect(JSON.parse(stdout.trim())).toMatchObject({
      reason: "personal_server_unavailable",
      remedy: expect.stringContaining("vana server start"),
    });
  });

  it("returns a usable recovery for an env session with no verified owner", async () => {
    vi.stubEnv("VANA_SESSION_TOKEN", "synthetic-session");
    const { runCli } = await import("../../src/cli/index.js");
    expect(await runCli(["node", "vana", "connect", "github", "--json"])).toBe(
      7,
    );
    expect(JSON.parse(stdout.trim())).toMatchObject({
      reason: "vana_owner_unknown",
      remedy: expect.stringContaining("VANA_SESSION_TOKEN"),
    });
    expect(managedFetchCalls).toBe(0);
    expect(mockRunDeviceCodeFlow).not.toHaveBeenCalled();
  });

  it("recovers Account sign-in without losing an explicit Personal Server destination", async () => {
    vi.stubEnv("VANA_PS_URL", "http://localhost:8080");
    vi.stubEnv("VANA_PERSONAL_SERVER_URL", "http://localhost:9090");
    const { runCli } = await import("../../src/cli/index.js");
    expect(await runCli(["node", "vana", "connect", "github", "--json"])).toBe(
      7,
    );
    const outcome = JSON.parse(stdout.trim());
    const envPrefix = process.platform === "win32" ? "$env:" : "";
    expect(outcome.remedy).toContain(`${envPrefix}VANA_PS_URL=''`);
    expect(outcome.remedy).toContain(`${envPrefix}VANA_PERSONAL_SERVER_URL=''`);
    expect(outcome.message.split("Then retry:")[1]).toContain(
      `${envPrefix}VANA_PS_URL='http://localhost:8080'`,
    );
    expect(outcome.message.split("Then retry:")[1]).toContain(
      `${envPrefix}VANA_PERSONAL_SERVER_URL='http://localhost:9090'`,
    );
    expect(managedFetchCalls).toBe(0);
  });

  it("signs in before source authentication and attributes the saved result to that account", async () => {
    const stages: string[] = [];
    const credentials = {
      account: {
        address: exportAccount,
        session_token: "synthetic-account",
        expires_at: "2999-01-01T00:00:00.000Z",
      },
      personal_server: {
        url: "http://localhost:8080",
        session_token: "synthetic-server",
        expires_at: "2999-01-01T00:00:00.000Z",
      },
    };
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      stages.push("vana-sign-in");
      callbacks.onCode(
        "TEST-CODE",
        "https://account.vana.org/device?user_code=TEST-CODE",
      );
      await callbacks.onAuthorized(credentials);
      return credentials;
    });
    mockSaveCredentials.mockImplementation(async (saved) => {
      mockReadFileSync.mockReturnValue(JSON.stringify(saved));
    });
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "config",
      health: { owner: exportAccount, status: "ok", version: "1", uptime: 1 },
    });
    mockResolvePersonalServerAuthConfig.mockReturnValue({
      type: "bearerToken",
      token: "synthetic-server",
    });
    mockCreatePersonalServerClient.mockReturnValue({
      listScopes: async () => {
        stages.push("server-ready");
        return [];
      },
    });
    mockPassword.mockImplementation(async () => {
      stages.push("source-secret");
      return "synthetic-secret";
    });
    runConnectorEvents = [
      {
        type: "needs-input",
        source: "github",
        fields: ["password"],
        message: "Source credential",
      },
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/synthetic-collection.json",
      },
    ];
    mockReadFile.mockResolvedValue(
      JSON.stringify({ profile: { id: "synthetic" } }),
    );
    mockIngestResult.mockImplementation(async () => {
      stages.push("save");
      return [{ type: "ingest-complete", source: "github" }];
    });
    const { runCli } = await import("../../src/cli/index.js");
    expect(
      await atTerminal(() => runCli(["node", "vana", "connect", "github"])),
    ).toBe(0);
    expect(stages).toEqual([
      "vana-sign-in",
      "server-ready",
      "source-secret",
      "save",
    ]);
    expect(mockIngestResult.mock.calls[0]?.[3]).toMatchObject({
      export: { receipt: { owner: { address: exportAccount } } },
    });
    expect(stderr).toContain("Sign in to save your GitHub data.");
    expect(stderr).toContain("The code is filled in; choose Continue.");
    expect(stderr).not.toContain("synthetic-secret");
    expect(stdout).not.toContain("synthetic-secret");
  });

  it("carries a missing-source search directly to the guide without sign-in or skill installation", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockSearchSelect.mockResolvedValueOnce({ missingSource: "Readwise" });
    mockSelect.mockResolvedValueOnce("build");
    const { runCli } = await import("../../src/cli/index.js");
    expect(await atTerminal(() => runCli(["node", "vana", "connect"]))).toBe(0);
    expect(mockInput).not.toHaveBeenCalled();
    expect(mockRunDeviceCodeFlow).not.toHaveBeenCalled();
    expect(managedFetchCalls).toBe(0);
    expect(stdout).toContain("Build a Readwise connector");
    expect(stdout).toContain("/skills/create-connector/SKILL.md");
    expect(stdout).not.toContain("#build-a-missing");
    const skills = await import("../../src/skills/index.js");
    expect(skills.installSkill).not.toHaveBeenCalled();
  });

  it("lets a missing-source user choose another source before any account preparation", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockSearchSelect
      .mockResolvedValueOnce({ missingSource: "Readwise" })
      .mockRejectedValueOnce(new ExitPromptError());
    mockSelect.mockResolvedValueOnce("back");
    const { runCli } = await import("../../src/cli/index.js");
    expect(await atTerminal(() => runCli(["node", "vana", "connect"]))).toBe(1);
    expect(mockSearchSelect).toHaveBeenCalledTimes(2);
    expect(mockRunDeviceCodeFlow).not.toHaveBeenCalled();
  });

  it("requires Vana sign-in before fetching a connector or requesting source credentials", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "connect",
      "github",
      "--json",
      "--no-input",
    ]);
    expect(exitCode).toBe(7);
    expect(managedFetchCalls).toBe(0);
    expect(mockInput).not.toHaveBeenCalled();
    expect(mockPassword).not.toHaveBeenCalled();
    expect(mockUpdateSourceState).not.toHaveBeenCalled();
    expect(stdout).toContain('"reason":"vana_sign_in_required"');
    expect(stdout).toContain("vana login");
  });

  it("lists available sources in json mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub" },
      { id: "steam", name: "Steam" },
    ]);
    mockReaddir
      .mockResolvedValueOnce([
        {
          isDirectory: () => true,
          name: "github",
        },
      ])
      .mockResolvedValueOnce(["github-playwright.js"]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "sources", "--json"]);
    const parsed = cliSourcesSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed).toEqual({
      count: 2,
      recommendedSource: {
        id: "github",
        name: "GitHub",
        installed: false,
        dataState: "none",
        lastRunOutcome: null,
        sessionPresent: false,
      },
      nextSteps: [
        "Connect GitHub with `vana connect github`.",
        "Or browse the guided picker with `vana connect`.",
      ],
      summary: {
        connectedCount: 0,
        readyCount: 2,
        manualCount: 0,
        installedCount: 0,
      },
      sources: [
        {
          id: "github",
          name: "GitHub",
          installed: false,
          dataState: "none",
          lastRunOutcome: null,
          sessionPresent: false,
        },
        {
          id: "steam",
          name: "Steam",
          installed: false,
          lastRunOutcome: null,
          sessionPresent: false,
        },
      ],
    });
  });

  it("prints structured status output in json mode", async () => {
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        steam: {
          sessionPresent: true,
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
        },
      },
    });
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status", "--json"]);
    const parsed = JSON.parse(stdout);

    expect(exitCode).toBe(0);
    expect(parsed).toMatchObject({
      runtime: "installed",
      personalServer: "available",
      personalServerUrl: "http://localhost:8080",
      sources: {
        connected: 1,
        needsAttention: 0,
      },
      next: expect.stringContaining("vana data show steam"),
    });
  });

  describe("owner identity", () => {
    const address = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    beforeEach(() => {
      vi.stubEnv("VANA_ENV", "dev");
      mockReadFileSync.mockReturnValue(
        JSON.stringify({
          account: {
            address,
            session_token: "private-account-session",
            expires_at: "2999-01-01T00:00:00Z",
          },
          personal_server: null,
        }),
      );
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          Response.json({
            email: "owner@example.com",
            primary_wallet_address: address,
          }),
        ),
      );
    });

    afterEach(() => vi.unstubAllGlobals());

    it("whoami shows the Account email, wallet and environment without exposing the session", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli(["node", "vana", "whoami", "--network", "moksha"]),
      ).toBe(0);
      expect(stdout).toContain("owner@example.com");
      expect(stdout).toContain(address);
      expect(stdout).toContain("https://account-dev.vana.org");
      expect(stdout).toContain("moksha");
      expect(stdout).toContain("Not reported by Account");
      expect(stdout + stderr).not.toContain("private-account-session");
    });

    it("status uses local identity without an Account profile request", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      await runCli(["node", "vana", "status", "--network", "moksha", "--json"]);
      expect(JSON.parse(stdout).auth).toMatchObject({
        authenticated: true,
        authentication: "account",
        address,
        email: null,
        profileStatus: "not_requested",
      });
      expect(fetch).not.toHaveBeenCalled();
    });

    it.each(["whoami", "status"])(
      "%s distinguishes a server-only login in human and JSON output",
      async (command) => {
        mockReadFileSync.mockReturnValue(
          JSON.stringify({
            account: {
              address,
              session_token: "",
              expires_at: "2999-01-01T00:00:00Z",
            },
            personal_server: {
              url: "https://self-hosted.example.test",
              session_token: "private-server-session",
              expires_at: "2999-01-01T00:00:00Z",
            },
          }),
        );
        const { runCli } = await import("../../src/cli/index.js");
        await runCli(["node", "vana", command]);
        expect(stdout).toContain("Personal Server session only");
        expect(stdout).not.toContain("Authenticated (expires");
        stdout = "";
        await runCli(["node", "vana", command, "--json"]);
        const payload = JSON.parse(stdout);
        expect(command === "status" ? payload.auth : payload).toMatchObject({
          authenticated: false,
          authentication: "personal_server",
          address,
        });
        expect(stdout + stderr).not.toContain("private-server-session");
        expect(fetch).not.toHaveBeenCalled();
      },
    );

    it("whoami emits a single machine-readable owner identity", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli([
          "node",
          "vana",
          "whoami",
          "--network",
          "moksha",
          "--json",
        ]),
      ).toBe(0);
      expect(JSON.parse(stdout)).toMatchObject({
        authenticated: true,
        address,
        email: "owner@example.com",
        loginMethod: null,
        accountUrl: "https://account-dev.vana.org",
        network: "moksha",
      });
      expect(stdout + stderr).not.toContain("private-account-session");
    });
  });

  it("self-hosted login saves credentials and refreshes the active personal server URL", async () => {
    mockRunSelfHostedLoginFlow.mockResolvedValue({
      server: "http://localhost:8080",
      address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
      session_token: "vana_ps_test_token",
      expires_at: "2026-04-22T19:25:14.420Z",
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "login",
      "--server",
      "http://localhost:8080",
    ]);

    expect(exitCode).toBe(0);
    expect(mockSaveCredentials).toHaveBeenCalledWith({
      account: {
        address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
        session_token: "",
        expires_at: "2026-04-22T19:25:14.420Z",
      },
      personal_server: {
        url: "http://localhost:8080",
        session_token: "vana_ps_test_token",
        expires_at: "2026-04-22T19:25:14.420Z",
      },
    });
    expect(mockUpdateCliConfig).toHaveBeenCalledWith({
      personalServerUrl: "http://localhost:8080",
    });
  });

  it("renders self-hosted login as a flow transcript", async () => {
    mockRunSelfHostedLoginFlow.mockImplementation(
      async (_serverUrl: string, onLoginUrl: (url: string) => void) => {
        onLoginUrl("http://localhost:8080/auth/device/approve?session=abc");
        return {
          server: "http://localhost:8080",
          address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
          session_token: "vana_ps_test_token",
          expires_at: "2026-04-22T19:25:14.420Z",
        };
      },
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "login",
      "--server",
      "http://localhost:8080",
    ]);

    expect(exitCode).toBe(0);
    expect(stderr).toContain("Log in to http://localhost:8080");
    expect(stderr).toContain("Open");
    expect(stderr).toContain(
      "http://localhost:8080/auth/device/approve?session=abc",
    );
    expect(stderr).toContain("Logged in to http://localhost:8080");
    expect(stderr).toContain("Credentials saved to ~/.vana/auth.json");
    expect(stderr).not.toContain("!");
    expect(stderr).not.toContain("Logging in to http://localhost:8080...");
  });

  it("renders cloud login as a flow transcript", async () => {
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      callbacks.onCode(
        "ABCD-EFGH",
        "https://account.vana.org/auth/device/approve",
      );
      callbacks.onWaiting();
      const creds = {
        account: {
          address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
          session_token: "vana_account_session",
          expires_at: "2026-04-22T19:25:14.420Z",
        },
        personal_server: {
          url: "https://0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266.myvana.app",
          session_token: "vana_ps_session",
          expires_at: "2026-04-22T19:25:14.420Z",
        },
      };
      await callbacks.onAuthorized(creds);
      return creds;
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "login"]);

    expect(exitCode).toBe(0);
    expect(stderr).toContain("Log in to Vana");
    expect(stderr).toContain("Open");
    expect(stderr).toContain("https://account.vana.org/auth/device/approve");
    expect(stderr).toContain("Enter");
    expect(stderr).toContain("ABCD-EFGH");
    expect(stderr).toContain("Logged in as 0xf39F...266");
    expect(stderr).toContain("Personal Server:");
    expect(stderr).toContain("Credentials saved to ~/.vana/auth.json");
    expect(stderr).not.toContain("!");
    expect(stderr).not.toContain("Logging in to Vana...");
  });

  it("passes an explicit OAuth client ID to cloud login", async () => {
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      const creds = {
        account: {
          address: "vana-account",
          session_token: "vana_account_session",
          expires_at: "2026-04-22T19:25:14.420Z",
        },
        personal_server: null,
      };
      await callbacks.onAuthorized(creds);
      return creds;
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "login",
      "--client-id",
      "custom-cli",
    ]);

    expect(exitCode).toBe(0);
    expect(mockRunDeviceCodeFlow).toHaveBeenCalledWith(expect.any(Object), {
      clientId: "custom-cli",
      // No TTY under the test runner, so the flow must not take over a
      // browser: a second tab on a one-time code makes one of them fail.
      openBrowser: false,
    });
  });

  it("does not open a browser when the caller asked for a URL instead", async () => {
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      const creds = {
        account: {
          address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
          session_token: "vana_account_session",
          expires_at: "2026-04-22T19:25:14.420Z",
        },
        personal_server: null,
      };
      await callbacks.onAuthorized(creds);
      return creds;
    });

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "login", "--json"]);

    expect(mockRunDeviceCodeFlow).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ openBrowser: false }),
    );
  });

  it("keeps a pinned Personal Server URL when the same/no prior account logs in without PS info", async () => {
    // The prod token flow never carries PS info, so its absence proves
    // nothing; only an account switch clears the pin.
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      const creds = {
        account: {
          address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
          session_token: "vana_account_session",
          expires_at: "2026-04-22T19:25:14.420Z",
        },
        personal_server: null,
      };
      await callbacks.onAuthorized(creds);
      return creds;
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "login"]);

    expect(exitCode).toBe(0);
    expect(mockUpdateCliConfig).not.toHaveBeenCalledWith({
      personalServerUrl: undefined,
    });
    expect(stderr).toContain("No Personal Server found for this account yet.");
    expect(stderr).toContain("vana server set-url");
  });

  describe("after a fresh login, with this account's server not running", () => {
    const OWNER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
    beforeEach(() => {
      mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
        const creds = {
          account: {
            address: OWNER,
            session_token: "vana_account_session",
            expires_at: "2099-01-01T00:00:00.000Z",
          },
          personal_server: null,
        };
        await callbacks.onAuthorized(creds);
        return creds;
      });
    });

    it("says it is not running when its data dir is here", async () => {
      mockListServerDataDirs.mockImplementation(
        (network?: string) =>
          (network === "mainnet"
            ? [
                {
                  dir: `/ps/mainnet/${OWNER}`,
                  owner: OWNER.toLowerCase(),
                  identity: "0x1111111111111111111111111111111111111111",
                  pid: null,
                },
              ]
            : []) as unknown[],
      );
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login"])).toBe(0);
      expect(stderr).toContain("Your Personal Server is not running.");
      expect(stderr).toContain("vana server start");
      expect(stderr).not.toContain("No Personal Server found");
      expect(stderr).not.toContain("vana server set-url");
      expect(mockLookupRegisteredServers).not.toHaveBeenCalled();
    });

    it("says it is not running when the gateway lists its registration", async () => {
      mockLookupRegisteredServers.mockResolvedValue([
        {
          network: "mainnet",
          url: "https://abc.server.vana.org",
          serverAddress: "0x1111111111111111111111111111111111111111",
          status: "active",
        },
      ]);
      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli(["node", "vana", "--network", "moksha", "login"]),
      ).toBe(0);
      expect(mockLookupRegisteredServers).toHaveBeenCalledWith(OWNER);
      expect(stderr).toContain("Your Personal Server is not running.");
      // It is registered on mainnet, and this login is on moksha.
      expect(stderr).toContain("vana server start --network mainnet");
      expect(stderr).not.toContain("No Personal Server found");
    });
  });

  describe("after a fresh login, with this account's server running", () => {
    const OWNER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
    beforeEach(() => {
      mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
        const creds = {
          account: {
            address: OWNER,
            session_token: "vana_account_session",
            expires_at: "2099-01-01T00:00:00.000Z",
          },
          personal_server: null,
        };
        await callbacks.onAuthorized(creds);
        return creds;
      });
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8080",
        source: "scan",
        health: { owner: OWNER },
      });
    });

    it("reports the running server instead of saying none was found", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login"])).toBe(0);
      expect(stderr).toContain(
        "Personal Server: http://localhost:8080 (running)",
      );
      expect(stderr).not.toContain("No Personal Server found");
    });

    it("gets the server's one-time approval at a terminal", async () => {
      const tty = { out: process.stdout.isTTY, in: process.stdin.isTTY };
      Object.defineProperty(process.stdout, "isTTY", {
        configurable: true,
        value: true,
      });
      Object.defineProperty(process.stdin, "isTTY", {
        configurable: true,
        value: true,
      });
      try {
        const { runCli } = await import("../../src/cli/index.js");
        await runCli(["node", "vana", "login"]);
        expect(stderr).toContain(
          "Your Personal Server at http://localhost:8080 needs to approve this CLI once.",
        );
        expect(mockRunSelfHostedLoginFlow).toHaveBeenCalled();
      } finally {
        Object.defineProperty(process.stdout, "isTTY", {
          configurable: true,
          value: tty.out,
        });
        Object.defineProperty(process.stdin, "isTTY", {
          configurable: true,
          value: tty.in,
        });
      }
    });

    it("never asks a server someone else owns, and says whose it is", async () => {
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8080",
        source: "scan",
        health: { owner: "0x0000000000000000000000000000000000000001" },
      });
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login"])).toBe(0);
      expect(stderr).toContain(
        "The Personal Server running at http://localhost:8080 belongs to 0x0000...001, not to this account.",
      );
      expect(stderr).not.toContain("No Personal Server found");
      expect(mockRunSelfHostedLoginFlow).not.toHaveBeenCalled();
    });
  });

  it("carries the stored PS session across a same-account cloud re-login", async () => {
    mockExistsSync.mockImplementation((target: unknown) =>
      String(target).endsWith("auth.json"),
    );
    mockReadFileSync.mockImplementation((target: unknown) => {
      if (String(target).endsWith("auth.json")) {
        return JSON.stringify({
          account: {
            address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
            session_token: "expired",
            expires_at: "2020-01-01T00:00:00.000Z",
          },
          personal_server: {
            url: "http://localhost:8080",
            session_token: "ps_session",
            expires_at: "2099-01-01T00:00:00.000Z",
          },
        });
      }
      throw new Error(`unexpected read: ${String(target)}`);
    });
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      const creds = {
        account: {
          address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
          session_token: "fresh",
          expires_at: "2099-04-22T19:25:14.420Z",
        },
        personal_server: null,
      };
      await callbacks.onAuthorized(creds);
      return creds;
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "login"]);

    expect(exitCode).toBe(0);
    expect(mockSaveCredentials).toHaveBeenCalledWith(
      expect.objectContaining({
        personal_server: expect.objectContaining({
          url: "http://localhost:8080",
          session_token: "ps_session",
        }),
      }),
    );
  });

  it("clears the pinned Personal Server URL when a different account logs in", async () => {
    // Previous (expired) credentials belong to another account.
    mockExistsSync.mockImplementation((target: unknown) =>
      String(target).endsWith("auth.json"),
    );
    mockReadFileSync.mockImplementation((target: unknown) => {
      if (String(target).endsWith("auth.json")) {
        return JSON.stringify({
          account: {
            address: "0x1111111111111111111111111111111111111111",
            session_token: "old",
            expires_at: "2020-01-01T00:00:00.000Z",
          },
          personal_server: { url: "http://localhost:8080" },
        });
      }
      throw new Error(`unexpected read: ${String(target)}`);
    });
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      const creds = {
        account: {
          address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
          session_token: "vana_account_session",
          expires_at: "2026-04-22T19:25:14.420Z",
        },
        personal_server: null,
      };
      await callbacks.onAuthorized(creds);
      return creds;
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "login"]);

    expect(exitCode).toBe(0);
    expect(mockUpdateCliConfig).toHaveBeenCalledWith({
      personalServerUrl: undefined,
    });
  });

  describe("when the browser approves a different account", () => {
    const PREVIOUS = "0x99bf000000000000000000000000000000c3988d";
    const NEXT = "0xaff70000000000000000000000000000000020ad";
    const previousSession = {
      url: "http://localhost:8080",
      session_token: "ps_session_of_previous",
      expires_at: "2099-01-01T00:00:00.000Z",
      started_by: "vana-server-start",
    };
    const setTty = (value: boolean | undefined) => {
      Object.defineProperty(process.stdout, "isTTY", {
        configurable: true,
        value,
      });
      Object.defineProperty(process.stdin, "isTTY", {
        configurable: true,
        value,
      });
    };

    beforeEach(() => {
      // The previous account's login expired; its PS session did not.
      mockReadFileSync.mockImplementation((target: unknown) => {
        if (String(target).endsWith("auth.json")) {
          return JSON.stringify({
            account: {
              address: PREVIOUS,
              session_token: "expired",
              expires_at: "2020-01-01T00:00:00.000Z",
            },
            personal_server: previousSession,
          });
        }
        throw new Error(`unexpected read: ${String(target)}`);
      });
      mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
        const creds = {
          account: {
            address: NEXT,
            session_token: "fresh",
            expires_at: "2099-01-01T00:00:00.000Z",
          },
          personal_server: null,
        };
        await callbacks.onAuthorized(creds);
        return creds;
      });
      // The server on this machine is the previous account's.
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8080",
        source: "scan",
        health: { owner: PREVIOUS },
      });
    });

    it("says so, names the running server's owner and how to switch back", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login"])).toBe(0);

      expect(stderr).toContain("Logged in as 0xaff7...0ad");
      expect(stderr).toContain(
        "This is a different account than the one signed in before (0x99bf...88d).",
      );
      expect(stderr).toContain(
        "The Personal Server running at http://localhost:8080 belongs to 0x99bf...88d, not to this account.",
      );
      expect(stderr).toContain(
        "sign out at https://account.vana.org, then run `vana logout` and `vana login` as 0x99bf...88d.",
      );
      expect(stderr).not.toContain("No Personal Server found");
    });

    it("keeps the previous account's PS session instead of discarding it", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login"])).toBe(0);

      expect(mockStashPersonalServerSession).toHaveBeenCalledWith(
        PREVIOUS,
        previousSession,
      );
      // The new account does not inherit a session for someone else's server.
      expect(mockSaveCredentials).toHaveBeenCalledWith(
        expect.objectContaining({ personal_server: null }),
      );
      expect(stderr).toContain(
        "0x99bf...88d's Personal Server session is kept and comes back when you log in as 0x99bf...88d again.",
      );
    });

    it("does not offer to start a second server at a terminal", async () => {
      const tty = { out: process.stdout.isTTY, in: process.stdin.isTTY };
      setTty(true);
      try {
        const { runCli } = await import("../../src/cli/index.js");
        expect(await runCli(["node", "vana", "login"])).toBe(0);
        expect(mockConfirm).not.toHaveBeenCalled();
        expect(stderr).toContain(
          "To run a separate Personal Server for this account instead: vana server start",
        );
      } finally {
        Object.defineProperty(process.stdout, "isTTY", {
          configurable: true,
          value: tty.out,
        });
        Object.defineProperty(process.stdin, "isTTY", {
          configurable: true,
          value: tty.in,
        });
      }
    });

    it("restores the parked PS session when that account signs in again", async () => {
      mockTakeStashedPersonalServerSession.mockResolvedValue({
        url: "http://localhost:8081",
        session_token: "ps_session_of_next",
        expires_at: "2099-01-01T00:00:00.000Z",
      });
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8081",
        source: "config",
        health: { owner: NEXT },
      });
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login"])).toBe(0);

      expect(mockTakeStashedPersonalServerSession).toHaveBeenCalledWith(NEXT);
      expect(mockSaveCredentials).toHaveBeenCalledWith(
        expect.objectContaining({
          personal_server: expect.objectContaining({
            url: "http://localhost:8081",
            session_token: "ps_session_of_next",
          }),
        }),
      );
      expect(mockUpdateCliConfig).toHaveBeenCalledWith({
        personalServerUrl: "http://localhost:8081",
      });
      expect(stderr).toContain(
        "Personal Server: http://localhost:8081 (session restored)",
      );
    });

    it("reports the switch in the JSON outcome", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login", "--json"])).toBe(0);

      const outcome = JSON.parse(stdout.trim().split("\n").pop() ?? "");
      expect(outcome).toMatchObject({
        status: "authenticated",
        address: NEXT,
        account_switch: {
          previous_address: PREVIOUS,
          previous_personal_server_kept: true,
          running_server: { url: "http://localhost:8080", owner: PREVIOUS },
        },
      });
      expect(outcome.account_switch.switch_back).toContain(
        "https://account.vana.org",
      );
    });

    it("does not call a same-account re-login a switch, whatever the address case", async () => {
      mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
        const creds = {
          account: {
            address: PREVIOUS.toUpperCase().replace("0X", "0x"),
            session_token: "fresh",
            expires_at: "2099-01-01T00:00:00.000Z",
          },
          personal_server: null,
        };
        await callbacks.onAuthorized(creds);
        return creds;
      });
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login"])).toBe(0);

      expect(stderr).not.toContain("different account");
      expect(mockStashPersonalServerSession).not.toHaveBeenCalled();
      expect(mockSaveCredentials).toHaveBeenCalledWith(
        expect.objectContaining({
          personal_server: expect.objectContaining({
            session_token: "ps_session_of_previous",
          }),
        }),
      );
    });
  });

  it("ends cleanly with exit 7 when a prompt finds stdin closed", async () => {
    const { PromptInputClosedError } = await import("../../src/cli/prompts.js");
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      const creds = {
        account: {
          address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
          session_token: "fresh",
          expires_at: "2099-01-01T00:00:00.000Z",
        },
        personal_server: null,
      };
      await callbacks.onAuthorized(creds);
      return creds;
    });
    mockConfirm.mockRejectedValue(new PromptInputClosedError());
    const tty = { out: process.stdout.isTTY, in: process.stdin.isTTY };
    for (const stream of [process.stdout, process.stdin]) {
      Object.defineProperty(stream, "isTTY", {
        configurable: true,
        value: true,
      });
    }
    try {
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "login"])).toBe(7);
      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Start your Personal Server now? It runs in the background.",
        }),
      );
      expect(stderr).toContain("No input: stdin closed");
    } finally {
      Object.defineProperty(process.stdout, "isTTY", {
        configurable: true,
        value: tty.out,
      });
      Object.defineProperty(process.stdin, "isTTY", {
        configurable: true,
        value: tty.in,
      });
    }
  });

  it("pins the Personal Server URL returned by cloud login", async () => {
    mockRunDeviceCodeFlow.mockImplementation(async (callbacks) => {
      const creds = {
        account: {
          address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
          session_token: "vana_account_session",
          expires_at: "2026-04-22T19:25:14.420Z",
        },
        personal_server: {
          url: "https://0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266.myvana.app",
          session_token: "vana_ps_session",
          expires_at: "2026-04-22T19:25:14.420Z",
        },
      };
      await callbacks.onAuthorized(creds);
      return creds;
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "login"]);

    expect(exitCode).toBe(0);
    expect(mockUpdateCliConfig).toHaveBeenCalledWith({
      personalServerUrl:
        "https://0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266.myvana.app",
    });
  });

  it("prints telemetry status in json mode", async () => {
    mockGetTelemetryStatus.mockResolvedValue({
      enabled: false,
      mode: "disabled",
      reason: "config_disabled",
      installId: "inst_disabled",
      endpoint: "https://telemetry.opendatalabs.com/v1/cli/events",
      queuedBatches: 3,
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "telemetry",
      "status",
      "--json",
    ]);

    expect(exitCode).toBe(0);
    expect(JSON.parse(stdout)).toEqual({
      enabled: false,
      mode: "disabled",
      reason: "config_disabled",
      installId: "inst_disabled",
      endpoint: "https://telemetry.opendatalabs.com/v1/cli/events",
      queuedBatches: 3,
    });
    expect(mockGetTelemetryStatus).toHaveBeenCalledTimes(1);
  });

  it("disables telemetry locally without uploading an event", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "telemetry", "disable"]);

    expect(exitCode).toBe(0);
    expect(mockSetTelemetryEnabled).toHaveBeenCalledWith(false);
    expect(mockCreateCliTelemetrySession).not.toHaveBeenCalledWith(
      expect.objectContaining({ command: "telemetry" }),
    );
  });

  it("wraps ordinary commands in a telemetry session", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status", "--json"]);

    expect(exitCode).toBe(0);
    expect(mockCreateCliTelemetrySession).toHaveBeenCalledWith(
      expect.objectContaining({ command: "status" }),
    );
    expect(mockFlushTelemetryOutbox).toHaveBeenCalled();
  });

  it("prints the CLI version with --version", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "--version"]);

    expect(exitCode).toBe(0);
    expect(stdout.trim()).toBe(PKG_VERSION);
  });

  it("prints the CLI version with the version command", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "version"]);

    expect(exitCode).toBe(0);
    expect(stdout.trim()).toBe(`${PKG_VERSION} (stable, development checkout)`);
  });

  it("prints structured version info in json mode", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "version", "--json"]);
    const parsed = cliVersionInfoSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed).toEqual({
      cliVersion: PKG_VERSION,
      channel: "stable",
      installMethod: "development",
    });
  });

  it("detects installer metadata from VANA_APP_ROOT in json mode", async () => {
    const originalAppRoot = process.env.VANA_APP_ROOT;
    process.env.VANA_APP_ROOT = "/tmp/vana/current/app";

    try {
      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli(["node", "vana", "version", "--json"]);
      const parsed = cliVersionInfoSchema.parse(JSON.parse(stdout));

      expect(exitCode).toBe(0);
      expect(parsed).toEqual({
        cliVersion: PKG_VERSION,
        channel: "stable",
        installMethod: "installer",
      });
    } finally {
      if (originalAppRoot === undefined) {
        delete process.env.VANA_APP_ROOT;
      } else {
        process.env.VANA_APP_ROOT = originalAppRoot;
      }
    }
  });

  it("detects canary channel from installer release path in json mode", async () => {
    const originalAppRoot = process.env.VANA_APP_ROOT;
    process.env.VANA_APP_ROOT =
      "/tmp/vana/releases/canary-feat-connect-cli-v1/app";

    try {
      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli(["node", "vana", "version", "--json"]);
      const parsed = cliVersionInfoSchema.parse(JSON.parse(stdout));

      expect(exitCode).toBe(0);
      expect(parsed).toEqual({
        cliVersion: PKG_VERSION,
        channel: "canary",
        installMethod: "installer",
      });
    } finally {
      if (originalAppRoot === undefined) {
        delete process.env.VANA_APP_ROOT;
      } else {
        process.env.VANA_APP_ROOT = originalAppRoot;
      }
    }
  });

  it("reports the Personal Server it would use, not a bare null", async () => {
    // The account token flow never carries a Personal Server session, so the
    // stored credential is null for everyone who logs in with an account.
    // Printing that verbatim told people with a healthy running server that
    // they had none.
    mockLoadCredentials.mockReturnValueOnce({
      account: {
        address: "0xbffbd3316ef8c6d8b8046151228c09840ae08d48",
        session_token: "t",
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      },
      personal_server: null,
    } as never);
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "scan",
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "login", "--json"]);

    expect(exitCode).toBe(0);
    const payload = JSON.parse(stdout);
    expect(payload.personal_server).toMatchObject({
      url: "http://localhost:8080",
      authenticated: false,
    });
  });

  it("calls an npm install npm, not a development checkout", async () => {
    // An npm or npx run uses the user's own node, so process.execPath is
    // indistinguishable from a checkout. Getting this wrong suppresses every
    // update notification, because the notifier stays quiet in development.
    const { getCliInstallMethod, getLifecycleCommands } =
      await import("../../src/cli/index.js");

    expect(
      getCliInstallMethod(
        "/usr/local/bin/node",
        "/work/proj/node_modules/vana-cli/dist/cli/index.js",
      ),
    ).toBe("npm");
    expect(
      getCliInstallMethod(
        "/usr/local/bin/node",
        "/Users/x/.npm/_npx/9a1/node_modules/vana-cli/dist/cli/index.js",
      ),
    ).toBe("npm");
    expect(
      getCliInstallMethod(
        "/usr/local/bin/node",
        "/work/vana-cli/dist/cli/index.js",
      ),
    ).toBe("development");
    // An installed binary still wins over the module path.
    expect(
      getCliInstallMethod(
        "/home/x/.local/share/vana/current/app",
        "/work/proj/node_modules/vana-cli/dist/cli/index.js",
      ),
    ).toBe("installer");

    expect(
      getLifecycleCommands(
        "npm",
        "stable",
        "/work/proj/node_modules/vana-cli/x.js",
      ).upgrade,
    ).toBe("npm install -g vana-cli@latest");
    expect(
      getLifecycleCommands(
        "npm",
        "stable",
        "/Users/x/.npm/_npx/9a1/n/vana-cli/x.js",
      ).upgrade,
    ).toBe("npx vana-cli@latest");
  });

  it("schedules an absolute interpreter, never a name off PATH", async () => {
    // A scheduler inherits no PATH. Scheduling the `vana` shim resolved its
    // `#!/usr/bin/env node` shebang against launchd's PATH, found no node,
    // and logged `env: node: No such file or directory` instead of running.
    const { resolveScheduledCommand, ScheduleTargetUnstableError } =
      await import("../../src/cli/index.js");

    expect(
      resolveScheduledCommand(
        "installer",
        "/home/x/.local/share/vana/current/app",
        "",
      ),
    ).toEqual(["/home/x/.local/share/vana/current/app"]);

    expect(
      resolveScheduledCommand(
        "npm",
        "/Users/x/.nvm/versions/node/v24.14.1/bin/node",
        "/work/proj/node_modules/vana-cli/dist/cli/bin.js",
      ),
    ).toEqual([
      "/Users/x/.nvm/versions/node/v24.14.1/bin/node",
      "/work/proj/node_modules/vana-cli/dist/cli/bin.js",
    ]);

    // npm is free to evict the npx cache, so that schedule would rot.
    expect(() =>
      resolveScheduledCommand(
        "npm",
        "/usr/local/bin/node",
        "/Users/x/.npm/_npx/9a1/node_modules/vana-cli/dist/cli/bin.js",
      ),
    ).toThrow(ScheduleTargetUnstableError);

    expect(() =>
      resolveScheduledCommand("development", "/usr/local/bin/node", "vana"),
    ).toThrow(ScheduleTargetUnstableError);
  });

  it("writes a launchd plist that resolves nothing at run time", async () => {
    const { generateLaunchdPlist, resolveScheduleTarget } =
      await import("../../src/cli/schedule.js");
    const plist = generateLaunchdPlist(
      ["/Users/x/.nvm/versions/node/v24.14.1/bin/node", "/opt/vana/bin.js"],
      86400,
      resolveScheduleTarget({ VANA_HOME: "/Users/x/.vana" }),
    );

    expect(plist).toContain(
      "<string>/Users/x/.nvm/versions/node/v24.14.1/bin/node</string>",
    );
    expect(plist).toContain("<string>/opt/vana/bin.js</string>");
    expect(plist).not.toMatch(/<string>(\/usr\/bin\/)?env<\/string>/);
    expect(plist).toContain("<integer>86400</integer>");
  });

  it("only draws a phase line once the phase looks stuck", async () => {
    const { withPhaseProgress } = await import("../../src/cli/index.js");
    const calls: string[] = [];
    const renderer = {
      scopeActive: (s: string) => calls.push(`active:${s}`),
      scopeDone: (s: string) => calls.push(`done:${s}`),
    } as unknown as Parameters<typeof withPhaseProgress>[0];

    // A warm path returns before the delay, so connect stays quiet.
    await withPhaseProgress(renderer, "Fetching", async () => "ok", 50);
    expect(calls).toEqual([]);

    await withPhaseProgress(
      renderer,
      "Fetching",
      () => new Promise((resolve) => setTimeout(resolve, 60)),
      10,
    );
    expect(calls).toEqual(["active:Fetching", "done:Fetching"]);

    // A failed phase leaves its line active so `fail` can cross it out,
    // which is what tells the user which step died.
    calls.length = 0;
    await expect(
      withPhaseProgress(
        renderer,
        "Fetching",
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 60));
          throw new Error("boom");
        },
        10,
      ),
    ).rejects.toThrow("boom");
    expect(calls).toEqual(["active:Fetching"]);
  });

  it("shows operational commands in top-level help", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "--help"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain(
      "Connect sources, collect data, and inspect it locally.",
    );
    // Agents commonly inspect only the opening help before choosing a path.
    const introduction = stdout.slice(0, stdout.indexOf("Options:"));
    for (const workflow of ["connect-data", "create-connector", "builder"]) {
      expect(introduction).toContain(`vana skills show ${workflow} --json`);
    }
    expect(stdout).toContain("version");
    expect(stdout).toContain("doctor");
    expect(stdout).toContain("vana logs");
    expect(stdout).toContain(
      "connect [options] [source]  Connect a source and collect data",
    );
    expect(stdout).toContain("Quick start:");
    expect(stdout).toContain("Data:");
    expect(stdout).toContain("Server:");
    expect(stdout).toContain("More:");
    expect(stdout).toContain("vana doctor");
    expect(stdout).toContain("vana data list");
    expect(stdout).toContain("vana data show <src>");
  });

  it("shows top-level help and exits successfully with no arguments", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain(
      "Connect sources, collect data, and inspect it locally.",
    );
    expect(stdout).toContain("Commands:");
    expect(stdout).toContain("vana status");
  });

  it("shows examples in connect help", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "--help"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("Connect a source and collect data");
    expect(stdout).toContain("vana connect");
    expect(stdout).toContain("vana connect github --json --no-input");
  });

  it("shows examples in data show help", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "data", "show", "--help"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("Show a collected dataset");
    expect(stdout).toContain("vana data show github");
    expect(stdout).toContain("vana data show github --json | jq '.summary'");
  });

  it("shows data help and exits successfully with no subcommand", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "data"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain(
      "Inspect collected datasets, paths, and summaries",
    );
    expect(stdout).toContain("vana data list");
    expect(stdout).toContain("vana data show github");
  });

  it("prints structured doctor output in json mode", async () => {
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastRunAt: "2026-03-14T13:10:03.677Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
        },
      },
    });
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "unavailable",
      url: null,
    });
    mockExistsSync.mockImplementation((target: string) =>
      [
        "/tmp/playwright/chrome",
        "/tmp/browser-profiles",
        "/tmp/.vana",
      ].includes(target),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "doctor", "--json"]);
    const parsed = cliDoctorSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed).toMatchObject({
      cliVersion: PKG_VERSION,
      channel: "stable",
      installMethod: "development",
      runtime: "installed",
      runtimePath: "/tmp/playwright/chrome",
      personalServer: "unavailable",
      capabilities: {
        supportsHeaded: true,
        supportsManagedProfiles: true,
        supportsScreenshots: true,
      },
      paths: {
        executable: expect.any(String),
        appRoot: null,
        dataHome: expect.stringMatching(/\.vana$/),
        stateFile: expect.stringMatching(/\.vana\/vana-connect-state\.json$/),
        connectorCache: expect.stringMatching(/\.vana\/connectors$/),
        browserProfiles: "/tmp/browser-profiles",
        logs: expect.stringMatching(/\.vana\/logs$/),
      },
      lifecycle: {
        upgrade: "git pull && pnpm install && pnpm build",
        uninstall: "Remove the local checkout and any generated ~/.vana state.",
      },
      summary: {
        trackedSourceCount: 1,
        attentionCount: 0,
        connectedCount: 1,
      },
      recentSources: [
        expect.objectContaining({
          source: "github",
          dataState: "collected_local",
          lastRunOutcome: "connected_local_only",
        }),
      ],
      checks: expect.arrayContaining([
        expect.objectContaining({
          key: "cli",
          status: "ok",
        }),
        expect.objectContaining({
          key: "runtime",
          status: "ok",
        }),
      ]),
      nextSteps: expect.any(Array),
    });
  });

  it("renders lifecycle guidance in human doctor output", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "doctor"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("Vana Connect doctor");
    expect(stdout).toContain("Install");
    expect(stdout).toContain("Paths");
    expect(stdout).toContain("Lifecycle");
    expect(stdout).toContain("Attention");
    expect(stdout).toContain("Connected");
    expect(stdout).toContain("git pull && pnpm install && pnpm build");
    expect(stdout).not.toContain("App root:");
  });

  it("renders a stable human transcript for setup when already installed", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "setup"]);

    expect(exitCode).toBe(0);
    expect(stdout).toMatchInlineSnapshot(`
      "Vana Connect setup
      Runtime
      The local runtime is already installed.
        Browser:       /tmp/playwright/chrome

        Next: \`vana connect github\`
      "
    `);
  });

  it("renders a stable human transcript for setup when installation runs", async () => {
    runtimeState = "missing";
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "setup", "--yes"]);

    expect(exitCode).toBe(0);
    expect(stdout).toMatchInlineSnapshot(`
      "Vana Connect setup
      Runtime
      ✓ Runtime ready.
        Setup log: /tmp/logs/setup.log

        Next: \`vana connect github\`
      "
    `);
  });

  it("shows nuanced source details in human status output", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          sessionPresent: true,
          lastRunAt: "2026-03-14T13:10:03.677Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/.vana/github-result.json",
        },
        shop: {
          lastRunAt: "2026-03-14T13:11:10.000Z",
          lastRunOutcome: "legacy_auth",
          dataState: "none",
          lastLogPath: "/tmp/.vana/logs/run-shop.log",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("Runtime");
    expect(stdout).toContain("Sources");
    expect(stdout).toContain("connected");
  });

  it("renders a stable human transcript for status", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
      {
        id: "shop",
        name: "Shop",
        authMode: "legacy",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          sessionPresent: true,
          lastRunAt: "2026-03-14T13:10:03.677Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/.vana/github-result.json",
        },
        shop: {
          lastRunAt: "2026-03-14T13:11:10.000Z",
          lastRunOutcome: "legacy_auth",
          dataState: "none",
          lastLogPath: "/tmp/.vana/logs/run-shop.log",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    expect(normalizeRenderedTimestamps(stdout)).toMatchInlineSnapshot(`
      "Vana Connect

        Runtime:       installed
        Personal Server: not connected
        Account:       Not logged in
        Auth:          Run \`vana login\` to authenticate
        Sources:       1 healthy, 1 needs attention
        Pending sync:  1 dataset(s)

      Needs attention (1)
          Shop:        manual step
          ↳ Manual auth step required. Run \`vana connect shop\`.

      Healthy (1)
          GitHub:      local

        Next: \`vana connect shop\`
      "
    `);
  });

  it("hides raw sync payloads in human status output", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "chatgpt", name: "ChatGPT", authMode: "interactive" },
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "youtube", name: "YouTube", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        chatgpt: {
          lastRunOutcome: "needs_input",
          lastError: "ChatGPT needs login",
        },
        github: {
          lastRunOutcome: "connected_and_ingested",
          dataState: "ingested_personal_server",
          lastCollectedAt: "2026-03-23T16:00:00.000Z",
        },
        youtube: {
          lastRunOutcome: "connected_local_only",
          dataState: "ingest_failed",
          lastCollectedAt: "2026-03-23T16:05:00.000Z",
          ingestScopes: [
            {
              scope: "youtube.subscriptions",
              status: "failed",
              error:
                'HTTP 401: {"error":{"code":401,"errorCode":"MISSING_AUTH","message":"Missing authentication"}}',
            },
            {
              scope: "youtube.playlists",
              status: "failed",
              error:
                'HTTP 401: {"error":{"code":401,"errorCode":"MISSING_AUTH","message":"Missing authentication"}}',
            },
          ],
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("Needs attention (2)");
    expect(stdout).toContain("Healthy (1)");
    // A 401 from the server is a lapsed CLI session, which reconnecting the
    // source cannot fix.
    expect(stdout).toContain(
      "Authentication required for 2 scopes. Run `vana login`, then `vana server sync`.",
    );
    expect(stdout).not.toContain('HTTP 401: {"error"');
    expect(stdout).toContain("Next: `vana login`");
  });

  it("keeps the reconnect remedy for sync failures that are not auth", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "youtube", name: "YouTube", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        youtube: {
          lastRunOutcome: "connected_local_only",
          dataState: "ingest_failed",
          lastCollectedAt: "2026-03-23T16:05:00.000Z",
          ingestScopes: [
            {
              scope: "youtube.subscriptions",
              status: "failed",
              error:
                'HTTP 400: {"error":{"code":400,"errorCode":"NO_SCHEMA","message":"No schema registered"}}',
            },
          ],
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain(
      "No schema registered. Run `vana connect youtube`.",
    );
    expect(stdout).not.toContain("vana login`, then");
  });

  it("labels a `vana server start` server by started_by after the Account session expires", async () => {
    // With only the Account session expired, status used to lose started_by
    // and call this server Vana Desktop's.
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "auth",
      health: { status: "healthy", gatewayUrl: "https://dp-rpc.vana.org" },
    });
    mockReadFileSync.mockImplementation((filePath: string) => {
      if (String(filePath).endsWith("/auth.json")) {
        return JSON.stringify({
          account: {
            address: "0x2ab394e4be7c43ac360d226a31e1c90bc01aafa1",
            session_token: "vana_account_session",
            expires_at: "2020-01-01T00:00:00.000Z",
          },
          personal_server: {
            url: "http://localhost:8080",
            session_token: "vana_ps_session",
            expires_at: "2099-01-01T00:00:00.000Z",
            started_by: "vana-server-start",
          },
        });
      }
      if (String(filePath).endsWith("/.vana-cli.lock")) {
        return JSON.stringify({ pid: process.pid });
      }
      throw new Error("missing");
    });
    mockExistsSync.mockReturnValue(true);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "server",
      "status",
      "--json",
    ]);

    expect(exitCode).toBe(0);
    const payload = JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}");
    expect(payload.runBy).toBe("cli");
    expect(payload.dataDir).toContain(
      `${["cli", "personal-server", "mainnet"].join("/")}`,
    );
  });

  it("never presents another account's server as this one's, after its own died", async () => {
    // The 0.38.6 report: A's server on :8080, B signed in and B's own server
    // down. Status must say B's is down and list A's only as someone else's.
    const owner = "0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d";
    const me = "0xaff7000000000000000000000000000000000001";
    const dataDir = `/home/.vana/cli/personal-server/mainnet/${owner.toLowerCase()}`;
    const myDir = `/home/.vana/cli/personal-server/mainnet/${me}`;
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "scan",
      health: {
        status: "healthy",
        version: "1.19.0",
        uptime: 5,
        gatewayUrl: "https://dp-rpc.vana.org",
        owner,
        identity: "0x86f0c856718414ee5a52ab23f3ba1fd150563bb3",
      },
    });
    mockReadFileSync.mockImplementation((filePath: string) => {
      if (String(filePath).endsWith("/auth.json")) {
        return JSON.stringify({
          account: {
            address: me,
            session_token: "vana_account_session",
            expires_at: "2099-01-01T00:00:00.000Z",
          },
        });
      }
      throw new Error("missing");
    });
    mockExistsSync.mockReturnValue(true);
    const theirs = {
      dir: dataDir,
      owner,
      identity: "0x86F0c856718414eE5A52AB23f3bA1fd150563BB3",
      pid: 9188,
    };
    const mine = {
      dir: myDir,
      owner: me,
      identity: "0x0000000000000000000000000000000000000002",
      pid: null,
    };
    mockRunningCliServers.mockReturnValue([theirs]);
    mockListServerDataDirs.mockReturnValue([theirs, mine]);

    const { runCli } = await import("../../src/cli/index.js");
    expect(
      await runCli([
        "node",
        "vana",
        "--network",
        "mainnet",
        "server",
        "status",
        "--json",
      ]),
    ).toBe(0);
    const payload = JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}");
    expect(payload).toMatchObject({
      state: "unavailable",
      url: null,
      running: false,
      owner: me,
      dataDir: myDir,
      runBy: "cli",
      health: null,
      notThisAccount: true,
      otherServer: {
        url: "http://localhost:8080",
        owner,
        pid: 9188,
      },
    });

    stdout = "";
    expect(
      await runCli([
        "node",
        "vana",
        "--network",
        "mainnet",
        "server",
        "status",
      ]),
    ).toBe(0);
    expect(stdout).toContain("Your Personal Server is not running.");
    expect(stdout).toContain("vana server start");
    expect(stdout).toContain(
      "Also running:  http://localhost:8080 for 0x99Bf...88d (pid 9188), not this account",
    );
    // None of A's server is handed out as this account's.
    expect(stdout).not.toContain("(vana server start for 0x99Bf...88d)");
    expect(stdout).not.toContain("Local URL:     http://localhost:8080");
    expect(stdout).not.toContain("Uptime");
    expect(stdout).not.toContain(dataDir.split("/").at(-1));

    stdout = "";
    expect(
      await runCli(["node", "vana", "--network", "mainnet", "status"]),
    ).toBe(0);
    expect(stdout).toContain("not running");
    expect(stdout).toContain(`${owner} (not this account)`);
    expect(stdout).toContain("Your Personal Server is not running.");
    expect(stdout).not.toMatch(/Personal Server:\s+http:\/\/localhost:8080/);

    stdout = "";
    expect(
      await runCli([
        "node",
        "vana",
        "--network",
        "mainnet",
        "status",
        "--json",
      ]),
    ).toBe(0);
    expect(JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}")).toMatchObject({
      personalServer: "unavailable",
      personalServerUrl: null,
      ownPersonalServer: { running: false, url: null, dataDir: myDir },
      otherPersonalServer: { url: "http://localhost:8080", owner },
      next: expect.stringContaining("vana server start --network mainnet"),
    });
  });

  it.each(["status", "server status"])(
    "%s reports all discovered foreign servers while keeping ours selected",
    async (command) => {
      const me = "0x1111111111111111111111111111111111111111";
      const first = "0x2222222222222222222222222222222222222222";
      const second = "0x3333333333333333333333333333333333333333";
      mockReadFileSync.mockReturnValue(
        JSON.stringify({
          account: {
            address: me,
            session_token: "synthetic-session",
            expires_at: "2999-01-01T00:00:00Z",
          },
          personal_server: null,
        }),
      );
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8081",
        source: "scan",
        health: { status: "healthy", owner: me, version: "1", uptime: 1 },
        otherServers: [
          { url: "http://localhost:8080", owner: first },
          { url: "http://localhost:8082", owner: second },
        ],
      });
      const { runCli } = await import("../../src/cli/index.js");
      const args = command.split(" ");
      await runCli(["node", "vana", ...args, "--json"]);
      const payload = JSON.parse(stdout);
      if (command === "status") {
        expect(payload.ownPersonalServer).toMatchObject({
          running: true,
          url: "http://localhost:8081",
        });
        expect(payload.otherPersonalServers).toEqual([
          { url: "http://localhost:8080", owner: first, notThisAccount: true },
          { url: "http://localhost:8082", owner: second, notThisAccount: true },
        ]);
      } else {
        expect(payload).toMatchObject({
          running: true,
          url: "http://localhost:8081",
          notThisAccount: false,
        });
        expect(payload.otherServer).toMatchObject({
          url: "http://localhost:8080",
          owner: first,
          health: null,
          identity: null,
        });
        expect(payload.otherServers).toEqual([
          { url: "http://localhost:8080", owner: first },
          { url: "http://localhost:8082", owner: second },
        ]);
      }
      stdout = "";
      await runCli(["node", "vana", ...args]);
      expect(stdout).toContain("http://localhost:8080 for");
      expect(stdout).toContain("http://localhost:8082 for");
      expect(stdout).not.toContain("http://localhost:8081 for");
    },
  );

  it.each(["status", "server status"])(
    "%s keeps a foreign fallback separate after Account expiry",
    async (command) => {
      const me = "0x1111111111111111111111111111111111111111";
      const owner = "0x2222222222222222222222222222222222222222";
      mockReadFileSync.mockReturnValue(
        JSON.stringify({
          account: {
            address: me,
            session_token: "expired-session",
            expires_at: "2000-01-01T00:00:00Z",
          },
          personal_server: null,
        }),
      );
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8080",
        source: "scan",
        health: { status: "healthy", owner },
      });
      const { runCli } = await import("../../src/cli/index.js");
      await runCli(["node", "vana", ...command.split(" "), "--json"]);
      const payload = JSON.parse(stdout);
      if (command === "status") {
        expect(payload.ownPersonalServer).toMatchObject({
          running: false,
          url: null,
        });
        expect(payload.otherPersonalServer).toMatchObject({ owner });
        expect(payload.auth).toMatchObject({
          authenticated: false,
          authentication: "none",
        });
      } else {
        expect(payload).toMatchObject({
          running: false,
          url: null,
          owner: null,
          notThisAccount: true,
        });
        expect(payload.otherServer).toMatchObject({ owner });
      }
    },
  );

  it("prints PowerShell recovery syntax on Windows without losing the selected context", async () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const selectedHome = join(tmpdir(), "Builder's profile", ".vana");
    const accountUrl = "https://account.example.test/team's";
    vi.stubEnv("VANA_HOME", selectedHome);
    vi.stubEnv("VANA_ENV", "dev");
    vi.stubEnv("VANA_ACCOUNT_URL", accountUrl);
    selectExportAccount();
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "scan",
      health: { owner: "0x2222222222222222222222222222222222222222" },
    });
    const { runCli } = await import("../../src/cli/index.js");
    try {
      Object.defineProperty(process, "platform", { value: "win32" });
      await runCli(["node", "vana", "status", "--network", "moksha", "--json"]);
      const remedy = JSON.parse(stdout).next;
      expect(remedy).toBe(
        `$env:VANA_HOME='${join(tmpdir(), "Builder''s profile", ".vana")}'; ` +
          "$env:VANA_ENV='dev'; " +
          "$env:VANA_ACCOUNT_URL='https://account.example.test/team''s'; " +
          "vana server start --network moksha",
      );
      stdout = "";
      await runCli(["node", "vana", "server", "status", "--network", "moksha"]);
      expect(stdout).toContain(remedy);
      expect(stdout).toContain("PowerShell");
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
  });

  it.skipIf(process.platform === "win32").each([
    { label: "dev Moksha", environment: "dev", network: "moksha" },
    { label: "production default", environment: undefined, network: undefined },
    { label: "production Moksha", environment: undefined, network: "moksha" },
    {
      label: "an explicit Account deployment",
      environment: undefined,
      network: "moksha",
      accountUrl: "https://account.example.test/team's",
    },
  ])(
    "keeps POSIX server-start recovery in the selected account and network: $label",
    async ({ environment, network, accountUrl }) => {
      const me = "0x1111111111111111111111111111111111111111";
      const other = "0x2222222222222222222222222222222222222222";
      const selectedHome = "/tmp/CLI demo's isolated state";
      vi.stubEnv("VANA_HOME", selectedHome);
      vi.stubEnv("VANA_ENV", environment);
      vi.stubEnv("VANA_ACCOUNT_URL", accountUrl);
      vi.stubEnv("VANA_NETWORK", undefined);
      vi.stubEnv("VANA_SESSION_TOKEN", undefined);
      mockLoadCredentials.mockReset();
      mockLoadCredentials.mockReturnValue(null);
      const auth = await import("../../src/cli/auth.js");
      const { resolveNetwork } = await import("../../src/core/network.js");
      const selectedAuthFile = auth.getAuthFilePath();
      const selectedAccountUrl = auth.getAccountUrl();
      const selectedNetwork = resolveNetwork(network).name;
      mockReadFileSync.mockImplementation((filePath: string) => {
        if (
          filePath !== selectedAuthFile &&
          !String(filePath).endsWith("/auth.json")
        ) {
          throw new Error("missing");
        }
        return JSON.stringify({
          account: {
            address: filePath === selectedAuthFile ? me : other,
            session_token: "synthetic-session",
            expires_at: "2999-01-01T00:00:00Z",
          },
        });
      });
      mockExistsSync.mockReturnValue(true);
      mockRunningCliServers.mockReturnValue([]);
      mockListServerDataDirs.mockReturnValue([
        {
          dir: `/ps/${selectedNetwork}/${me}`,
          owner: me,
          identity: null,
          pid: null,
        },
      ]);
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8080",
        source: "scan",
        health: { status: "healthy", owner: other },
      });
      mockListAvailableSources.mockResolvedValue(
        ["perplexity", "spotify"].map((id) => ({ id, name: id })),
      );
      mockReadCliState.mockResolvedValue({
        version: 1,
        sources: Object.fromEntries(
          ["perplexity", "spotify"].map((id) => [
            id,
            {
              lastRunOutcome: "connected_and_ingested",
              dataState: "ingested_personal_server",
            },
          ]),
        ),
      });
      const { runCli } = await import("../../src/cli/index.js");
      const networkArgs = network ? ["--network", network] : [];
      await runCli(["node", "vana", "status", ...networkArgs, "--json"]);
      const status = JSON.parse(stdout.trim());
      const remedy = status.next as string;
      stdout = "";
      await runCli(["node", "vana", "status", ...networkArgs]);
      const humanStatus = stdout;
      stdout = "";
      await runCli(["node", "vana", "server", "status", ...networkArgs]);
      const serverStatus = stdout;

      // Run the copyable command in a fresh shell, as a person following the
      // advice does. A stand-in records the environment/arguments and never
      // invokes the installed CLI or starts a server.
      const { execFileSync } = await import("node:child_process");
      const replay = JSON.parse(
        execFileSync(
          "/bin/sh",
          [
            "-c",
            `vana() { '${process.execPath}' -e 'console.log(JSON.stringify({environment:process.env.VANA_ENV,accountUrl:process.env.VANA_ACCOUNT_URL,vanaHome:process.env.VANA_HOME,args:process.argv.slice(1)}))' "$@"; }\n${remedy}`,
          ],
          { encoding: "utf8", env: { PATH: process.env.PATH } },
        ),
      );
      expect(replay.vanaHome).toBe(selectedHome);
      vi.stubEnv("VANA_HOME", replay.vanaHome);
      vi.stubEnv("VANA_ENV", replay.environment);
      vi.stubEnv("VANA_ACCOUNT_URL", replay.accountUrl);
      const serverStart = await import("../../src/cli/server-start.js");
      let followed:
        | { account: string | undefined; accountUrl: string; network: string }
        | undefined;
      const startSpy = vi
        .spyOn(serverStart, "runServerStart")
        .mockImplementationOnce(async (options) => {
          followed = {
            account: auth.loadCredentials()?.account.address,
            accountUrl: auth.getAccountUrl(),
            network: options.network,
          };
          return 0;
        });
      try {
        await runCli(["node", "vana", ...replay.args]);
        expect(followed).toEqual({
          account: me,
          accountUrl: selectedAccountUrl,
          network: selectedNetwork,
        });
      } finally {
        startSpy.mockRestore();
      }
      expect(status.ownPersonalServer.running).toBe(false);
      expect(status.otherPersonalServer.owner).toBe(other);
      expect(humanStatus).toContain(`Start it with \`${remedy}\``);
      expect(humanStatus).toContain(`Next: \`${remedy}\``);
      expect(serverStatus).toContain(`Start it with \`${remedy}\``);
      expect(serverStatus).toContain(`Next: \`${remedy}\``);
    },
  );

  it("server stop leaves another account's server running and says whose it is", async () => {
    mockReadFileSync.mockImplementation((filePath: string) => {
      if (String(filePath).endsWith("/auth.json")) {
        return JSON.stringify({
          account: {
            address: "0xaff7000000000000000000000000000000000001",
            session_token: "vana_account_session",
            expires_at: "2020-01-01T00:00:00.000Z",
          },
        });
      }
      throw new Error("missing");
    });
    const owner = "0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d";
    mockRunningCliServers.mockReturnValue([
      { dir: "/ps/mainnet", owner, identity: null, pid: 9188 },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    expect(
      await runCli([
        "node",
        "vana",
        "--network",
        "mainnet",
        "server",
        "stop",
        "--json",
      ]),
    ).toBe(0);
    expect(mockStopLocalServer).not.toHaveBeenCalled();
    expect(JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}")).toEqual({
      type: "server-stop",
      result: "not-running",
      network: "mainnet",
      owner: null,
      stoppedTunnelClients: [],
      stillRunning: [{ owner, pid: 9188 }],
    });
  });

  it("server stop stops a tunnel client a dead server left behind", async () => {
    const owner = "0xaff7000000000000000000000000000000000001";
    mockReadFileSync.mockImplementation((filePath: string) => {
      if (String(filePath).endsWith("/auth.json")) {
        return JSON.stringify({
          account: {
            address: owner,
            session_token: "s",
            expires_at: "2099-01-01T00:00:00.000Z",
          },
        });
      }
      throw new Error("missing");
    });
    mockRunningCliServers.mockReturnValue([]);
    mockListServerDataDirs.mockReturnValue([
      { dir: `/ps/mainnet/${owner}`, owner, identity: null, pid: null },
      {
        dir: "/ps/mainnet/0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d",
        owner: "0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d",
        identity: null,
        pid: null,
      },
    ]);
    mockStopTunnelClients.mockResolvedValue([4242]);

    const { runCli } = await import("../../src/cli/index.js");
    expect(await runCli(["node", "vana", "server", "stop", "--json"])).toBe(0);
    expect(mockStopLocalServer).not.toHaveBeenCalled();
    // Only this account's dir: another account's tunnel is never touched.
    expect(mockStopTunnelClients.mock.calls).toEqual([
      [`/ps/mainnet/${owner}`],
    ]);
    expect(JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}")).toMatchObject({
      result: "not-running",
      stoppedTunnelClients: [4242],
    });
  });

  it("server stop stops the signed-in account's server", async () => {
    const owner = "0xaff7000000000000000000000000000000000001";
    mockReadFileSync.mockImplementation((filePath: string) => {
      if (String(filePath).endsWith("/auth.json")) {
        return JSON.stringify({
          account: {
            address: owner,
            session_token: "s",
            expires_at: "2099-01-01T00:00:00.000Z",
          },
        });
      }
      throw new Error("missing");
    });
    mockRunningCliServers.mockReturnValue([
      {
        dir: "/ps/mainnet",
        owner: "0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d",
        identity: null,
        pid: 9188,
      },
      { dir: `/ps/mainnet/${owner}`, owner, identity: null, pid: 9200 },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    expect(await runCli(["node", "vana", "server", "stop", "--json"])).toBe(0);
    expect(mockStopLocalServer).toHaveBeenCalledWith(`/ps/mainnet/${owner}`);
    expect(mockStopTunnelClients).toHaveBeenCalledWith(`/ps/mainnet/${owner}`);
    expect(JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}")).toMatchObject({
      result: "stopped",
      owner,
    });
  });

  it("shows the full authenticated account address in human status output", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastRunOutcome: "connected_and_ingested",
          dataState: "ingested_personal_server",
          lastCollectedAt: "2026-03-23T16:00:00.000Z",
        },
      },
    });
    mockReadFileSync.mockImplementation((filePath: string) => {
      if (String(filePath).endsWith("/auth.json")) {
        return JSON.stringify({
          account: {
            address: "0x2ab394e4be7c43ac360d226a31e1c90bc01aafa1",
            session_token: "vana_account_session",
            expires_at: "2027-04-22T19:25:14.420Z",
          },
          personal_server: {
            url: "https://0x2ab394e4be7c43ac360d226a31e1c90bc01aafa1.myvana.app",
            session_token: "vana_ps_session",
            expires_at: "2027-04-22T19:25:14.420Z",
          },
        });
      }
      throw new Error("missing");
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain(
      "Account:       0x2ab394e4be7c43ac360d226a31e1c90bc01aafa1",
    );
  });

  it("guides first run from status when the runtime is already installed", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {},
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("Next:");
    expect(stdout).toContain("vana connect github");
  });

  it("guides first run from status when the runtime is missing", async () => {
    runtimeState = "missing";
    mockListAvailableSources.mockResolvedValue([]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {},
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    // Compact status shows only the single most important next step
    expect(stdout).toContain("Next:");
    expect(stdout).toContain("vana setup");
  });

  it("fails cleanly in json mode when input is required", async () => {
    readyToCollect();
    runConnectorEvents = [
      {
        type: "needs-input",
        source: "steam",
        message: "Steam needs credentials",
        fields: ["username", "password"],
      },
      {
        type: "collection-complete",
        source: "steam",
        resultPath: "/tmp/.vana/steam-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "connect",
      "steam",
      "--json",
      "--no-input",
    ]);

    const lines = stdout
      .trim()
      .split("\n")
      .map((line) => cliEventSchema.parse(JSON.parse(line)));

    expect(exitCode).toBe(1);
    expect(lines).toContainEqual(
      expect.objectContaining({
        type: "needs-input",
        source: "steam",
      }),
    );
    expect(lines).toContainEqual(
      expect.objectContaining({
        type: "outcome",
        status: "needs_input",
        source: "steam",
      }),
    );
    expect(lines).not.toContainEqual(
      expect.objectContaining({
        type: "outcome",
        status: "connected_local_only",
        source: "steam",
      }),
    );
    expect(mockUpdateSourceState).not.toHaveBeenCalledWith(
      "steam",
      expect.objectContaining({
        lastRunOutcome: "connected_local_only",
      }),
    );
  });

  it("shows a clear human message when input is required in no-input mode", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
        description: "Exports GitHub data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "needs-input",
        source: "github",
        message: "Log in to GitHub",
        fields: ["username", "password"],
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "connect",
      "github",
      "--no-input",
    ]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain(
      "GitHub needs credentials. Run without --no-input to authenticate.",
    );
  });

  it("prints a clean manual-step message for legacy connectors in no-input mode", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "shop",
        name: "Shop",
        authMode: "legacy",
        description: "Exports Shop data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/shop/shop-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "legacy-auth",
        source: "shop",
        message:
          "This source needs a manual browser step, but prompting is disabled in --no-input mode.",
        logPath: "/tmp/logs/run.log",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "connect",
      "shop",
      "--no-input",
    ]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain("Manual step required for Shop.");
    expect(stderr).toContain(
      "Complete the browser step locally, then rerun vana connect shop.",
    );
    expect(stderr).not.toContain("LegacyAuthError");
  });

  it("prints a human manual-step message for legacy connectors", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "shop",
        name: "Shop",
        authMode: "legacy",
        description: "Exports Shop data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/shop/shop-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "legacy-auth",
        source: "shop",
        message: "Shop requires a manual browser step",
        logPath: "/tmp/logs/run.log",
      },
    ];
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", {
      configurable: true,
      value: "darwin",
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "shop"]);

    Object.defineProperty(process, "platform", {
      configurable: true,
      value: originalPlatform,
    });

    expect(exitCode).toBe(1);
    expect(stderr).toContain("Manual step required for Shop.");
    expect(stderr).toContain(
      "Complete the browser step locally, then rerun vana connect shop.",
    );
  });

  it("fails gracefully for legacy connectors without a local display server", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "shop",
        name: "Shop",
        authMode: "legacy",
        description: "Exports Shop data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/shop/shop-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    mockExistsSync.mockImplementation(
      (target: string) =>
        typeof target === "string" && target.includes("shop-playwright"),
    );
    const originalPlatform = process.platform;
    const originalDisplay = process.env.DISPLAY;
    const originalWayland = process.env.WAYLAND_DISPLAY;
    Object.defineProperty(process, "platform", {
      configurable: true,
      value: "linux",
    });
    delete process.env.DISPLAY;
    delete process.env.WAYLAND_DISPLAY;

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "shop"]);

    Object.defineProperty(process, "platform", {
      configurable: true,
      value: originalPlatform,
    });
    if (originalDisplay) {
      process.env.DISPLAY = originalDisplay;
    }
    if (originalWayland) {
      process.env.WAYLAND_DISPLAY = originalWayland;
    }

    expect(exitCode).toBe(1);
    expect(stderr).toContain(
      "Shop requires a browser window, but no display is available.",
    );
    expect(stderr).toContain("Run this command in a desktop terminal.");
  });

  it("requires renewed sign-in without presenting an expired account as current", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "scan",
      health: {
        status: "healthy",
        version: "1.19.0",
        uptime: 1,
        owner: "0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d",
      },
    });
    mockLoadCredentials.mockReturnValue(null);
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        account: {
          address: "0xbffbd3316ef8c6d8b8046151228c09840ae08d48",
          session_token: "expired",
          expires_at: "2026-01-01T00:00:00.000Z",
        },
        personal_server: null,
      }),
    );
    mockConfirm.mockResolvedValueOnce(false);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(7);
    // copy-assertion-ok: expired credentials must not present a past account as currently signed in.
    expect(stderr).toContain("Sign in to Vana before collecting data.");
    expect(stderr).toContain("vana login");
    expect(stderr).not.toContain("you are signed in as");
    mockLoadCredentials.mockReset();
    mockLoadCredentials.mockReturnValue(null);
  });

  it("still names the signed-in identity when the login is current", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "scan",
      health: {
        status: "healthy",
        version: "1.19.0",
        uptime: 1,
        owner: "0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d",
      },
    });
    mockLoadCredentials.mockReturnValue(null);
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        account: {
          address: "0xbffbd3316ef8c6d8b8046151228c09840ae08d48",
          session_token: "current",
          expires_at: "2999-01-01T00:00:00.000Z",
        },
        personal_server: null,
      }),
    );
    mockConfirm.mockResolvedValueOnce(false);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(5);
    // copy-assertion-ok: the current-login warning identifies the live account, unlike the expired-login warning.
    expect(stderr).toContain("but you are signed in as");
    mockLoadCredentials.mockReset();
    mockLoadCredentials.mockReturnValue(null);
  });

  describe("another account's server, with nobody to ask", () => {
    const theirs = "0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d";
    const foreignTarget = {
      state: "available",
      url: "http://localhost:8080",
      source: "scan",
      health: {
        status: "healthy",
        version: "1.19.0",
        uptime: 1,
        owner: theirs,
      },
    };
    const signedIn = {
      account: {
        address: "0xaff7000000000000000000000000000000000001",
        session_token: "current",
        expires_at: "2999-01-01T00:00:00.000Z",
      },
      personal_server: null,
    };
    beforeEach(() => {
      mockListAvailableSources.mockResolvedValue([
        { id: "github", name: "GitHub", authMode: "interactive" },
      ]);
      mockDetectPersonalServerTarget.mockResolvedValue(foreignTarget);
      mockLoadCredentials.mockReturnValue(null);
    });
    afterEach(() => {
      mockLoadCredentials.mockReset();
      mockLoadCredentials.mockReturnValue(null);
    });

    function selectLogin(login: string) {
      mockLoadCredentials.mockReturnValue(null);
      mockReadFileSync.mockImplementation((file) => {
        if (!/auth(?:\..+)?\.json$/.test(String(file)))
          throw new Error("missing");
        return JSON.stringify({
          ...signedIn,
          account: {
            ...signedIn.account,
            expires_at:
              login === "expired"
                ? "2000-01-01T00:00:00.000Z"
                : signedIn.account.expires_at,
          },
        });
      });
    }

    it.each(
      ["current", "expired"].flatMap((login) =>
        ["--no-input", "--yes", "--ipc"].map((flag) => [login, flag]),
      ),
    )(
      "%s login, connect %s refuses to store data there",
      async (login, flag) => {
        selectLogin(login);
        const { runCli } = await import("../../src/cli/index.js");
        const exitCode = await runCli([
          "node",
          "vana",
          "connect",
          "github",
          flag,
          "--json",
        ]);

        expect(exitCode).toBe(login === "expired" ? 7 : 5);
        expect(mockConfirm).not.toHaveBeenCalled();
        expect(mockIngestResult).not.toHaveBeenCalled();
        expect(managedFetchCalls).toBe(0);
        const outcome = JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}");
        expect(outcome).toMatchObject(
          login === "expired"
            ? {
                type: "outcome",
                status: "needs_input",
                reason: "vana_sign_in_required",
              }
            : {
                type: "outcome",
                status: "personal_server_unavailable",
                reason: "personal_server_not_yours",
                personalServerOwner: theirs,
              },
        );
      },
    );

    it.each(["current", "expired"])(
      "a scheduled collect --all stores nothing there with %s login",
      async (login) => {
        selectLogin(login);
        mockReadCliState.mockResolvedValue({
          version: 1,
          sources: {
            github: {
              connectorInstalled: true,
              exportFrequency: "daily",
              lastCollectedAt: "2020-01-01T00:00:00.000Z",
              lastResultPath: "/tmp/results/github.json",
              dataState: "collected_local",
            },
          },
        });
        const previous = process.env.VANA_SCHEDULED_RUN;
        process.env.VANA_SCHEDULED_RUN = "1";
        try {
          const { runCli } = await import("../../src/cli/index.js");
          const exitCode = await runCli([
            "node",
            "vana",
            "collect",
            "--all",
            "--quiet",
            "--no-input",
          ]);

          expect(exitCode).toBe(login === "expired" ? 7 : 5);
          expect(mockIngestResult).not.toHaveBeenCalled();
          expect(managedFetchCalls).toBe(0);
        } finally {
          if (previous === undefined) delete process.env.VANA_SCHEDULED_RUN;
          else process.env.VANA_SCHEDULED_RUN = previous;
        }
      },
    );

    it.each(["current", "expired"])(
      "collect --all refuses pending-only uploads with %s login",
      async (login) => {
        selectLogin(login);
        mockReadCliState.mockResolvedValue({
          version: 1,
          sources: {
            github: {
              connectorInstalled: true,
              exportFrequency: "daily",
              lastCollectedAt: "2999-01-01T00:00:00.000Z",
              lastResultPath: "/tmp/results/github.json",
              dataState: "collected_local",
            },
          },
        });
        const { runCli } = await import("../../src/cli/index.js");
        const exitCode = await runCli([
          "node",
          "vana",
          "collect",
          "--all",
          "--no-input",
          "--json",
        ]);
        expect(exitCode).toBe(5);
        expect(mockIngestResult).not.toHaveBeenCalled();
        expect(JSON.parse(stdout.trim())).toMatchObject({
          syncedPendingCount: 0,
          sources: [
            {
              source: "github",
              outcome: "sync_pending",
            },
          ],
        });
      },
    );

    it.each(["current", "expired"])(
      "server sync refuses or asks first with %s login",
      async (login) => {
        selectLogin(login);
        mockReadCliState.mockResolvedValue({
          version: 1,
          sources: {
            github: {
              connectorInstalled: true,
              lastResultPath: "/tmp/results/github.json",
              dataState: "collected_local",
            },
          },
        });
        const { runCli } = await import("../../src/cli/index.js");
        expect(
          await runCli([
            "node",
            "vana",
            "server",
            "sync",
            "--no-input",
            "--json",
          ]),
        ).toBe(5);
        expect(JSON.parse(stdout.trim())).toMatchObject({
          error: "personal_server_not_yours",
          owner: theirs,
        });
        expect(mockIngestResult).not.toHaveBeenCalled();

        stdout = "";
        mockConfirm.mockResolvedValueOnce(false);
        expect(await runCli(["node", "vana", "server", "sync"])).toBe(5);
        expect(mockConfirm).toHaveBeenCalledTimes(1);
        expect(mockIngestResult).not.toHaveBeenCalled();

        mockConfirm.mockResolvedValueOnce(true);
        mockIngestResult.mockResolvedValue([
          {
            type: "ingest-skipped",
            source: "github",
            reason: "export_unattributed",
            message:
              "The legacy export has no collection account receipt and stays local.",
          },
        ]);
        expect(await runCli(["node", "vana", "server", "sync"])).toBe(5);
        expect(mockIngestResult).toHaveBeenCalledTimes(1);
      },
    );

    it("keeps same-owner sync usable after Account expiry", async () => {
      selectLogin("expired");
      mockDetectPersonalServerTarget.mockResolvedValue({
        ...foreignTarget,
        health: { ...foreignTarget.health, owner: signedIn.account.address },
      });
      mockReadCliState.mockResolvedValue({
        version: 1,
        sources: {
          github: {
            lastResultPath: "/tmp/results/github.json",
            exportReceipt: ownedReceipt(
              "/tmp/results/github.json",
              signedIn.account.address,
            ),
            dataState: "collected_local",
          },
        },
      });
      mockIngestResult.mockResolvedValue([
        { type: "ingest-complete", source: "github" },
      ]);
      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli([
          "node",
          "vana",
          "server",
          "sync",
          "--no-input",
          "--json",
        ]),
      ).toBe(0);
      expect(mockIngestResult).toHaveBeenCalledTimes(1);
      expect(mockConfirm).not.toHaveBeenCalled();
    });

    it.each(["env", "accountless"])(
      "keeps %s identity's unattributed pending export local",
      async (identity) => {
        if (identity === "env") {
          selectLogin("expired");
          vi.stubEnv("VANA_SESSION_TOKEN", "env-token");
        }
        mockReadCliState.mockResolvedValue({
          version: 1,
          sources: {
            github: {
              lastResultPath: "/tmp/results/github.json",
              dataState: "collected_local",
            },
          },
        });
        mockIngestResult.mockResolvedValue([
          {
            type: "ingest-skipped",
            source: "github",
            reason: "export_unattributed",
            message:
              "The export's collecting account is unknown; it stays local.",
          },
        ]);
        const { runCli } = await import("../../src/cli/index.js");
        expect(
          await runCli([
            "node",
            "vana",
            "server",
            "sync",
            "--no-input",
            "--json",
          ]),
        ).toBe(5);
        expect(mockIngestResult).toHaveBeenCalledTimes(1);
        expect(mockConfirm).not.toHaveBeenCalled();
      },
    );

    it("collect --all reports a retained failed export even when it is not automatically retried", async () => {
      selectLogin("expired");
      mockReadCliState.mockResolvedValue({
        version: 1,
        sources: {
          github: {
            lastResultPath: "/tmp/results/github.json",
            dataState: "ingest_failed",
          },
          shop: { dataState: "collected_local" },
        },
      });
      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli([
          "node",
          "vana",
          "collect",
          "--all",
          "--no-input",
          "--json",
        ]),
      ).toBe(5);
      expect(JSON.parse(stdout.trim())).toMatchObject({
        count: 0,
        syncedPendingCount: 0,
        sources: [
          expect.objectContaining({
            source: "github",
            outcome: "sync_pending",
          }),
        ],
      });
      expect(mockIngestResult).not.toHaveBeenCalled();
      expect(stderr).toBe("");
    });
  });

  it("guides recovery for runtime errors during connect", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
        description: "Exports GitHub data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "runtime-error",
        source: "github",
        message: "Browser navigation failed",
        logPath: "/tmp/logs/run.log",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain("Problem connecting GitHub.");
    expect(stderr).toContain("Browser navigation failed");
    expect(stderr).toContain("Retry: vana connect github");
  });

  it("shows collected data in json mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastResultPath: "/tmp/.vana/github-result.json",
          lastRunAt: "2026-03-14T13:10:03.677Z",
          dataState: "collected_local",
        },
      },
    });
    mockReadFile.mockResolvedValue(
      JSON.stringify({
        profile: { username: "tnunamak" },
        repositories: [{ name: "vana-connect" }],
        exportSummary: { details: "1 repository" },
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "data",
      "show",
      "github",
      "--json",
    ]);
    const parsed = cliDataShowSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed).toEqual({
      source: "github",
      name: "GitHub",
      path: "/tmp/.vana/github-result.json",
      summary: {
        lines: [
          "Profile: tnunamak",
          "Repositories: 1",
          "Latest repos: vana-connect",
        ],
      },
      lastRunAt: "2026-03-14T13:10:03.677Z",
      dataState: "collected_local",
      nextSteps: [
        "Print the path with `vana data path github`.",
        "Reconnect GitHub with `vana connect github`.",
        "Connect another source with `vana sources`.",
      ],
      data: {
        profile: { username: "tnunamak" },
        repositories: [{ name: "vana-connect" }],
        exportSummary: { details: "1 repository" },
      },
    });
  });

  it("renders a stable human transcript for data show", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastRunAt: "2026-03-14T13:10:03.677Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/.vana/github-result.json",
        },
      },
    });
    mockReadFile.mockResolvedValue(
      JSON.stringify({
        profile: { username: "tnunamak" },
        repositories: [{ name: "vana-connect" }, { name: "data-connectors" }],
        starred: [],
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "data", "show", "github"]);

    expect(exitCode).toBe(0);
    expect(normalizeRenderedTimestamps(stdout)).toMatchInlineSnapshot(`
      "GitHub data

        Profile: tnunamak
        Repositories: 2
        Latest repos: vana-connect, data-connectors
        Starred: 0

        Path:          /tmp/.vana/github-result.json
        Updated: <timestamp>
        State:         Saved locally

        Next: \`vana connect github\`
      "
    `);
  });

  it("returns guided next steps when data show is missing in json mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {},
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "data",
      "show",
      "github",
      "--json",
    ]);
    const parsed = datasetNotFoundErrorSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(1);
    expect(parsed).toEqual({
      error: "dataset_not_found",
      source: "github",
      message:
        "No collected dataset found for GitHub. Run `vana connect github` first.",
      nextSteps: ["Run `vana connect github` to collect data."],
    });
  });

  it("shows guided next steps when data show is missing in human mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
      },
      {
        id: "spotify",
        name: "Spotify",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        spotify: {
          lastResultPath: "/tmp/.vana/spotify-result.json",
          dataState: "collected_local",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "data", "show", "github"]);

    expect(exitCode).toBe(1);
    expect(stdout).toContain(
      "No collected dataset found for GitHub. Run `vana connect github` first.",
    );
    expect(stdout).toContain("Next: `vana connect github`");
  });

  it("renders a stable human transcript for data path", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastRunAt: "2026-03-14T13:10:03.677Z",
          dataState: "collected_local",
          lastResultPath: "/tmp/.vana/github-result.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "data", "path", "github"]);

    expect(exitCode).toBe(0);
    expect(stdout).toBe("/tmp/.vana/github-result.json\n");
  });

  it("orders collected datasets by most recent run first", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "chatgpt", name: "ChatGPT", authMode: "legacy" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastResultPath: "/tmp/.vana/github-result.json",
          lastRunAt: "2026-03-14T13:10:03.677Z",
          dataState: "collected_local",
        },
        chatgpt: {
          lastResultPath: "/tmp/.vana/chatgpt-result.json",
          lastRunAt: "2026-03-14T12:10:03.677Z",
          dataState: "collected_local",
        },
      },
    });
    mockReadFile.mockImplementation(async (filePath: string) =>
      JSON.stringify({
        profile: {
          username: filePath.includes("github") ? "tnunamak" : "chatgpt",
        },
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "data", "list", "--json"]);
    const parsed = cliDataListSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed).toMatchObject({
      count: 2,
      latestDataset: {
        source: "github",
        name: "GitHub",
        authMode: "interactive",
        dataState: "collected_local",
      },
      summary: {
        localCount: 2,
        syncedCount: 0,
        syncFailedCount: 0,
      },
      nextSteps: [
        "Inspect GitHub with `vana data show github`.",
        "Or print its path with `vana data path github`.",
        "Connect another source with `vana sources`.",
      ],
      datasets: [
        {
          source: "github",
          name: "GitHub",
          authMode: "interactive",
          dataState: "collected_local",
        },
        {
          source: "chatgpt",
          name: "ChatGPT",
          authMode: "legacy",
          dataState: "collected_local",
        },
      ],
    });
  });

  it("renders a stable human transcript for data list", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "spotify", name: "Spotify", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastResultPath: "/tmp/.vana/github-result.json",
          lastRunAt: "2026-03-14T13:10:03.677Z",
          dataState: "collected_local",
        },
        spotify: {
          lastResultPath: "/tmp/.vana/spotify-result.json",
          lastRunAt: "2026-03-13T16:23:00.000Z",
          dataState: "collected_local",
        },
      },
    });
    mockReadFile.mockImplementation(async (filePath: string) =>
      JSON.stringify(
        filePath.includes("github")
          ? {
              profile: { username: "tnunamak" },
              repositories: [
                { name: "vana-connect" },
                { name: "data-connect" },
              ],
              starred: [],
            }
          : {
              profile: { username: "tnunamak" },
              playlists: [{ name: "Focus" }, { name: "Deep Work" }],
            },
      ),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "data", "list"]);

    expect(exitCode).toBe(0);
    expect(normalizeRenderedTimestamps(stdout)).toMatchInlineSnapshot(`
      "Collected data (2)

      2 datasets · 2 local only · 0 synced

      GitHub local
        Profile: tnunamak
        Repositories: 2
        Latest repos: vana-connect, data-connect
        Starred: 0
        State:         Saved locally
        Updated: <timestamp>
        Path:          /tmp/.vana/github-result.json

      Spotify local
        Profile: tnunamak
        Playlists: 2
        Playlist names: Focus, Deep Work
        State:         Saved locally
        Updated: <timestamp>
        Path:          /tmp/.vana/spotify-result.json

        Next: \`vana data show github\`
      "
    `);
  });

  it("guides the first data collection from data list when nothing is collected", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {},
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "data", "list"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("No datasets yet.");
    expect(stdout).toContain("Next: `vana connect github`");
  });

  it("shows collected data paths in json mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastResultPath: "/tmp/.vana/github-result.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "data",
      "path",
      "github",
      "--json",
    ]);
    const parsed = cliDataPathSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed).toEqual({
      source: "github",
      name: "GitHub",
      path: "/tmp/.vana/github-result.json",
      lastRunAt: null,
      dataState: null,
      nextSteps: [
        "Inspect the dataset with `vana data show github`.",
        "Reconnect GitHub with `vana connect github`.",
      ],
    });
  });

  it("returns a structured error when a collected dataset path is missing", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "data",
      "path",
      "github",
      "--json",
    ]);
    const parsed = datasetNotFoundErrorSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(1);
    expect(parsed).toEqual({
      error: "dataset_not_found",
      source: "github",
      name: "GitHub",
      message:
        "No collected dataset found for GitHub. Run `vana connect github` first.",
    });
  });

  it("lists stored run logs in json mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "shop", name: "Shop", authMode: "legacy" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastRunAt: "2026-03-14T13:10:03.677Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastLogPath: "/tmp/.vana/logs/run-github.log",
        },
        shop: {
          lastRunAt: "2026-03-14T13:11:10.000Z",
          lastRunOutcome: "legacy_auth",
          dataState: "none",
          lastLogPath: "/tmp/.vana/logs/run-shop.log",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "logs", "--json"]);
    const parsed = cliLogsSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed).toEqual({
      count: 2,
      latestLog: {
        source: "shop",
        name: "Shop",
        path: "/tmp/.vana/logs/run-shop.log",
        lastRunAt: "2026-03-14T13:11:10.000Z",
        lastRunOutcome: "legacy_auth",
        dataState: null,
      },
      nextSteps: [
        "Inspect the latest issue log with `vana logs shop`.",
        "Inspect a successful run with `vana logs github`.",
        "Check overall status with `vana status`.",
      ],
      summary: {
        attentionCount: 1,
        successfulCount: 1,
        localCount: 1,
        syncedCount: 0,
      },
      logs: [
        {
          source: "shop",
          name: "Shop",
          path: "/tmp/.vana/logs/run-shop.log",
          lastRunAt: "2026-03-14T13:11:10.000Z",
          lastRunOutcome: "legacy_auth",
          dataState: null,
        },
        {
          source: "github",
          name: "GitHub",
          path: "/tmp/.vana/logs/run-github.log",
          lastRunAt: "2026-03-14T13:10:03.677Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
        },
      ],
    });
  });

  it("returns a structured log-not-found error in json mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {},
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "logs", "github", "--json"]);
    const parsed = logNotFoundErrorSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(1);
    expect(parsed).toEqual({
      error: "log_not_found",
      source: "github",
      message: "No stored run log found for GitHub.",
      nextSteps: ["Run `vana connect github` to create a new log."],
    });
  });

  it("renders a stable human transcript for logs", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "shop", name: "Shop", authMode: "legacy" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastRunAt: "2026-03-14T13:10:03.677Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastLogPath: "/tmp/.vana/logs/run-github.log",
        },
        shop: {
          lastRunAt: "2026-03-14T13:11:10.000Z",
          lastRunOutcome: "legacy_auth",
          dataState: "none",
          lastLogPath: "/tmp/.vana/logs/run-shop.log",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "logs"]);

    expect(exitCode).toBe(0);
    expect(normalizeRenderedTimestamps(stdout)).toMatchInlineSnapshot(`
      "Run logs (2)

      1 needs attention · 1 successful · 1 local

      Needs attention (1)
      Shop manual step
        Path:          /tmp/.vana/logs/run-shop.log
        Updated: <timestamp>

      Successful runs (1)
      GitHub local
        Path:          /tmp/.vana/logs/run-github.log
        Updated: <timestamp>

        Next: \`vana logs shop\`
      "
    `);
  });

  it("prioritizes higher-maturity sources in human output", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "chatgpt",
        name: "ChatGPT",
        description: "Exports ChatGPT data.",
        authMode: "legacy",
      },
      {
        id: "github",
        name: "GitHub",
        description: "Exports GitHub data.",
        authMode: "interactive",
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "sources"]);

    expect(exitCode).toBe(0);
    const renderedLines = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(
        (line) => line.startsWith("GitHub") || line.startsWith("ChatGPT"),
      );
    const githubIndex = renderedLines.findIndex((line) =>
      line.startsWith("GitHub"),
    );
    const chatgptIndex = renderedLines.findIndex((line) =>
      line.startsWith("ChatGPT"),
    );
    expect(githubIndex).toBeGreaterThanOrEqual(0);
    expect(chatgptIndex).toBeGreaterThanOrEqual(0);
    expect(githubIndex).toBeLessThan(chatgptIndex);
  });

  it("reports non-overlapping source summary counts in json mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
      {
        id: "spotify",
        name: "Spotify",
        authMode: "interactive",
      },
      {
        id: "shop",
        name: "Shop",
        authMode: "legacy",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          dataState: "collected_local",
          lastRunOutcome: "connected_local_only",
          lastResultPath: "/tmp/.vana/github-result.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "sources", "--json"]);
    const parsed = cliSourcesSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed.summary).toEqual({
      connectedCount: 1,
      readyCount: 1,
      manualCount: 1,
      installedCount: 0,
    });
  });

  it("omits a recommended source when only already-connected sources remain", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
      {
        id: "spotify",
        name: "Spotify",
        authMode: "interactive",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          dataState: "collected_local",
          lastRunOutcome: "connected_local_only",
          lastResultPath: "/tmp/.vana/github-result.json",
        },
        spotify: {
          dataState: "ingested_personal_server",
          lastRunOutcome: "connected_and_ingested",
          lastResultPath: "/tmp/.vana/spotify-result.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "sources", "--json"]);
    const parsed = cliSourcesSchema.parse(JSON.parse(stdout));

    expect(exitCode).toBe(0);
    expect(parsed.recommendedSource).toBeNull();
    expect(parsed.nextSteps).toEqual([
      "Inspect what you already collected with `vana data list`.",
      "Or browse the guided picker with `vana connect`.",
    ]);
  });

  it("renders a stable human transcript for sources", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        description: "Exports GitHub data.",
        authMode: "interactive",
      },
      {
        id: "spotify",
        name: "Spotify",
        description: "Exports Spotify data.",
        authMode: "interactive",
      },
      {
        id: "chatgpt",
        name: "ChatGPT",
        description: "Exports ChatGPT data.",
        authMode: "legacy",
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "sources"]);

    expect(exitCode).toBe(0);
    expect(stdout).toMatchInlineSnapshot(`
      "Available sources

      GitHub recommended
        Your GitHub data.
      Spotify
        Your Spotify data.
      ChatGPT
        Your ChatGPT data.

        Next: \`vana connect github\`
      "
    `);
  });

  it("orders status output by what needs attention first", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "spotify", name: "Spotify", authMode: "legacy" },
      { id: "steam", name: "Steam" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastRunOutcome: "needs_input",
          lastError: "Log in to GitHub",
        },
        spotify: {
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/.vana/spotify-result.json",
        },
        steam: {
          lastRunOutcome: "connector_unavailable",
          lastError: "No connector is available for steam right now.",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("1 healthy");
    expect(stdout).toContain("2 need attention");
    expect(stdout).toContain("Next: `vana connect github`");
  });

  it("suggests reviewing collected data when multiple sources are already connected", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "spotify", name: "Spotify", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/.vana/github-result.json",
        },
        spotify: {
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/.vana/spotify-result.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    // Compact status shows only the single most important next step
    expect(stdout).toContain("Next:");
    expect(stdout).toContain("vana data list");
  });

  it("prints source_required in json mode when connect source is missing", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "--json"]);
    const parsed = sourceRequiredErrorSchema.parse(JSON.parse(stdout));

    // Missing required source is bad usage per the exit-code table.
    expect(exitCode).toBe(2);
    expect(parsed).toEqual({
      error: "source_required",
      message:
        "Specify a source. Start with `vana connect github`, or run `vana sources` to see available options.",
      suggestedSource: {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    });
  });

  it("fails cleanly when connect source is missing in a non-interactive shell", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    const originalStdoutTty = process.stdout.isTTY;
    const originalStdinTty = process.stdin.isTTY;
    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: false,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: false,
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect"]);

    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: originalStdoutTty,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: originalStdinTty,
    });

    // Missing required source is bad usage per the exit-code table.
    expect(exitCode).toBe(2);
    expect(stdout).toContain(
      "Specify a source. Start with `vana connect github`, or run `vana sources` to see available options.",
    );
    expect(stdout).not.toContain("Choose a source to connect:");
  });

  it("groups guided connect choices by readiness", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "spotify", name: "Spotify", authMode: "interactive" },
      { id: "shop", name: "Shop", authMode: "legacy" },
    ]);
    mockSearchSelect.mockResolvedValueOnce("github");

    const originalStdoutTty = process.stdout.isTTY;
    const originalStdinTty = process.stdin.isTTY;
    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: true,
    });

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "connect"]);

    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: originalStdoutTty,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: originalStdinTty,
    });

    const callArgs = mockSearchSelect.mock.calls[0]?.[0];
    expect(callArgs).toBeDefined();
    const choices = callArgs.choices;
    expect(choices).toContainEqual(
      expect.objectContaining({ value: "github", name: "GitHub" }),
    );
    expect(choices).toContainEqual(
      expect.objectContaining({ value: "spotify", name: "Spotify" }),
    );
    expect(choices).toContainEqual(
      expect.objectContaining({
        value: "shop",
        name: "Shop",
        description: "browser login",
      }),
    );
  });

  it("puts connected sources first in guided connect choices", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
      { id: "spotify", name: "Spotify", authMode: "interactive" },
      { id: "shop", name: "Shop", authMode: "legacy" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          sessionPresent: true,
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/.vana/github-result.json",
        },
      },
    });
    mockSearchSelect.mockResolvedValueOnce("github");

    const originalStdoutTty = process.stdout.isTTY;
    const originalStdinTty = process.stdin.isTTY;
    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: true,
    });

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "connect"]);

    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: originalStdoutTty,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: originalStdinTty,
    });

    const callArgs = mockSearchSelect.mock.calls[0]?.[0];
    expect(callArgs).toBeDefined();
    const choices = callArgs.choices;
    // GitHub is connected so gets "connected" description
    expect(choices).toContainEqual(
      expect.objectContaining({
        value: "github",
        name: "GitHub",
        description: "connected",
      }),
    );
    expect(choices).toContainEqual(
      expect.objectContaining({ value: "spotify", name: "Spotify" }),
    );
    expect(choices).toContainEqual(
      expect.objectContaining({
        value: "shop",
        name: "Shop",
        description: "browser login",
      }),
    );
  });

  it("prints a clear message when the guided source picker is cancelled", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockSearchSelect.mockRejectedValueOnce(new ExitPromptError());
    const originalStdoutTty = process.stdout.isTTY;
    const originalStdinTty = process.stdin.isTTY;
    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: true,
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect"]);

    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: originalStdoutTty,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: originalStdinTty,
    });

    expect(exitCode).toBe(1);
    expect(mockSearchSelect).toHaveBeenCalled();
    expect(stdout).toContain("Cancelled.");
  });

  it("renders a stable human transcript for guided connect cancellation", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        description: "Exports GitHub data.",
        authMode: "interactive",
      },
      {
        id: "shop",
        name: "Shop",
        description: "Exports Shop data.",
        authMode: "legacy",
      },
    ]);
    mockSearchSelect.mockRejectedValueOnce(new ExitPromptError());
    const originalStdoutTty = process.stdout.isTTY;
    const originalStdinTty = process.stdin.isTTY;
    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: true,
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect"]);

    Object.defineProperty(process.stdout, "isTTY", {
      configurable: true,
      value: originalStdoutTty,
    });
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: originalStdinTty,
    });

    expect(exitCode).toBe(1);
    expect(stdout).toContain("Cancelled.");
  });

  it("prints a clear message when runtime setup is declined", async () => {
    readyToCollect();
    runtimeState = "missing";
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockConfirm.mockResolvedValueOnce(false);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(1);
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Continue?" }),
    );
    expect(stderr).toContain("Cancelled.");
  });

  it("prints a human success summary after collection completes", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        description:
          "Exports your GitHub profile, repositories, and starred repositories using Playwright browser automation.",
        authMode: "interactive",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "status-update",
        source: "github",
        logPath: "/tmp/logs/run.log",
        message: "Checking GitHub login...",
      },
      {
        type: "progress-update",
        source: "github",
        logPath: "/tmp/logs/run.log",
        phase: { step: 2, total: 3, label: "Repositories" },
        message: "Fetching repositories...",
      },
      {
        type: "status-update",
        source: "github",
        logPath: "/tmp/logs/run.log",
        message: "Complete! 2 repositories and 0 starred repos collected.",
      },
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/.vana/github-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockReadFile.mockResolvedValue(
      JSON.stringify({
        profile: { username: "tnunamak" },
        repositories: [{ name: "vana-connect" }, { name: "data-connect" }],
        starred: [],
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(0);
    expect(stderr).toContain("Connected GitHub.");
    expect(stderr).toContain(
      "Collected your GitHub data. Personal Server sync is pending.",
    );
    expect(stderr).toContain("Next:");
    expect(stderr).toContain("vana data show github");
    expect(
      telemetrySessionState.createdSession?.trackCliEvent,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "collection-complete",
        source: "github",
      }),
    );
    expect(
      telemetrySessionState.createdSession?.trackCliEvent,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "outcome",
        status: "connected_local_only",
        source: "github",
      }),
    );
  });

  it("handles cancelled terminal input cleanly during connect", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "needs-input",
        source: "github",
        message: "Log in to GitHub",
        fields: ["username", "password"],
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockInput.mockRejectedValueOnce(new ExitPromptError());

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain("Cancelled.");
    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "github",
      expect.objectContaining({
        lastRunOutcome: "needs_input",
        lastError: "Cancelled before input was completed.",
      }),
    );
  });

  it.each([
    { gated: false, eventType: "ingest-failed", exitCode: 0 },
    { gated: true, eventType: "ingest-failed", exitCode: 1 },
    { gated: true, eventType: "ingest-partial", exitCode: 1 },
  ])(
    "records $eventType with gated=$gated and exit $exitCode",
    async ({ gated, eventType, exitCode: expectedExitCode }) => {
      readyToCollect();
      mockListAvailableSources.mockResolvedValue([
        {
          id: "github",
          name: "GitHub",
          authMode: "interactive",
        },
      ]);
      fetchConnectorResult = {
        connectorPath: "/tmp/connectors/github/github-playwright.js",
        logPath: "/tmp/logs/fetch.log",
      };
      const factoryVerification = gated
        ? {
            version: 1,
            kind: "factory_collection_verified",
            status: "verified",
            receiptId: "11111111-1111-4111-8111-111111111111",
            jobId: "22222222-2222-4222-8222-222222222222",
            attemptId: "33333333-3333-4333-8333-333333333333",
            runId: "vana-test",
            sourceKey: "github",
            manifestConnectorKey: "github",
            requestedStreams: ["profile"],
            staticRunId: "44444444-4444-4444-8444-444444444444",
            staticFingerprint: "a".repeat(64),
            contextHash: "b".repeat(64),
            manifestSha256: "c".repeat(64),
            startSha256: "d".repeat(64),
            hostSha256: "e".repeat(64),
            evidenceSha256: "f".repeat(64),
            projectionSha256: "a".repeat(64),
            resultSha256: "b".repeat(64),
            context: { owner: null, destination: null },
            verifierVersion: 1,
            scope: "same_vana_run_protocol",
            schemaValidation: "collection-profile-subset-v1",
            ingestion: "not_run",
            readback: "not_performed",
          }
        : undefined;
      runConnectorEvents = [
        {
          type: "collection-complete",
          factoryVerification,
          source: "github",
          resultPath: "/tmp/.vana/github-result.json",
          logPath: "/tmp/logs/run.log",
        },
      ];
      mockIngestResult.mockResolvedValue([
        {
          type: eventType,
          source: "github",
          target: "http://localhost:8080",
          message: "server exploded",
        },
      ]);
      mockReadFile.mockResolvedValue(
        JSON.stringify({
          profile: { username: "tnunamak" },
        }),
      );

      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli(["node", "vana", "connect", "github"]);

      expect(exitCode).toBe(expectedExitCode);
      expect(stderr).toContain("Connected GitHub.");
      expect(stderr).toContain(
        "Collected your GitHub data, but Personal Server sync failed.",
      );
      expect(stderr).toContain("Retry: vana server sync");
      expect(mockUpdateSourceState).toHaveBeenLastCalledWith(
        "github",
        expect.objectContaining({
          lastRunOutcome: "ingest_failed",
          dataState: "ingest_failed",
          lastError:
            eventType === "ingest-partial"
              ? "Some verified scopes could not be stored. Run vana server sync to retry their accepted bytes."
              : "server exploded",
        }),
        { settle: expect.any(String) },
      );
    },
  );

  it("shows saved and synced details when Personal Server ingest succeeds", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/.vana/github-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount, status: "ok", version: "1", uptime: 1 },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-complete",
        source: "github",
        target: "http://localhost:8080",
      },
    ]);
    mockReadFile.mockResolvedValue(
      JSON.stringify({
        profile: { username: "tnunamak" },
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(0);
    expect(stderr).toContain("Connected GitHub.");
    expect(stderr).toContain(
      "Collected your GitHub data and synced it to your Personal Server.",
    );
    expect(mockUpdateSourceState).toHaveBeenLastCalledWith(
      "github",
      expect.objectContaining({
        lastRunOutcome: "connected_and_ingested",
        dataState: "ingested_personal_server",
      }),
      { settle: expect.any(String) },
    );
  });

  it("returns connector_unavailable when no connector exists", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([]);
    fetchConnectorResult = undefined as never;
    const runtimeImport = await import("../../src/runtime/index.js");
    const fetchSpy = vi
      .spyOn(runtimeImport.ManagedPlaywrightRuntime.prototype, "fetchConnector")
      .mockRejectedValueOnce(
        new Error("No connector is available for Steam right now."),
      );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "connect",
      "steam",
      "--json",
    ]);

    fetchSpy.mockRestore();

    expect(exitCode).toBe(1);
    const lines = stdout
      .trim()
      .split("\n")
      .map((line) => cliEventSchema.parse(JSON.parse(line)));
    expect(lines).toContainEqual(
      expect.objectContaining({
        type: "outcome",
        status: "connector_unavailable",
        source: "steam",
        reason: "No connector is available for Steam right now.",
      }),
    );
  });

  it("shows next steps when no connector exists in human mode", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
      {
        id: "shop",
        name: "Shop",
        authMode: "legacy",
      },
    ]);
    fetchConnectorResult = undefined as never;
    const runtimeImport = await import("../../src/runtime/index.js");
    const fetchSpy = vi
      .spyOn(runtimeImport.ManagedPlaywrightRuntime.prototype, "fetchConnector")
      .mockRejectedValueOnce(
        new Error("No connector is available for steam right now."),
      );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "steam"]);

    fetchSpy.mockRestore();

    expect(exitCode).toBe(1);
    expect(stderr).toContain("Steam is not available.");
    expect(stderr).toContain("vana sources");
  });

  it("mentions reusable sessions when a browser profile exists", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "needs-input",
        source: "github",
        message: "Log in to GitHub",
        fields: ["username", "password"],
      },
    ];
    mockExistsSync.mockImplementation(
      (value) =>
        typeof value === "string" && value.includes("github-playwright"),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "connect",
      "github",
      "--no-input",
    ]);

    expect(exitCode).toBe(1);
    // The new design doesn't narrate session reuse; it simply tries and fails
    expect(stderr).toContain(
      "GitHub needs credentials. Run without --no-input to authenticate.",
    );
  });

  it("shows source detail in json mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        company: "Microsoft",
        description: "Your GitHub data",
        version: "1.2.0",
        exportFrequency: "daily",
        authMode: "interactive",
      },
    ]);
    mockReadCachedConnectorMetadata.mockResolvedValue({
      id: "github",
      version: "1.2.0",
      scopes: [
        { scope: "repos", label: "Repositories", description: "Your repos" },
      ],
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "sources",
      "github",
      "--json",
    ]);

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.id).toBe("github");
    expect(parsed.version).toBe("1.2.0");
    expect(parsed.scopeLabels).toContain("Repositories");
  });

  it("shows source detail in human mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        company: "Microsoft",
        description: "Your GitHub data",
        version: "1.2.0",
        exportFrequency: "daily",
        authMode: "interactive",
      },
    ]);
    mockReadCachedConnectorMetadata.mockResolvedValue({
      id: "github",
      version: "1.2.0",
      scopes: [{ scope: "repos", label: "Repositories" }],
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "sources", "github"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("GitHub");
    expect(stdout).toContain("Collects");
    expect(stdout).toContain("Repositories");
  });

  it("returns error for unknown source detail", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub" },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "sources",
      "nonexistent",
      "--json",
    ]);

    expect(exitCode).toBe(1);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.error).toBe("unknown_source");
  });

  it("returns compact JSON from status --json", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          sessionPresent: true,
          lastRunAt: "2026-03-15T10:00:00Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/results/github.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status", "--json"]);

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.runtime).toBe("installed");
    expect(parsed.personalServer).toBeDefined();
    expect(parsed.sources).toEqual({ connected: 1, needsAttention: 0 });
    expect(parsed.next).toEqual(expect.any(String));
  });

  it("rejects collect when not previously connected", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "collect",
      "github",
      "--json",
    ]);

    expect(exitCode).toBe(1);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.error).toBe("not_previously_connected");
  });

  it("allows collect when previously connected", async () => {
    readyToCollect();
    mockReadFile.mockResolvedValue(
      JSON.stringify({ profile: { id: "fixture" } }),
    );
    selectExportAccount();
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          sessionPresent: true,
          lastRunAt: "2026-03-15T10:00:00Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/results/github.json",
          exportReceipt: ownedReceipt("/tmp/results/github.json"),
        },
      },
    });
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/results/github.json",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "collect", "github"]);

    expect(exitCode).toBe(0);
  });

  it("titles a collect run Collect, not Connect", async () => {
    readyToCollect();
    mockReadFile.mockResolvedValue(
      JSON.stringify({ profile: { id: "fixture" } }),
    );
    selectExportAccount();
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          sessionPresent: true,
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/results/github.json",
          exportReceipt: ownedReceipt("/tmp/results/github.json"),
        },
      },
    });
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/results/github.json",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    expect(await runCli(["node", "vana", "collect", "github"])).toBe(0);
    const output = stdout + stderr;
    expect(output).toContain("Collect GitHub");
    expect(output).not.toContain("Connect GitHub");
  });

  describe("status grouping", () => {
    it("counts a source synced after a failed sync as healthy, and an installed one as not collected", async () => {
      mockListAvailableSources.mockResolvedValue([
        { id: "github", name: "GitHub", authMode: "interactive" },
        { id: "slack", name: "Slack", authMode: "interactive" },
        { id: "claude-code-local", name: "Claude Code", authMode: "automated" },
      ]);
      mockReaddir.mockImplementation(
        async (dir: string, opts?: { withFileTypes?: boolean }) => {
          if (opts?.withFileTypes) {
            return [{ name: "slack", isDirectory: () => true }];
          }
          if (String(dir).endsWith("/slack")) return ["slack-playwright.js"];
          return [];
        },
      );
      mockReadCliState.mockResolvedValue({
        version: 1,
        sources: {
          // A run whose sync failed, then a `vana server sync` that stored
          // everything: state files written before the fix keep the outcome.
          github: {
            connectorInstalled: true,
            lastRunOutcome: "ingest_failed",
            dataState: "ingested_personal_server",
            lastResultPath: "/tmp/results/github.json",
            ingestScopes: [{ scope: "github.repos", status: "stored" }],
          },
          // A connector id that was renamed long ago, with nothing collected.
          "claude-code": {
            lastRunAt: "2026-05-01T00:00:00.000Z",
            lastRunOutcome: "connector_unavailable",
            dataState: "none",
          },
        },
      });

      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "status"])).toBe(0);

      expect(stdout).toContain("Sources:       1 healthy, 1 not collected yet");
      expect(stdout).not.toContain("Needs attention");
      expect(stdout).toMatch(/Healthy \(1\)\n\s+GitHub:\s+synced/);
      expect(stdout).toMatch(/Not collected yet \(1\)\n\s+Slack:\s+installed/);
      expect(stdout).toContain("Run `vana connect slack` to collect data.");
      expect(stdout).not.toContain("Claude-code");
      expect(stdout).not.toContain("No connector available");

      stdout = "";
      expect(await runCli(["node", "vana", "status", "--json"])).toBe(0);
      const payload = JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}");
      expect(payload.sources.needsAttention).toBe(0);
    });

    it("keeps a partial sync under attention", async () => {
      mockListAvailableSources.mockResolvedValue([
        { id: "github", name: "GitHub", authMode: "interactive" },
      ]);
      mockReadCliState.mockResolvedValue({
        version: 1,
        sources: {
          github: {
            connectorInstalled: true,
            lastRunOutcome: "connected_and_ingested",
            dataState: "ingested_personal_server",
            lastResultPath: "/tmp/results/github.json",
            ingestScopes: [
              { scope: "github.repos", status: "stored" },
              { scope: "github.starred", status: "failed", error: "timeout" },
            ],
          },
        },
      });

      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "status"])).toBe(0);
      expect(stdout).toMatch(
        /Needs attention \(1\)\n\s+GitHub:\s+partial sync/,
      );
    });

    it("server sync settles the failed outcome it fixed", async () => {
      selectExportAccount();
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8080",
        health: { owner: exportAccount },
      });
      mockReadCliState.mockResolvedValue({
        version: 1,
        sources: {
          github: {
            connectorInstalled: true,
            lastRunOutcome: "ingest_failed",
            lastResultPath: "/tmp/results/github.json",
            exportReceipt: ownedReceipt("/tmp/results/github.json"),
            dataState: "ingest_failed",
            ingestScopes: [
              { scope: "github.repos", status: "failed", error: "HTTP 401" },
            ],
          },
        },
      });
      mockIngestResult.mockResolvedValue([
        {
          type: "ingest-complete",
          source: "github",
          scopeResults: [{ scope: "github.repos", status: "stored" }],
        },
      ]);

      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "server", "sync", "--json"])).toBe(
        0,
      );
      expect(mockUpdateSourceState).toHaveBeenCalledWith(
        "github",
        expect.objectContaining({
          dataState: "ingested_personal_server",
          lastRunOutcome: "connected_and_ingested",
        }),
        { settle: "accepted-export" },
      );
    });
  });

  describe("source ids and lookups", () => {
    const catalog = [
      { id: "claude-code-local", name: "Claude Code", authMode: "automated" },
      { id: "claude-export", name: "Claude", authMode: "automated" },
      { id: "github", name: "GitHub", authMode: "interactive" },
    ];

    it("lists the id next to a name that does not spell it", async () => {
      mockListAvailableSources.mockResolvedValue(catalog);
      mockReadCliState.mockResolvedValue({ version: 1, sources: {} });

      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "sources"])).toBe(0);
      expect(stdout).toContain("Claude Code (claude-code-local)");
      expect(stdout).toContain("Claude (claude-export)");
      expect(stdout).not.toContain("(github)");
    });

    it("finds a source by a name-like spelling", async () => {
      mockListAvailableSources.mockResolvedValue(catalog);
      mockReadCliState.mockResolvedValue({ version: 1, sources: {} });

      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli(["node", "vana", "sources", "claude-code", "--json"]),
      ).toBe(0);
      expect(JSON.parse(stdout.trim()).id).toBe("claude-code-local");
    });

    it("suggests the closest id for an unknown source", async () => {
      mockListAvailableSources.mockResolvedValue(catalog);
      mockReadCliState.mockResolvedValue({ version: 1, sources: {} });

      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "sources", "githb"])).toBe(1);
      expect(stdout).toContain(
        "Unknown source: githb. Did you mean github? Run `vana sources` to see available options.",
      );
    });

    it("data show calls an unknown id unknown and points at vana sources", async () => {
      mockListAvailableSources.mockResolvedValue(catalog);
      mockReadCliState.mockResolvedValue({ version: 1, sources: {} });

      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli(["node", "vana", "data", "show", "nonexistent"]),
      ).toBe(1);
      expect(stdout).toContain(
        "Unknown source: nonexistent. Run `vana sources` to see available options.",
      );
      expect(stdout).toContain("Next: `vana sources`");
      expect(stdout).not.toContain("Nonexistent");
      expect(stdout).not.toContain("vana connect nonexistent");

      stdout = "";
      expect(
        await runCli(["node", "vana", "data", "show", "nonexistent", "--json"]),
      ).toBe(1);
      expect(JSON.parse(stdout.trim())).toMatchObject({
        error: "unknown_source",
        source: "nonexistent",
        suggestedSource: null,
      });
    });

    it("data show resolves a display-name spelling to the id", async () => {
      mockListAvailableSources.mockResolvedValue(catalog);
      mockReadCliState.mockResolvedValue({ version: 1, sources: {} });

      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli(["node", "vana", "data", "show", "Claude Code"]),
      ).toBe(1);
      expect(stdout).toContain(
        "No collected dataset found for Claude Code. Run `vana connect claude-code-local` first.",
      );
    });

    it("data show names a failed run that left an empty result file", async () => {
      mockListAvailableSources.mockResolvedValue([
        { id: "youtube", name: "YouTube", authMode: "interactive" },
      ]);
      mockReadCliState.mockResolvedValue({
        version: 1,
        sources: {
          youtube: {
            connectorInstalled: true,
            lastRunOutcome: "runtime_error",
            lastError: "Sign-in did not finish.",
            lastLogPath: "/tmp/.vana/logs/run-youtube.log",
          },
        },
      });
      mockExistsSync.mockImplementation(
        (filePath: string) => filePath === "/tmp/.vana/results/youtube.json",
      );

      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "data", "show", "youtube"])).toBe(1);
      expect(stdout).toContain(
        "YouTube has no data: the last run failed (Sign-in did not finish).",
      );
      expect(stdout).toContain("/tmp/.vana/logs/run-youtube.log");
      expect(stdout).toContain("/tmp/.vana/results/youtube.json");
      expect(stdout).not.toContain("No collected dataset found");

      stdout = "";
      expect(
        await runCli(["node", "vana", "data", "show", "youtube", "--json"]),
      ).toBe(1);
      const parsed = datasetNotFoundErrorSchema.parse(
        JSON.parse(stdout.trim()),
      );
      expect(parsed).toMatchObject({
        logPath: "/tmp/.vana/logs/run-youtube.log",
        resultPath: "/tmp/.vana/results/youtube.json",
      });
    });

    it("data show says an empty result file holds no data", async () => {
      mockListAvailableSources.mockResolvedValue([
        { id: "youtube", name: "YouTube", authMode: "interactive" },
      ]);
      mockReadCliState.mockResolvedValue({ version: 1, sources: {} });
      mockExistsSync.mockImplementation(
        (filePath: string) => filePath === "/tmp/.vana/results/youtube.json",
      );

      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "data", "show", "youtube"])).toBe(1);
      expect(stdout).toContain(
        "YouTube's last run saved an empty result, with no data in it.",
      );
    });
  });

  it("doctor collapses identical per-scope sync errors", async () => {
    const unauthorized =
      'HTTP 401: {"error":{"code":401,"errorCode":"MISSING_AUTH","message":"Missing authentication"}}';
    const scopes = [
      "github.profile",
      "github.repos",
      "github.starred",
      "github.orgs",
      "github.gists",
      "github.followers",
    ];
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          lastRunAt: "2026-03-15T10:00:00Z",
          lastRunOutcome: "ingest_failed",
          dataState: "ingest_failed",
          lastResultPath: "/tmp/results/github.json",
          lastError: scopes
            .map((scope) => `${scope}: ${unauthorized}`)
            .join("; "),
          ingestScopes: scopes.map((scope) => ({
            scope,
            status: "failed",
            error: unauthorized,
          })),
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    expect(await runCli(["node", "vana", "doctor"])).toBe(0);
    expect(stdout).not.toContain('{"error"');
    expect(stdout).toContain("Authentication required (HTTP 401) for 6 scopes");
  });

  describe("local Collection Profile connectors", () => {
    const dir = "/abs/data-connectors";
    const entry = {
      path: dir,
      addedAt: "2026-09-28T00:00:00.000Z",
      displayName: "Slack",
      version: "0.1.0",
      humanInteraction: ["manual_action"],
    };

    // A checkout with one connector, as the mocked fs sees it.
    function layOutCheckout(key: string, manifest: Record<string, unknown>) {
      const present = new Set([
        `${dir}/connectors/${key}/index.ts`,
        `${dir}/connectors/${key}/manifest.json`,
        `${dir}/node_modules/tsx`,
      ]);
      mockExistsSync.mockImplementation((file: string) => present.has(file));
      mockReadFile.mockImplementation(async (file: string) => {
        if (file === `${dir}/connectors/${key}/manifest.json`) {
          return JSON.stringify(manifest);
        }
        throw new Error("missing");
      });
    }

    it("keeps the local checkout, streams and network through sign-in recovery", async () => {
      layOutCheckout("slack_browser", {
        connector_key: "slack_browser",
        version: "0.1.0",
        streams: [{ name: "messages" }],
      });
      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli([
          "node",
          "vana",
          "connect",
          "slack_browser",
          "--from",
          dir,
          "--streams",
          "messages",
          "--network",
          "moksha",
          "--json",
        ]),
      ).toBe(7);
      const outcome = JSON.parse(stdout.trim());
      expect(outcome.reason).toBe("vana_sign_in_required");
      expect(outcome.message).toContain("--from '/abs/data-connectors'");
      expect(outcome.message).toContain("--streams 'messages'");
      expect(outcome.remedy).toContain("--network moksha");
      expect(outcome.remedy).toContain("VANA_HOME");
      expect(pdppRuntimeOptions).toEqual([]);
    });

    it("connectors add validates the directory and saves an absolute path", async () => {
      layOutCheckout("slack_browser", {
        connector_key: "slack_browser",
        version: "0.1.0",
        display_name: "Slack",
        streams: [{ name: "messages" }],
        capabilities: { human_interaction: ["manual_action"] },
      });
      mockListAvailableSources.mockResolvedValue([
        { id: "github", name: "GitHub" },
      ]);

      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "connectors",
        "add",
        "Slack_Browser",
        "--from",
        dir,
        "--json",
      ]);

      expect(exitCode).toBe(0);
      expect(JSON.parse(stdout.trim())).toEqual({
        ok: true,
        key: "slack_browser",
        path: dir,
        addedAt: expect.any(String),
        displayName: "Slack",
        version: "0.1.0",
        humanInteraction: ["manual_action"],
        replaced: false,
        conflicts: [],
      });
      expect(mockUpdateCliConfig).toHaveBeenCalledWith({
        localConnectors: {
          slack_browser: {
            path: dir,
            addedAt: expect.any(String),
            displayName: "Slack",
            version: "0.1.0",
            humanInteraction: ["manual_action"],
          },
        },
      });
    });

    it("connectors add accepts --path and prints where it runs from", async () => {
      layOutCheckout("slack_browser", {
        connector_key: "slack_browser",
        version: "0.1.0",
        display_name: "Slack",
        streams: [{ name: "messages" }],
      });
      mockListAvailableSources.mockResolvedValue([]);

      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "connectors",
        "add",
        "slack_browser",
        "--path",
        dir,
      ]);

      expect(exitCode).toBe(0);
      expect(stdout).toContain(
        `Registered slack_browser (Slack 0.1.0) from ${dir}`,
      );
      expect(stdout).toContain("unsigned");
      expect(stdout).toContain("vana connect slack_browser");
    });

    it("connectors add refuses a manifest for another connector", async () => {
      layOutCheckout("slack_browser", {
        connector_key: "whoop",
        version: "0.1.0",
        streams: [{ name: "messages" }],
      });
      mockListAvailableSources.mockResolvedValue([]);

      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "connectors",
        "add",
        "slack_browser",
        "--from",
        dir,
        "--json",
      ]);

      expect(exitCode).toBe(1);
      expect(JSON.parse(stdout.trim())).toMatchObject({
        ok: false,
        error: "invalid_connector",
        message: expect.stringContaining("connector_key whoop"),
      });
      expect(mockUpdateCliConfig).not.toHaveBeenCalled();
    });

    it("connectors add refuses a legacy or pinned key unless --force", async () => {
      layOutCheckout("github", {
        connector_key: "github",
        version: "0.1.0",
        streams: [{ name: "repositories" }],
      });
      mockListAvailableSources.mockResolvedValue([
        { id: "github", name: "GitHub" },
      ]);

      const { runCli } = await import("../../src/cli/index.js");
      const refused = await runCli([
        "node",
        "vana",
        "connectors",
        "add",
        "github",
        "--from",
        dir,
        "--json",
      ]);
      expect(refused).toBe(1);
      expect(JSON.parse(stdout.trim())).toMatchObject({
        ok: false,
        error: "conflict",
        conflicts: ["legacy"],
        message: expect.stringContaining("--force"),
      });
      expect(mockUpdateCliConfig).not.toHaveBeenCalled();

      stdout = "";
      const forced = await runCli([
        "node",
        "vana",
        "connectors",
        "add",
        "github",
        "--from",
        dir,
        "--force",
      ]);
      expect(forced).toBe(0);
      expect(stdout).toContain(
        "Warning: github shadows a legacy registry connector",
      );
      expect(mockUpdateCliConfig).toHaveBeenCalledTimes(1);
    });

    it("connectors add needs a directory", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "connectors",
        "add",
        "slack_browser",
      ]);
      expect(exitCode).toBe(2);
      expect(stderr).toContain("--from <dir>");
    });

    it("connectors list shows saved entries", async () => {
      mockReadCliConfig.mockResolvedValue({
        localConnectors: {
          slack_browser: { ...entry, gitHead: "0123456789abcdef01234567" },
        },
      });

      const { runCli } = await import("../../src/cli/index.js");
      expect(
        await runCli(["node", "vana", "connectors", "list", "--json"]),
      ).toBe(0);
      expect(JSON.parse(stdout.trim())).toEqual({
        count: 1,
        connectors: [
          {
            key: "slack_browser",
            ...entry,
            gitHead: "0123456789abcdef01234567",
          },
        ],
      });

      stdout = "";
      expect(await runCli(["node", "vana", "connectors", "list"])).toBe(0);
      expect(stdout).toContain("Local connectors");
      expect(stdout).toContain("slack_browser");
      expect(stdout).toContain("0.1.0");
      expect(stdout).toContain("(git 0123456789ab)");
    });

    it("connectors list says when nothing is registered", async () => {
      const { runCli } = await import("../../src/cli/index.js");
      expect(await runCli(["node", "vana", "connectors", "list"])).toBe(0);
      expect(stdout).toContain("No local connectors are registered.");
    });

    it("connectors remove forgets an entry and keeps the rest", async () => {
      mockReadCliConfig.mockResolvedValue({
        localConnectors: {
          slack_browser: entry,
          other: { ...entry, displayName: "Other" },
        },
      });

      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "connectors",
        "remove",
        "slack_browser",
        "--json",
      ]);
      expect(exitCode).toBe(0);
      expect(JSON.parse(stdout.trim())).toEqual({
        ok: true,
        key: "slack_browser",
        removed: true,
      });
      expect(mockUpdateCliConfig).toHaveBeenCalledWith({
        localConnectors: { other: { ...entry, displayName: "Other" } },
      });

      stdout = "";
      mockReadCliConfig.mockResolvedValue({ localConnectors: {} });
      expect(
        await runCli(["node", "vana", "connectors", "remove", "slack_browser"]),
      ).toBe(0);
      expect(stdout).toContain("No local connector named slack_browser");
    });

    it("collect runs a saved local connector, not the legacy runtime", async () => {
      readyToCollect();
      mockReadFile.mockResolvedValue(
        JSON.stringify({ profile: { id: "fixture" } }),
      );
      selectExportAccount();
      // The entry needs a manual browser step; a headless Linux runner (CI)
      // has no display and would stop before the runtime is chosen.
      vi.stubEnv("DISPLAY", ":0");
      mockReadCliConfig.mockResolvedValue({
        localConnectors: { slack_browser: entry },
      });
      mockListAvailableSources.mockResolvedValue([
        {
          id: "slack_browser",
          name: "Slack",
          authMode: "legacy",
          runtime: "pdpp",
          origin: "local",
          localPath: dir,
        },
      ]);
      mockReadCliState.mockResolvedValue({
        version: 1,
        sources: {
          slack_browser: {
            connectorInstalled: true,
            sessionPresent: true,
            lastRunAt: "2026-09-27T10:00:00Z",
            lastRunOutcome: "connected_local_only",
            dataState: "collected_local",
            lastResultPath: "/tmp/results/slack_browser.json",
            exportReceipt: ownedReceipt("/tmp/results/slack_browser.json"),
          },
        },
      });
      pdppRunConnectorEvents = [
        {
          type: "local-connector",
          source: "slack_browser",
          connectorPath: dir,
          message: `Running slack_browser from ${dir}`,
          logPath: "/tmp/logs/run.log",
        },
        {
          type: "collection-complete",
          source: "slack_browser",
          resultPath: "/tmp/results/slack_browser.json",
        },
      ];

      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "collect",
        "slack_browser",
        "--json",
      ]);

      expect(exitCode).toBe(0);
      expect(managedFetchCalls).toBe(0);
      // No --from: the runtime looks the saved entry up itself.
      expect(pdppRuntimeOptions).toEqual([
        { from: undefined, owner: exportAccount },
      ]);
      const events = stdout
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(events).toContainEqual({
        type: "local-connector",
        source: "slack_browser",
        connectorPath: dir,
        message: `Running slack_browser from ${dir}`,
        logPath: "/tmp/logs/run.log",
      });
      for (const event of events) {
        if (event.type !== "outcome") cliEventSchema.parse(event);
      }
    });

    it("connect prints where a saved local connector runs from", async () => {
      readyToCollect();
      mockReadFile.mockResolvedValue(
        JSON.stringify({ profile: { id: "fixture" } }),
      );
      mockReadCliConfig.mockResolvedValue({
        localConnectors: { slack_browser: entry },
      });
      mockListAvailableSources.mockResolvedValue([
        {
          id: "slack_browser",
          name: "Slack",
          runtime: "pdpp",
          origin: "local",
          localPath: dir,
        },
      ]);
      pdppRunConnectorEvents = [
        {
          type: "local-connector",
          source: "slack_browser",
          connectorPath: dir,
          message: `Running slack_browser from ${dir}`,
        },
        {
          type: "collection-complete",
          source: "slack_browser",
          resultPath: "/tmp/results/slack_browser.json",
        },
      ];

      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "connect",
        "slack_browser",
      ]);

      expect(exitCode).toBe(0);
      expect(managedFetchCalls).toBe(0);
      expect(`${stdout}${stderr}`).toContain(
        `Running slack_browser from ${dir}`,
      );
    });

    it("sources <key> lists a local connector's streams as scopes", async () => {
      layOutCheckout("slack_browser", {
        connector_key: "slack_browser",
        version: "0.1.0",
        display_name: "Slack",
        streams: [
          { name: "messages", display: { label: "Your messages" } },
          { name: "channels" },
        ],
      });
      mockListAvailableSources.mockResolvedValue([
        {
          id: "slack_browser",
          name: "Slack",
          version: "0.1.0",
          authMode: "legacy",
          runtime: "pdpp",
          origin: "local",
          localPath: dir,
        },
      ]);

      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "sources",
        "slack_browser",
        "--json",
      ]);

      expect(exitCode).toBe(0);
      expect(JSON.parse(stdout.trim())).toMatchObject({
        id: "slack_browser",
        origin: "local",
        localPath: dir,
        scopes: [
          { scope: "slack_browser.messages", label: "Your messages" },
          { scope: "slack_browser.channels", label: "slack_browser.channels" },
        ],
        scopeLabels: ["Your messages", "slack_browser.channels"],
      });
    });
  });

  it("server sync returns error when no server is available", async () => {
    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "sync", "--json"]);

    expect(exitCode).toBe(1);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.error).toBe("personal_server_unavailable");
  });

  it("server sync succeeds with pending datasets", async () => {
    selectExportAccount();
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount },
    });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          lastResultPath: "/tmp/results/github.json",
          exportReceipt: ownedReceipt("/tmp/results/github.json"),
          dataState: "collected_local",
        },
      },
    });
    mockIngestResult.mockResolvedValue([
      { type: "ingest-complete", source: "github" },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "sync", "--json"]);

    expect(exitCode).toBe(0);
    const lines = stdout.trim().split("\n");
    const lastLine = JSON.parse(lines[lines.length - 1]);
    expect(lastLine.syncedCount).toBe(1);
  });

  it("server sync reports no pending datasets", async () => {
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
    });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          lastResultPath: "/tmp/results/github.json",
          dataState: "ingested_personal_server",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "sync", "--json"]);

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.syncedCount).toBe(0);
  });

  it("collect --all flushes pending sync work even when no sources are due", async () => {
    selectExportAccount();
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount },
    });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          exportFrequency: "1d",
          lastCollectedAt: new Date().toISOString(),
          lastResultPath: "/tmp/results/github.json",
          exportReceipt: ownedReceipt("/tmp/results/github.json"),
          dataState: "ingest_unavailable",
        },
      },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-complete",
        source: "github",
        scopeResults: [{ scope: "github.profile", status: "stored" }],
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "collect",
      "--all",
      "--json",
    ]);

    expect(exitCode).toBe(0);
    expect(mockIngestResult).toHaveBeenCalledWith(
      "github",
      "/tmp/results/github.json",
      expect.objectContaining({
        state: "available",
        url: "http://localhost:8080",
      }),
      {
        export: {
          kind: "retry",
          receipt: ownedReceipt("/tmp/results/github.json"),
        },
      },
    );

    const parsed = JSON.parse(stdout.trim());
    expect(parsed.syncedPendingCount).toBe(1);
    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "github",
      expect.objectContaining({
        dataState: "ingested_personal_server",
        ingestScopes: expect.arrayContaining([
          expect.objectContaining({
            scope: "github.profile",
            status: "stored",
          }),
        ]),
      }),
      { settle: "accepted-export" },
    );
  });

  it("collect --all exits non-zero and says so on stderr when sync fails, even with --quiet", async () => {
    selectExportAccount();
    // A scheduled run once printed nothing and exited 0 every night while
    // every source's sync was answered with a 401.
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount },
    });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          exportFrequency: "1d",
          lastCollectedAt: new Date().toISOString(),
          lastResultPath: "/tmp/results/github.json",
          exportReceipt: ownedReceipt("/tmp/results/github.json"),
          dataState: "ingest_unavailable",
        },
      },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-failed",
        source: "github",
        message: "HTTP 401",
        scopeResults: [
          { scope: "github.profile", status: "failed", error: "HTTP 401" },
        ],
      },
    ]);
    const previous = process.env.VANA_SCHEDULED_RUN;
    process.env.VANA_SCHEDULED_RUN = "1";
    try {
      const { runCli } = await import("../../src/cli/index.js");
      const exitCode = await runCli([
        "node",
        "vana",
        "collect",
        "--all",
        "--quiet",
        "--no-input",
      ]);

      expect(exitCode).toBe(1);
      expect(stdout).toBe("");
      expect(stderr).toContain("1 of 1 source(s) did not collect and sync");
      expect(stderr).toContain("github: sync failed (HTTP 401)");
      expect(mockRecordScheduledRun).toHaveBeenCalledWith(
        expect.objectContaining({
          exitCode: 1,
          sources: [
            { source: "github", outcome: "sync_failed", error: "HTTP 401" },
          ],
        }),
      );
    } finally {
      if (previous === undefined) delete process.env.VANA_SCHEDULED_RUN;
      else process.env.VANA_SCHEDULED_RUN = previous;
    }
  });

  it("collect --all run by hand records no scheduled run", async () => {
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "unavailable",
      url: null,
    });
    mockReadCliState.mockResolvedValue({ version: 1, sources: {} });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "collect", "--all"]);

    expect(exitCode).toBe(0);
    expect(mockRecordScheduledRun).not.toHaveBeenCalled();
  });

  it("status names the last scheduled collection and its log when it failed", async () => {
    mockListAvailableSources.mockResolvedValue([]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {},
      lastScheduledRun: {
        startedAt: "2026-10-06T04:12:00.000Z",
        finishedAt: "2026-10-06T04:13:00.000Z",
        exitCode: 1,
        logPath: "/Users/x/.vana/logs/schedule.log",
        sources: ["a", "b", "c", "d", "e", "f"].map((source) => ({
          source,
          outcome: "sync_failed",
          error: "HTTP 401",
        })),
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("Last scheduled collection");
    expect(stdout).toContain(
      "6 of 6 failed to sync (see /Users/x/.vana/logs/schedule.log)",
    );
  });

  it("doctor shows freshness with relative time", async () => {
    const recentDate = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          sessionPresent: true,
          lastRunAt: recentDate,
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/results/github.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "doctor"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("1h ago");
  });

  it("status shows version update hint as next step", async () => {
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
        version: "2.0.0",
      },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          connectorVersion: "1.0.0",
          sessionPresent: true,
          lastRunAt: "2026-03-15T10:00:00Z",
          lastRunOutcome: "connected_and_ingested",
          dataState: "ingested_personal_server",
          lastResultPath: "/tmp/results/github.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status", "--json"]);

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout.trim());
    // Compact JSON includes the single most important next step
    expect(parsed.next).toEqual(expect.any(String));
  });

  it("sources table sorts connected first in human mode", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "steam", name: "Steam", authMode: "interactive" },
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          sessionPresent: true,
          lastRunAt: "2026-03-15T10:00:00Z",
          lastRunOutcome: "connected_local_only",
          dataState: "collected_local",
          lastResultPath: "/tmp/results/github.json",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "sources"]);

    expect(exitCode).toBe(0);
    const githubIndex = stdout.indexOf("GitHub");
    const steamIndex = stdout.indexOf("Steam");
    // Connected sources (GitHub) should appear before non-connected (Steam)
    expect(githubIndex).toBeLessThan(steamIndex);
  });

  it("shows per-scope results in post-connect messaging", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/.vana/github-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount, status: "ok", version: "1", uptime: 1 },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-complete",
        source: "github",
        target: "http://localhost:8080",
        scopeResults: [
          { scope: "github.profile", status: "stored" },
          { scope: "github.repositories", status: "stored" },
          { scope: "github.starred", status: "stored" },
        ],
      },
    ]);
    mockReadFile.mockResolvedValue(
      JSON.stringify({
        profile: { username: "tnunamak" },
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(0);
    expect(stderr).toContain("Connected GitHub.");
    expect(stderr).toContain(
      "Collected your GitHub data and synced it to your Personal Server.",
    );
    expect(mockUpdateSourceState).toHaveBeenLastCalledWith(
      "github",
      expect.objectContaining({
        ingestScopes: expect.arrayContaining([
          expect.objectContaining({
            scope: "github.profile",
            status: "stored",
          }),
        ]),
      }),
      { settle: expect.any(String) },
    );
  });

  it("shows partial sync results in post-connect messaging", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/.vana/github-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount, status: "ok", version: "1", uptime: 1 },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-partial",
        source: "github",
        target: "http://localhost:8080",
        scopeResults: [
          { scope: "github.profile", status: "stored" },
          { scope: "github.repositories", status: "stored" },
          {
            scope: "github.starred",
            status: "failed",
            error: "400: schema not registered",
          },
        ],
      },
    ]);
    mockReadFile.mockResolvedValue(
      JSON.stringify({
        profile: { username: "tnunamak" },
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(0);
    expect(stderr).toContain("Connected GitHub.");
    expect(stderr).toContain("2/3 scopes synced, 1 failed");
    expect(stderr).toContain("vana server sync");
  });

  it("keeps an owner-attributed export pending if the server disappears after preparation", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/.vana/github-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-skipped",
        source: "github",
        reason: "personal_server_unavailable",
      },
    ]);
    mockReadFile.mockResolvedValue(
      JSON.stringify({
        profile: { username: "tnunamak" },
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(0);
    expect(mockUpdateSourceState).toHaveBeenLastCalledWith(
      "github",
      expect.objectContaining({
        dataState: "ingest_unavailable",
        lastResultPath: "/tmp/.vana/github-result.json",
      }),
      { settle: expect.any(String) },
    );
    expect(stderr).toContain("Personal Server sync is pending.");
  });

  it("includes personalServerInfo in status JSON", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          sessionPresent: true,
          lastRunAt: "2026-03-15T10:00:00Z",
          lastRunOutcome: "connected_and_ingested",
          dataState: "ingested_personal_server",
          lastResultPath: "/tmp/results/github.json",
          ingestScopes: [
            {
              scope: "github.profile",
              status: "stored",
              syncedAt: "2026-03-15T10:00:00Z",
            },
            {
              scope: "github.repositories",
              status: "stored",
              syncedAt: "2026-03-15T10:00:00Z",
            },
          ],
        },
      },
    });
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      source: "scan",
      health: { status: "ok", version: "0.0.1", uptime: 3600, owner: null },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status", "--json"]);

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.runtime).toBe("installed");
    expect(parsed.personalServer).toBe("available");
    expect(parsed.personalServerUrl).toBe("http://localhost:8080");
    expect(parsed.sources).toEqual({ connected: 1, needsAttention: 0 });
  });

  it.each([["status"], ["server", "status"]])(
    "%s %s says when the running server's owner is not confirmed",
    async (...command) => {
      const why = "Could not confirm who owns it. Check your connection.";
      mockDetectPersonalServerTarget.mockResolvedValue({
        state: "available",
        url: "http://localhost:8080",
        source: "scan",
        health: {
          status: "ok",
          version: "1.77.2",
          uptime: 1,
          owner: null,
          ownerUnconfirmed: why,
        },
      });
      const { runCli } = await import("../../src/cli/index.js");
      const args = ["node", "vana", ...command.filter(Boolean)];

      expect(await runCli(args)).toBe(0);
      expect(stdout).toContain(why);
      stdout = "";
      expect(await runCli([...args, "--json"])).toBe(0);
      expect(stdout).toContain(why);
      expect(JSON.parse(stdout.trim()).owner ?? null).toBeNull();
    },
  );

  it("server sync re-ingests failed scopes", async () => {
    selectExportAccount();
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount },
    });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          lastResultPath: "/tmp/results/github.json",
          exportReceipt: ownedReceipt("/tmp/results/github.json"),
          dataState: "ingested_personal_server",
          ingestScopes: [
            { scope: "github.profile", status: "stored" },
            { scope: "github.starred", status: "failed", error: "timeout" },
          ],
        },
      },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-complete",
        source: "github",
        scopeResults: [{ scope: "github.starred", status: "stored" }],
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "sync", "--json"]);

    expect(exitCode).toBe(0);
    expect(mockIngestResult).toHaveBeenCalledWith(
      "github",
      "/tmp/results/github.json",
      expect.objectContaining({
        state: "available",
        url: "http://localhost:8080",
      }),
      {
        scopes: ["github.starred"],
        export: {
          kind: "retry",
          receipt: ownedReceipt("/tmp/results/github.json"),
        },
      },
    );
    const lines = stdout.trim().split("\n");
    const lastLine = JSON.parse(lines[lines.length - 1]);
    expect(lastLine.syncedCount).toBe(1);
    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "github",
      expect.objectContaining({
        dataState: "ingested_personal_server",
        ingestScopes: expect.arrayContaining([
          expect.objectContaining({
            scope: "github.profile",
            status: "stored",
          }),
          expect.objectContaining({
            scope: "github.starred",
            status: "stored",
          }),
        ]),
      }),
      { settle: "accepted-export" },
    );
  });

  it("server data command lists scopes from local state", async () => {
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          dataState: "ingested_personal_server",
          ingestScopes: [
            { scope: "github.profile", status: "stored" },
            { scope: "github.repositories", status: "stored" },
            { scope: "github.starred", status: "stored" },
          ],
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "data", "--json"]);

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.count).toBe(3);
    expect(parsed.scopes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ scope: "github.profile" }),
        expect.objectContaining({ scope: "github.repositories" }),
        expect.objectContaining({ scope: "github.starred" }),
      ]),
    );
  });

  it("server data command prefers remote scopes when personal server auth is available", async () => {
    const listScopes = vi.fn().mockResolvedValue([
      { scope: "github.profile", count: 2 },
      { scope: "github.repositories", count: 8 },
    ]);
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "https://ps.example.com",
      source: "auth",
      health: { status: "ok", version: "1.0.0", uptime: 10, owner: "0xabc" },
    });
    mockResolvePersonalServerAuthConfig.mockReturnValue({
      type: "bearerToken",
      token: "ps-token",
    });
    mockCreatePersonalServerClient.mockReturnValue({ listScopes });
    mockReadCliState.mockResolvedValue({ version: 1, sources: {} });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "data", "--json"]);

    expect(exitCode).toBe(0);
    expect(mockResolvePersonalServerAuthConfig).toHaveBeenCalledWith(
      "https://ps.example.com",
    );
    expect(mockCreatePersonalServerClient).toHaveBeenCalledWith({
      url: "https://ps.example.com",
      auth: { type: "bearerToken", token: "ps-token" },
    });
    expect(listScopes).toHaveBeenCalledWith(undefined);

    const parsed = JSON.parse(stdout.trim());
    expect(parsed.source).toBe("remote");
    expect(parsed.count).toBe(2);
    expect(parsed.scopes).toEqual([
      { scope: "github.profile", detail: "2 versions" },
      { scope: "github.repositories", detail: "8 versions" },
    ]);
  });

  it("server data command reports an empty remote personal server without falling back to local scopes", async () => {
    const listScopes = vi.fn().mockResolvedValue([]);
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "https://ps.example.com",
      source: "auth",
      health: { status: "ok", version: "1.0.0", uptime: 10, owner: "0xabc" },
    });
    mockResolvePersonalServerAuthConfig.mockReturnValue({
      type: "bearerToken",
      token: "ps-token",
    });
    mockCreatePersonalServerClient.mockReturnValue({ listScopes });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          dataState: "ingested_personal_server",
          ingestScopes: [
            { scope: "github.profile", status: "stored" },
            { scope: "github.repositories", status: "stored" },
          ],
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "data"]);

    expect(exitCode).toBe(0);
    expect(listScopes).toHaveBeenCalledWith(undefined);
    expect(stdout).toContain("No data on your Personal Server.");
    expect(stdout).not.toContain("github.profile");
    expect(stdout).not.toContain(
      "Showing locally-known scopes. Connect your Personal Server for live data.",
    );
  });

  it("shows partial sync badge in doctor for sources with mixed scope results", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          sessionPresent: true,
          lastRunAt: "2026-03-15T10:00:00Z",
          lastRunOutcome: "connected_and_ingested",
          dataState: "ingested_personal_server",
          lastResultPath: "/tmp/results/github.json",
          ingestScopes: [
            { scope: "github.profile", status: "stored" },
            { scope: "github.starred", status: "failed", error: "timeout" },
          ],
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "doctor"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("partial sync");
  });

  it("completes first-time setup when runtime is missing and user confirms", async () => {
    readyToCollect();
    runtimeState = "missing";
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockConfirm.mockResolvedValueOnce(true);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/.vana/github-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockReadFile.mockResolvedValue(
      JSON.stringify({ profile: { username: "alice" } }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(0);
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Continue?" }),
    );
    expect(stderr).toContain("Connected GitHub.");
  });

  it("prompts for credentials on needs-input event", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "steam", name: "Steam", authMode: "interactive" },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/valve/steam-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    mockInput.mockResolvedValueOnce("alice");
    mockPassword.mockResolvedValueOnce("secret123");
    runConnectorEvents = [
      {
        type: "needs-input",
        source: "steam",
        message: "Log in to Steam",
        fields: ["username", "password"],
      },
      {
        type: "collection-complete",
        source: "steam",
        resultPath: "/tmp/.vana/steam-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockReadFile.mockResolvedValue(
      JSON.stringify({ profile: { username: "alice" } }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "steam"]);

    expect(exitCode).toBe(0);
    expect(mockInput).toHaveBeenCalled();
    expect(mockPassword).toHaveBeenCalled();
    expect(stderr).toContain("Connected Steam.");
  });

  it("reports a run that stopped with a fatal error and no data as a failure, not Connected", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "oura", name: "Oura Ring", authMode: "interactive" },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/oura/oura-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "oura",
        resultPath: "/tmp/.vana/oura-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockReadFile.mockResolvedValue(
      JSON.stringify({
        requestedScopes: ["oura.sleep"],
        timestamp: "2026-09-25T14:43:56.757Z",
        version: "2.0.0",
        platform: "oura",
        exportSummary: { count: 0, label: "days of Oura data" },
        errors: [
          {
            errorClass: "selector_error",
            reason:
              "Could not fill email form: page.waitForSelector is not a function",
            disposition: "fatal",
            phase: "auth",
          },
        ],
      }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "oura"]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain("Problem connecting Oura Ring.");
    expect(stderr).toContain("Could not fill email form");
    expect(stderr).not.toContain("Connected Oura Ring.");
  });

  it("keeps a partial run with data and non-fatal errors as collected", async () => {
    const { failedEmptyResult } = await import("../../src/cli/index.js");
    expect(
      failedEmptyResult({
        exportSummary: { count: 3 },
        "github.repositories": [{ name: "a" }, { name: "b" }, { name: "c" }],
        errors: [{ reason: "starred timed out", disposition: "skipped" }],
      }),
    ).toBeNull();
    expect(
      failedEmptyResult({
        exportSummary: { count: 3 },
        "github.repositories": [{ name: "a" }, { name: "b" }, { name: "c" }],
        errors: [{ reason: "late failure", disposition: "fatal" }],
      }),
    ).toBeNull();
    expect(
      failedEmptyResult({
        exportSummary: { count: 0 },
        errors: [{ disposition: "fatal" }],
      }),
    ).toBe("The connector stopped before collecting any data.");
    // ChatGPT counts conversations only: memories collected before a fatal
    // conversation-list error are still data.
    expect(
      failedEmptyResult({
        exportSummary: { count: 0 },
        "chatgpt.memories": { memories: [{ text: "likes tea" }], total: 1 },
        errors: [{ reason: "conversation list failed", disposition: "fatal" }],
      }),
    ).toBeNull();
    expect(
      failedEmptyResult({
        exportSummary: { count: 0 },
        "oura.sleep": [],
        errors: [{ reason: "sign-in failed", disposition: "fatal" }],
      }),
    ).toBe("sign-in failed");
    // Every stream failed without a fatal error: still nothing collected.
    expect(
      failedEmptyResult({
        exportSummary: { count: 0 },
        "chatgpt.conversations": { conversations: [], total: 0 },
        errors: [{ reason: "rate limited", disposition: "degraded" }],
      }),
    ).toBe("rate limited");
    // An empty account with no errors is not a failure.
    expect(
      failedEmptyResult({ exportSummary: { count: 0 }, "oura.sleep": [] }),
    ).toBeNull();
    // ChatGPT's empty scope wrappers are not data.
    expect(
      failedEmptyResult({
        exportSummary: { count: 0 },
        "chatgpt.conversations": { conversations: [], total: 0 },
        "chatgpt.memories": { memories: [], total: 0 },
        errors: [{ reason: "conversation list failed", disposition: "fatal" }],
      }),
    ).toBe("conversation list failed");
  });

  it("rewrites a legacy 'click Done' instruction, since the CLI has no Done button", async () => {
    const { browserStepMessage } = await import("../../src/cli/index.js");
    expect(
      browserStepMessage(
        'Complete any remaining verification, then click "Done".',
      ),
    ).toBe(
      "Complete any remaining verification. Vana continues on its own once you're done.",
    );
    expect(
      browserStepMessage(
        'Enter your Steam Web API key and Steam ID in the browser, click "Continue", then return here and click "Done".',
      ),
    ).toBe(
      'Enter your Steam Web API key and Steam ID in the browser, click "Continue". Vana continues on its own once you\'re done.',
    );
    const github =
      "Automatic sign-in failed. Please sign in to GitHub manually, including any 2FA. The process will continue automatically once you are signed in.";
    expect(browserStepMessage(github)).toBe(github);
  });

  it("tells the person to sign in in the browser the connector opened", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    const signIn =
      "Automatic sign-in failed. Please sign in to GitHub manually, including any 2FA.";
    const opening =
      "This source needs a manual browser step. Opening a local browser session on this machine.";
    runConnectorEvents = [
      {
        type: "headed-required",
        source: "github",
        message: opening,
        logPath: "/tmp/logs/run.log",
      },
      {
        type: "headed-required",
        source: "github",
        message: signIn,
        logPath: "/tmp/logs/run.log",
      },
      {
        type: "headed-required",
        source: "github",
        message: signIn,
        logPath: "/tmp/logs/run.log",
      },
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/.vana/github-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockReadFile.mockResolvedValue(
      JSON.stringify({ profile: { username: "alice" } }),
    );

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    expect(exitCode).toBe(0);
    expect(stderr.split(signIn).length - 1).toBe(1);
    expect(stderr.split(opening).length - 1).toBe(1);
    // One bell for the sign-in, one for the finished connect.
    expect(stderr.split("\x07").length - 1).toBe(2);
  });

  it("handles connector fetch failure for non-checksum errors", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    const runtimeImport = await import("../../src/runtime/index.js");
    const fetchSpy = vi
      .spyOn(runtimeImport.ManagedPlaywrightRuntime.prototype, "fetchConnector")
      .mockRejectedValueOnce(new Error("Network timeout"));

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "github"]);

    fetchSpy.mockRestore();

    expect(exitCode).toBe(1);
    expect(stderr).toContain("GitHub is not available.");
    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "github",
      expect.objectContaining({
        lastRunOutcome: "connector_unavailable",
      }),
    );
  });

  it("fails for legacy auth connectors without a display server", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "shop", name: "Shop", authMode: "legacy" },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/shop/shop-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };

    const originalPlatform = process.platform;
    const originalDisplay = process.env.DISPLAY;
    const originalWayland = process.env.WAYLAND_DISPLAY;
    Object.defineProperty(process, "platform", { value: "linux" });
    delete process.env.DISPLAY;
    delete process.env.WAYLAND_DISPLAY;

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "shop"]);

    Object.defineProperty(process, "platform", { value: originalPlatform });
    if (originalDisplay !== undefined) process.env.DISPLAY = originalDisplay;
    if (originalWayland !== undefined)
      process.env.WAYLAND_DISPLAY = originalWayland;

    expect(exitCode).toBe(1);
    expect(stderr).toContain("requires a browser window");
    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "shop",
      expect.objectContaining({
        lastRunOutcome: "legacy_auth",
      }),
    );
  });

  it("handles cancelled prompt input during connect (ctrl+c)", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      { id: "steam", name: "Steam", authMode: "interactive" },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/valve/steam-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "needs-input",
        source: "steam",
        message: "Log in to Steam",
        fields: ["username", "password"],
      },
    ];
    mockInput.mockRejectedValueOnce(new ExitPromptError());

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "connect", "steam"]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain("Cancelled.");
    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "steam",
      expect.objectContaining({
        lastRunOutcome: "needs_input",
        lastError: "Cancelled before input was completed.",
      }),
    );
  });

  it("server sync shows themed scope results with next step guidance", async () => {
    selectExportAccount();
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount },
    });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          lastResultPath: "/tmp/results/github.json",
          exportReceipt: ownedReceipt("/tmp/results/github.json"),
          dataState: "collected_local",
        },
      },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-complete",
        source: "github",
        scopeResults: [
          { scope: "github.profile", status: "stored" },
          { scope: "github.repositories", status: "stored" },
        ],
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "sync"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("\u2713");
    expect(stdout).toContain("github.profile");
    expect(stdout).toContain("github.repositories");
    expect(stdout).toContain("Synced 1 dataset(s).");
    expect(stdout).toContain("Next:");
    expect(stdout).toContain("vana data list");
  });

  it("writes traceability breadcrumbs on needs-input event", async () => {
    readyToCollect();
    runConnectorEvents = [
      {
        type: "needs-input",
        source: "steam",
        message: "Steam needs credentials",
        fields: ["username", "password"],
        logPath: "/tmp/logs/run.log",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "connect", "steam", "--no-input"]);

    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "steam",
      expect.objectContaining({
        connectionHealth: "needs_reauth",
        connectionHealthChangedAt: expect.any(String),
        connectionHealthReason: "needs-input: Steam needs credentials",
      }),
    );
  });

  it("writes traceability breadcrumbs on legacy-auth event", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "shop",
        name: "Shop",
        authMode: "legacy",
        description: "Exports Shop data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/shop/shop-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "legacy-auth",
        source: "shop",
        message: "Manual browser step required",
        logPath: "/tmp/logs/run.log",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "connect", "shop", "--no-input"]);

    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "shop",
      expect.objectContaining({
        connectionHealth: "needs_reauth",
        connectionHealthChangedAt: expect.any(String),
        connectionHealthReason: "legacy-auth: Manual browser step required",
      }),
    );
  });

  it("writes traceability breadcrumbs on runtime-error event", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
        description: "Exports GitHub data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "runtime-error",
        source: "github",
        message: "Browser navigation failed",
        logPath: "/tmp/logs/run.log",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "connect", "github"]);

    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "github",
      expect.objectContaining({
        connectionHealth: "error",
        connectionHealthChangedAt: expect.any(String),
        connectionHealthReason: "runtime-error: Browser navigation failed",
      }),
    );
  });

  it("preserves degraded health when collection completes after legacy-auth", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "shop",
        name: "Shop",
        authMode: "legacy",
        description: "Exports Shop data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/shop/shop-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "legacy-auth",
        source: "shop",
        message: "Manual browser step required",
        logPath: "/tmp/logs/run.log",
      },
      {
        type: "collection-complete",
        source: "shop",
        resultPath: "/tmp/.vana/shop-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    mockReadFile.mockResolvedValue(JSON.stringify({ orders: [{ id: 1 }] }));

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli([
      "node",
      "vana",
      "connect",
      "shop",
      "--no-input",
    ]);

    // When pendingExitCode is set, health fields should NOT be overwritten
    // (undefined values are skipped by the merge in updateSourceState)
    const lastCall =
      mockUpdateSourceState.mock.calls[
        mockUpdateSourceState.mock.calls.length - 1
      ];
    expect(lastCall[1].connectionHealth).toBeUndefined();
    expect(lastCall[1].connectionHealthReason).toBeUndefined();
    // But collection state should still be updated
    expect(lastCall[1]).toEqual(
      expect.objectContaining({
        lastCollectedAt: expect.any(String),
        lastResultPath: "/tmp/.vana/shop-result.json",
      }),
    );
    // Should still return the pending exit code
    expect(exitCode).toBe(1);
  });

  it("records lastError on result file parse failure", async () => {
    readyToCollect();
    mockListAvailableSources.mockResolvedValue([
      {
        id: "github",
        name: "GitHub",
        authMode: "interactive",
        description: "Exports GitHub data.",
      },
    ]);
    fetchConnectorResult = {
      connectorPath: "/tmp/connectors/github/github-playwright.js",
      logPath: "/tmp/logs/fetch.log",
    };
    runConnectorEvents = [
      {
        type: "collection-complete",
        source: "github",
        resultPath: "/tmp/.vana/github-result.json",
        logPath: "/tmp/logs/run.log",
      },
    ];
    // Make readFile throw to simulate parse failure
    mockReadFile.mockRejectedValue(new Error("ENOENT: file not found"));

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "connect", "github"]);

    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "github",
      expect.objectContaining({
        lastError: expect.stringContaining("Failed to parse result file"),
      }),
    );
  });

  it("includes traceability fields in status JSON output", async () => {
    mockListAvailableSources.mockResolvedValue([
      { id: "github", name: "GitHub", authMode: "interactive" },
    ]);
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          sessionPresent: true,
          lastRunAt: "2026-03-15T10:00:00Z",
          lastRunOutcome: "needs_input",
          dataState: "collected_local",
          connectionHealth: "needs_reauth",
          connectionHealthChangedAt: "2026-03-15T10:00:00Z",
          connectionHealthReason: "needs-input: GitHub needs credentials",
          lastLogPath: "/tmp/logs/run.log",
          lastError: "GitHub needs credentials",
        },
      },
    });

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "status", "--json"]);

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.sourceHealth.github).toEqual(
      expect.objectContaining({
        connectionHealth: "needs_reauth",
        connectionHealthChangedAt: "2026-03-15T10:00:00Z",
        connectionHealthReason: "needs-input: GitHub needs credentials",
        lastLogPath: "/tmp/logs/run.log",
        lastError: "GitHub needs credentials",
      }),
    );
  });

  it("connectionHealth is backward compatible in sourceStatusSchema", async () => {
    const { sourceStatusSchema } = await import("../../src/core/cli-types.js");
    // Should parse successfully without connectionHealth
    const result = sourceStatusSchema.safeParse({
      source: "github",
      installed: true,
      sessionPresent: false,
    });
    expect(result.success).toBe(true);

    // Should parse successfully with connectionHealth
    const resultWithHealth = sourceStatusSchema.safeParse({
      source: "github",
      installed: true,
      sessionPresent: false,
      connectionHealth: "needs_reauth",
      connectionHealthChangedAt: "2026-03-15T10:00:00Z",
      connectionHealthReason: "needs-input: credentials needed",
    });
    expect(resultWithHealth.success).toBe(true);

    // Should parse with connectionHealthRetryable
    const resultWithRetryable = sourceStatusSchema.safeParse({
      source: "github",
      installed: true,
      sessionPresent: false,
      connectionHealth: "error",
      connectionHealthReason: "runtime-error: timeout",
      connectionHealthRetryable: true,
    });
    expect(resultWithRetryable.success).toBe(true);
  });

  it("sets connectionHealthRetryable based on error type for runtime-error", async () => {
    readyToCollect();
    // Transient error — retryable
    runConnectorEvents = [
      {
        type: "runtime-error",
        source: "github",
        message: "Navigation timeout exceeded",
        logPath: "/tmp/logs/run.log",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "connect", "github"]);

    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "github",
      expect.objectContaining({
        connectionHealth: "error",
        connectionHealthRetryable: true,
      }),
    );
  });

  it("sets connectionHealthRetryable false for non-transient runtime-error", async () => {
    readyToCollect();
    runConnectorEvents = [
      {
        type: "runtime-error",
        source: "github",
        message: "Element not found on page",
        logPath: "/tmp/logs/run.log",
      },
    ];

    const { runCli } = await import("../../src/cli/index.js");
    await runCli(["node", "vana", "connect", "github"]);

    expect(mockUpdateSourceState).toHaveBeenCalledWith(
      "github",
      expect.objectContaining({
        connectionHealth: "error",
        connectionHealthRetryable: false,
      }),
    );
  });

  it("formatHealthMessage maps reason prefixes to human messages", async () => {
    const { formatHealthMessage } = await import("../../src/cli/index.js");

    expect(formatHealthMessage(undefined)).toBeNull();
    expect(formatHealthMessage("collection-complete")).toBeNull();
    expect(formatHealthMessage("needs-input: Steam needs credentials")).toBe(
      "Requires interactive login: Steam needs credentials.",
    );
    expect(
      formatHealthMessage("legacy-auth: Manual browser step required"),
    ).toBe(
      "Needed a browser window: Manual browser step required. Reconnect interactively.",
    );
    expect(formatHealthMessage("runtime-error: Navigation timeout")).toBe(
      "Collection failed — Navigation timeout.",
    );
    expect(formatHealthMessage("error-result: Session expired")).toBe(
      "Connector returned an error: Session expired.",
    );
    // Trailing period in detail is stripped to avoid double-period
    expect(
      formatHealthMessage("legacy-auth: Disabled in --no-input mode."),
    ).toBe(
      "Needed a browser window: Disabled in --no-input mode. Reconnect interactively.",
    );
    // Unknown prefix falls back gracefully
    expect(formatHealthMessage("something-new: details")).toBe(
      "something-new: details",
    );
  });

  it("server sync suggests retry when some scopes fail", async () => {
    selectExportAccount();
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount },
    });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        github: {
          connectorInstalled: true,
          lastResultPath: "/tmp/results/github.json",
          exportReceipt: ownedReceipt("/tmp/results/github.json"),
          dataState: "collected_local",
        },
      },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-partial",
        source: "github",
        scopeResults: [
          { scope: "github.profile", status: "stored" },
          {
            scope: "github.starred",
            status: "failed",
            error: "schema not registered",
          },
        ],
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "sync"]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain("\u2713");
    expect(stdout).toContain("\u2717");
    expect(stdout).toContain("github.profile");
    expect(stdout).toContain("schema not registered");
    expect(stdout).toContain("Next:");
    expect(stdout).toContain("vana server sync");
  });

  it("server sync humanizes transport and scope validation errors", async () => {
    selectExportAccount();
    mockDetectPersonalServerTarget.mockResolvedValue({
      state: "available",
      url: "http://localhost:8080",
      health: { owner: exportAccount },
    });
    mockReadCliState.mockResolvedValue({
      version: 1,
      sources: {
        youtube: {
          connectorInstalled: true,
          lastResultPath: "/tmp/results/youtube.json",
          exportReceipt: ownedReceipt("/tmp/results/youtube.json"),
          dataState: "collected_local",
        },
      },
    });
    mockIngestResult.mockResolvedValue([
      {
        type: "ingest-partial",
        source: "youtube",
        scopeResults: [
          {
            scope: "youtube.playlist_items",
            status: "failed",
            error:
              'HTTP 400: {"error":"INVALID_SCOPE","message":"Scope must be {source}.{category}[.{subcategory}] with lowercase alphanumeric segments (may start with a letter or digit)"}',
          },
          {
            scope: "youtube.watch_later",
            status: "failed",
            error:
              'HTTP 401: {"error":{"code":401,"errorCode":"MISSING_AUTH","message":"Missing authentication"}}',
          },
        ],
      },
    ]);

    const { runCli } = await import("../../src/cli/index.js");
    const exitCode = await runCli(["node", "vana", "server", "sync"]);

    // Every scope failed, so nothing reached the server. Claiming success
    // here would exit 0 to a script that is checking whether the sync worked.
    expect(exitCode).toBe(1);
    expect(stdout).toContain("Synced nothing");
    expect(stdout).not.toContain("Synced 1 dataset(s).");
    expect(stdout).toContain("youtube.playlist_items");
    expect(stdout).toContain("Unsupported scope");
    expect(stdout).toContain("Authentication required");
    expect(stdout).not.toContain('HTTP 400: {"error":"INVALID_SCOPE"');
    expect(stdout).not.toContain('HTTP 401: {"error":{"code":401');
  });
});
