import { z } from "zod";

const Settings = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  /** Off unless asked for, because the log holds what people typed. */
  LOG_CALLS: z.enum(["0", "1"]).default("0").transform((value) => value === "1"),
  RENTCAST_API_KEY: z.string().default(""),
});

export const settings = Settings.parse(process.env);
export const DATA_DIR = "data";
