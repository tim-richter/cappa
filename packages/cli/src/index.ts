import { getLogger, initLogger } from "@cappa/logger";
import { Command } from "commander";
import { version } from "../package.json";
import { registerAgentCommand } from "./commands/agent";
import { approve } from "./commands/approve";
import { registerBrowserCommand } from "./commands/browser";
import { registerCaptureCommand } from "./commands/capture";
import { init } from "./commands/init";
import { review } from "./commands/review";
import { serve } from "./commands/serve";
import { status } from "./commands/status";
import { DEFAULT_MAX_REGIONS } from "./utils/describeChanges";
import { parseMaxRegions } from "./utils/parseMaxRegions";

const program = new Command();

program
  .name("cappa")
  .description("Cappa CLI")
  .version(version)
  .option(
    "-l, --log-level <level>",
    "set log level (0: fatal and error, 1: warn, 2: log, 3: info, 4: debug, 5: trace)",
    "3",
  )
  .hook("preAction", (thisCommand) => {
    const logLevel = parseInt(thisCommand.opts().logLevel, 10);
    const logger = initLogger(logLevel);
    logger?.debug(`Log level set to: ${logLevel}`);
  });

registerCaptureCommand(program);

program
  .command("review")
  .description("Open the review and capture UI")
  .option(
    "-p, --port <port>",
    "port to listen on (the next free one if it is taken)",
    (v) => Number.parseInt(v, 10),
  )
  .option("--strict-port", "exit if the port is taken instead of moving on")
  .option(
    "--host <host>",
    "host to bind to (a non-loopback host requires an access token)",
  )
  .option(
    "--read-only",
    "serve the UI without capture, approval or any other mutation",
  )
  .option(
    "--token <token>",
    "require this access token on every API request (falls back to CAPPA_TOKEN)",
  )
  .action(review);

program
  .command("serve")
  .description("Host a capture engine for a remote `cappa capture --server`")
  .option(
    "-p, --port <port>",
    "port to listen on (the next free one if it is taken)",
    (v) => Number.parseInt(v, 10),
  )
  .option("--strict-port", "exit if the port is taken instead of moving on")
  .option(
    "--host <host>",
    "host to bind to (a non-loopback host requires an access token)",
  )
  .option(
    "--read-only",
    "serve without capture, approval or any other mutation",
  )
  .option(
    "--token <token>",
    "require this access token on every API request (falls back to CAPPA_TOKEN)",
  )
  .option("--no-ui", "serve the API only, without the review UI")
  .action(serve);

program
  .command("approve")
  .description("Approve screenshots")
  .option(
    "-f, --filter <pattern...>",
    "only approve screenshots whose name or task id is, contains or (as a glob) matches a pattern",
  )
  .action(approve);

program
  .command("status")
  .description("Get status of screenshots")
  .option(
    "--max-regions <count>",
    "maximum number of interpreted diff regions listed per changed screenshot (0 to disable)",
    parseMaxRegions,
    DEFAULT_MAX_REGIONS,
  )
  .action(status);

registerAgentCommand(program);

registerBrowserCommand(program);

program
  .command("init")
  .description("Initialize Cappa in the current directory")
  .action(init);

/**
 * Run the CLI. A command that throws prints its message and exits 1; the stack
 * is only useful for debugging cappa itself, so it is logged at debug level.
 *
 * Exits explicitly rather than setting `process.exitCode`: a failed command may
 * leave handles open (a browser, a server) that would keep the process alive.
 */
export async function run(
  exitFn: (code: number) => void = process.exit,
): Promise<void> {
  try {
    await program.parseAsync();
  } catch (error) {
    const logger = getLogger();
    logger.error(error instanceof Error ? error.message : String(error));
    logger.debug(error);
    exitFn(1);
  }
}
