import { z } from "zod";

const Settings = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  RENTCAST_API_KEY: z.string().default(""),
  /** Live searches stop at this many calls in 31 days. 50 are free, and each one past that costs $0.20. */
  RENTCAST_MONTHLY_CALLS: z.coerce.number().int().nonnegative().default(45),
  /** Without both, the screen shows free government aerial photos. */
  GOOGLE_MAPS_KEY: z.string().default(""),
  GOOGLE_MAPS_SECRET: z.string().default(""),
});

export const settings = Settings.parse(process.env);
export const DATA_DIR = "data";
