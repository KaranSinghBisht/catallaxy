import { engineConfig, type EngineConfig } from "../engine/config";
import type { EngineEnv } from "./env";

/**
 * The engine's configuration for a run command: the defaults, then the switches the environment sets, then
 * the command's own. Every step of one run must be started with the same environment: the founding message
 * publishes the configuration once, and a replay plays the whole run by it.
 */
export function runConfig(env: EngineEnv, overrides: Partial<EngineConfig> = {}): EngineConfig {
  return engineConfig({ ...(env.BID_SCHEME === undefined ? {} : { bidScheme: env.BID_SCHEME }), ...overrides });
}
