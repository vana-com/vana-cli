import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  getAuthFilePath,
  loadExportOwner,
  saveCredentials,
} from "../../src/cli/auth.js";
import { exportDigest } from "../../src/core/source-export.js";
import {
  detectPersonalServerTarget,
  ingestResult,
  type PersonalServerTarget,
} from "../../src/personal-server/index.js";
import { findRunningServers } from "../../src/personal-server/local/server.js";
import { resolveServerOwner } from "../../src/personal-server/server-owner.js";

const MINE = "0x1234567890AbcdEF1234567890aBcdef12345678";
const THEIRS = "0x99Bf14e94DE7edB022E08528C5Cdb627f73A988d";
const SERVER = "0x86F0c856718414eE5A52AB23f3bA1fd150563BB3";
const STRANGER = "0x5B14527452031276e2E283CEe8280c6b6AC53F0E";
const MAINNET = "https://dp-rpc.vana.org";
const PUBLIC = "https://mine.server.vana.org";
const LOCAL = "http://localhost:8080";

/** What /health says on the main port since 1.77.2: no owner anywhere. */
const health = (identity: string = SERVER, extra: object = {}) => ({
  status: "healthy",
  version: "1.77.2",
  uptime: 1,
  gatewayUrl: MAINNET,
  identity: { address: identity },
  registration: { serverAddress: identity, registered: true },
  ...extra,
});
const registered = (ownerAddress: string, extra: object = {}) => ({
  data: {
    ownerAddress,
    serverAddress: SERVER,
    serverUrl: PUBLIC,
    revokedAt: null,
    ...extra,
  },
});
const lookup = (server = SERVER, gateway = MAINNET) =>
  `${gateway}/v1/servers/${server}`;

/** Answers by exact URL; a number is a status, anything else unreachable. */
function answering(routes: Record<string, unknown>) {
  return vi.fn(async (input: string | URL | Request) => {
    const body = routes[String(input)];
    if (body === undefined) throw new Error("unreachable");
    return typeof body === "number"
      ? new Response("{}", { status: body })
      : Response.json(body);
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("resolveServerOwner", () => {
  it.each([
    ["names one", { owner: THEIRS }, THEIRS],
    ["has none", { owner: null }, null],
    [
      "names one in its registration",
      { registration: { ownerAddress: THEIRS } },
      THEIRS,
    ],
  ])(
    "takes the word of a server that %s, and asks nobody",
    async (_, extra, owner) => {
      const fetchImpl = answering({ [lookup()]: registered(MINE) });
      expect(
        await resolveServerOwner(LOCAL, health(SERVER, extra), fetchImpl),
      ).toEqual({ owner });
      expect(fetchImpl).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["next port (vana server start)", 8081],
    ["Vana Desktop port", 47321],
    ["Vana Desktop dev port", 47322],
  ])("asks the loopback listener on the %s", async (_, port) => {
    const fetchImpl = answering({
      [`http://127.0.0.1:${port}/health`]: health(SERVER, { owner: MINE }),
      [lookup()]: 404,
    });
    expect(await resolveServerOwner(LOCAL, health(), fetchImpl)).toEqual({
      owner: MINE,
    });
  });

  it("ignores another server on the next port", async () => {
    const fetchImpl = answering({
      "http://127.0.0.1:8081/health": health(STRANGER, { owner: MINE }),
      [lookup()]: registered(THEIRS),
    });
    expect(await resolveServerOwner(LOCAL, health(), fetchImpl)).toEqual({
      owner: THEIRS,
    });
  });

  it("asks the Gateway of the server's own network, and never loopback for a remote one", async () => {
    const moksha = "https://dp-rpc.moksha.vana.org";
    const fetchImpl = answering({ [lookup(SERVER, moksha)]: registered(MINE) });
    expect(
      await resolveServerOwner(
        `${PUBLIC}/`,
        health(SERVER, { gatewayUrl: moksha }),
        fetchImpl,
      ),
    ).toEqual({ owner: MINE });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each<[string, string, object, unknown, RegExp]>([
    [
      "an unregistered local server",
      LOCAL,
      health(),
      404,
      /not registered.*mainnet.*Restart it/,
    ],
    [
      "an unregistered remote server",
      PUBLIC,
      health(),
      404,
      /not registered.*machine it runs on/,
    ],
    [
      "an unreachable Gateway",
      LOCAL,
      health(),
      undefined,
      /did not answer. Check your connection/,
    ],
    ["a failing Gateway", LOCAL, health(), 500, /did not answer/],
    [
      "a revoked registration",
      LOCAL,
      health(),
      registered(MINE, { revokedAt: "2026-12-01" }),
      /not registered/,
    ],
    [
      "a registration of another server",
      LOCAL,
      health(),
      registered(MINE, { serverAddress: STRANGER }),
      /not registered/,
    ],
    [
      "a remote host claiming a server registered elsewhere",
      "https://evil.example",
      health(),
      registered(MINE),
      /registered at https:\/\/mine\.server\.vana\.org.*set-url/,
    ],
    [
      "a server that does not say which it is",
      LOCAL,
      { status: "healthy" },
      registered(MINE),
      /does not say which server/,
    ],
    [
      "a server that names its own gateway",
      LOCAL,
      health(SERVER, { gatewayUrl: "https://dp-rpc.vana.org.evil.example" }),
      registered(MINE),
      /does not use a Vana Gateway/,
    ],
  ])("cannot confirm %s", async (_, url, body, gateway, message) => {
    const result = await resolveServerOwner(
      url,
      body,
      answering({ [lookup()]: gateway }),
    );
    expect(result.owner).toBeNull();
    expect(result.ownerUnconfirmed).toContain(url);
    expect(result.ownerUnconfirmed).toMatch(message);
  });
});

describe("with servers that do not name their owner", () => {
  let dir: string;
  beforeEach(async () => {
    vi.stubEnv("VANA_SESSION_TOKEN", undefined);
    vi.stubEnv("VANA_PERSONAL_SERVER_URL", undefined);
    dir = await mkdtemp(join(tmpdir(), "vana-owner-"));
    await saveCredentials({
      account: {
        address: MINE,
        session_token: "t",
        expires_at: "2099-01-01T00:00:00.000Z",
      },
      personal_server: null,
    });
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(getAuthFilePath(), { force: true });
    await rm(dir, { recursive: true, force: true });
  });

  const saveSession = (url: string) =>
    saveCredentials({
      account: {
        address: MINE,
        session_token: "t",
        expires_at: "2099-01-01T00:00:00.000Z",
      },
      personal_server: {
        url,
        session_token: "ps",
        expires_at: "2099-01-01T00:00:00.000Z",
      },
    });

  it.each([undefined, "owner-inspection" as const])(
    "passes over an unconfirmed server, even a saved one, for ours (%s)",
    async (purpose) => {
      await saveSession(LOCAL);
      const routes: Record<string, unknown> = {
        [`${LOCAL}/health`]: health(STRANGER),
        [lookup(STRANGER)]: 404,
        "http://localhost:8082/health": health(),
        [lookup()]: registered(MINE),
      };
      vi.stubGlobal("fetch", answering(routes));
      expect(await detectPersonalServerTarget({ purpose })).toMatchObject({
        url: "http://localhost:8082",
        health: { owner: MINE },
      });

      // With ours down, the other is reported with an unknown owner.
      delete routes["http://localhost:8082/health"];
      const target = await detectPersonalServerTarget({ purpose });
      expect(target).toMatchObject({ url: LOCAL, health: { owner: null } });
      expect(target.health?.ownerUnconfirmed).toMatch(/not registered/);
    },
  );

  it("selects the server's main port, not its loopback listener", async () => {
    vi.stubGlobal(
      "fetch",
      answering({
        [`${LOCAL}/health`]: health(),
        "http://localhost:8081/health": health(SERVER, { owner: MINE }),
        "http://127.0.0.1:8081/health": health(SERVER, { owner: MINE }),
      }),
    );
    expect(await detectPersonalServerTarget()).toMatchObject({
      url: LOCAL,
      health: { owner: MINE },
    });
    expect(await findRunningServers()).toEqual([
      { url: LOCAL, owner: MINE, identity: SERVER },
    ]);
  });

  async function upload(kind: "retry" | "fresh", target: PersonalServerTarget) {
    const file = join(dir, "result.json");
    const raw = JSON.stringify({ "github.profile": { login: "octocat" } });
    await writeFile(file, raw);
    const receipt = {
      version: 1 as const,
      id: "export",
      owner: loadExportOwner(),
      path: file,
      sha256: exportDigest(Buffer.from(raw)),
    };
    return ingestResult("github", file, target, {
      export:
        kind === "retry"
          ? { kind, receipt }
          : { kind, receipt, allowForeignServer: false },
    });
  }

  it.each(["retry", "fresh"] as const)(
    "uploads a %s export only once the owner is confirmed",
    async (kind) => {
      const routes: Record<string, unknown> = {
        [`${LOCAL}/health`]: health(),
        [`${LOCAL}/v1/data/github.profile`]: {},
      };
      const fetchImpl = answering(routes);
      vi.stubGlobal("fetch", fetchImpl);
      const uploads = () =>
        fetchImpl.mock.calls.filter(([url]) => String(url).includes("/v1/data"))
          .length;

      expect(await upload(kind, await detectPersonalServerTarget())).toEqual([
        expect.objectContaining({
          type: "ingest-skipped",
          reason: "export_server_owner_mismatch",
          message: expect.stringMatching(/Gateway.*did not answer/),
        }),
      ]);
      routes[lookup()] = registered(THEIRS);
      expect(await upload(kind, await detectPersonalServerTarget())).toEqual([
        expect.objectContaining({ reason: "export_server_owner_mismatch" }),
      ]);
      expect(uploads()).toBe(0);

      routes[lookup()] = registered(MINE);
      const events = await upload(kind, await detectPersonalServerTarget());
      expect(events.at(-1)).toMatchObject({ type: "ingest-complete" });
      expect(uploads()).toBe(1);
    },
  );
});
