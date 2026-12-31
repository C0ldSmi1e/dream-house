import { z } from "zod";
import { LIVE_LIMIT } from "./loader/rentcast.ts";

const Settings = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  /** Off unless asked for, because the log holds what people typed. */
  LOG_CALLS: z.enum(["0", "1"]).default("0").transform((value) => value === "1"),
  RENTCAST_API_KEY: z.string().default(""),
  /** Live searches stop at this many calls in 31 days. RentCast charges $0.20 for each one past 50. */
  RENTCAST_MONTHLY_CALLS: z.coerce.number().int().nonnegative().default(LIVE_LIMIT),
  /** Without both, the screen shows free government aerial photos. */
  GOOGLE_MAPS_KEY: z.string().default(""),
  GOOGLE_MAPS_SECRET: z.string().default(""),
});

export const settings = Settings.parse(process.env);
export const DATA_DIR = "data";
