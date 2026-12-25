import {
  VANA_NETWORKS,
  resolveNetwork,
  type VanaNetworkName,
} from "../core/network.js";

// Since 1.77.2 a Personal Server names its owner only on its loopback
// listener, never on the main port. For a server that does not name one, the
// owner comes from that listener or from the server's Gateway registration.

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
export const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Vana Desktop's loopback listeners (stable, dev); others use port + 1. */
const DESKTOP_LOOPBACK_PORTS = [47321, 47322];
const LOOPBACK_TIMEOUT_MS = 2_000;
const GATEWAY_TIMEOUT_MS = 5_000;

export interface ServerOwner {
  owner: string | null;
  /** Why the owner is unknown and what to do, when nothing confirmed it. */
  ownerUnconfirmed?: string;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function sameAddress(a: unknown, b: string): boolean {
  return typeof a === "string" && a.toLowerCase() === b.toLowerCase();
}

/** The owner a /health answer names; undefined when it names none. */
export function namedOwner(health: unknown): string | null | undefined {
  const body = record(health);
  const owner =
    "owner" in body ? body.owner : record(body.registration).ownerAddress;
  return owner === undefined
    ? undefined
    : typeof owner === "string"
      ? owner
      : null;
}

async function loopbackOwner(
  url: URL,
  identity: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  const ports = [Number(url.port || 80) + 1, ...DESKTOP_LOOPBACK_PORTS];
  const owners = await Promise.all(
    ports.map(async (port) => {
      try {
        const response = await fetchImpl(`http://127.0.0.1:${port}/health`, {
          signal: AbortSignal.timeout(LOOPBACK_TIMEOUT_MS),
        });
        if (!response.ok) return null;
        const body: unknown = await response.json();
        // Another server may hold that port: its own key says which it is.
        return sameAddress(record(record(body).identity).address, identity)
          ? (namedOwner(body) ?? null)
          : null;
      } catch {
        return null;
      }
    }),
  );
  return owners.find((owner) => owner !== null) ?? null;
}

/**
 * The Vana Gateway a server says it serves. Only known ones: the server must
 * not choose who vouches for it.
 */
function knownGateway(
  gatewayUrl: unknown,
): { network: VanaNetworkName; url: string } | null {
  if (typeof gatewayUrl !== "string") return null;
  for (const network of VANA_NETWORKS) {
    for (const env of [{}, { VANA_ENV: "dev" }]) {
      const url = resolveNetwork(network, env).gatewayUrl;
      if (gatewayUrl.replace(/\/+$/, "") === url) return { network, url };
    }
  }
  return null;
}

/** Who owns the server that gave this /health answer at `serverUrl`. */
export async function resolveServerOwner(
  serverUrl: string,
  health: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<ServerOwner> {
  const named = namedOwner(health);
  if (named !== undefined) return { owner: named };

  const unconfirmed = (detail: string): ServerOwner => ({
    owner: null,
    ownerUnconfirmed: `Could not confirm who owns the Personal Server at ${serverUrl}. ${detail}`,
  });
  const body = record(health);
  const identity = record(body.identity).address;
  if (typeof identity !== "string" || !ADDRESS.test(identity)) {
    return unconfirmed(
      "It does not say which server it is. Update or restart it, then try again.",
    );
  }

  const url = new URL(serverUrl);
  const local = LOOPBACK_HOSTS.has(url.hostname);
  if (local) {
    const owner = await loopbackOwner(url, identity, fetchImpl);
    if (owner) return { owner };
  }

  const gateway = knownGateway(body.gatewayUrl);
  if (!gateway) {
    return unconfirmed("It does not use a Vana Gateway this CLI knows.");
  }
  let registration: Record<string, unknown>;
  try {
    const response = await fetchImpl(`${gateway.url}/v1/servers/${identity}`, {
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    });
    if (response.status !== 404 && !response.ok) {
      throw new Error(`Gateway error: ${response.status}`);
    }
    registration =
      response.status === 404 ? {} : record(record(await response.json()).data);
  } catch {
    return unconfirmed(
      `The Vana Gateway (${gateway.network}) did not answer. Check your connection, then try again.`,
    );
  }
  const { ownerAddress, serverAddress, revokedAt } = registration;
  if (
    typeof ownerAddress !== "string" ||
    !ADDRESS.test(ownerAddress) ||
    !sameAddress(serverAddress, identity) ||
    revokedAt
  ) {
    return unconfirmed(
      `It is not registered with the Vana Gateway (${gateway.network}). ${
        local
          ? "Restart it (Vana Desktop, or `vana server start`), then try again."
          : "Finish setting it up on the machine it runs on, then try again."
      }`,
    );
  }
  // Server addresses are public, so a remote host could claim another
  // server's. It counts only at the URL that server is registered at.
  if (!local) {
    const registeredUrl =
      typeof registration.serverUrl === "string" &&
      URL.canParse(registration.serverUrl)
        ? registration.serverUrl
        : null;
    if (!registeredUrl || new URL(registeredUrl).origin !== url.origin) {
      return unconfirmed(
        registeredUrl
          ? `That server is registered at ${registeredUrl}. If it is yours, run \`vana server set-url ${new URL(registeredUrl).origin}\`.`
          : "Its registration names no URL. Finish setting it up on the machine it runs on, then try again.",
      );
    }
  }
  return { owner: ownerAddress };
}
