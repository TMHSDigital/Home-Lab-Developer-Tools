import { z } from "zod";

export type ToolResult = { content: { text: string }[]; isError?: boolean };
export type Handler = (args: Record<string, unknown>) => Promise<ToolResult>;
type Register = (server: never) => void;

interface Captured {
  name: string;
  shape: z.ZodRawShape;
  handler: Handler;
}

/** Register one tool on a fake server and keep its name, schema and handler. */
export function capture(register: Register): Captured {
  let captured: Captured | undefined;
  register({
    registerTool: (name: string, config: { inputSchema?: z.ZodRawShape }, handler: Handler) => {
      captured = { name, shape: config.inputSchema ?? {}, handler };
    },
  } as never);
  if (!captured) throw new Error("handler not captured");
  return captured;
}

/**
 * The handler as the MCP server calls it: arguments are parsed with the
 * tool's input schema first, so defaults apply and invalid input throws.
 */
export function handlerOf(register: Register): Handler {
  const { shape, handler } = capture(register);
  return (args) => handler(z.object(shape).parse(args));
}

/**
 * The bare handler, skipping the schema. Only for defense-in-depth tests
 * that pass input the schema would reject or omit a required field.
 */
export function rawHandlerOf(register: Register): Handler {
  return capture(register).handler;
}
