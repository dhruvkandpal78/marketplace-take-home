import { z } from "zod";

export const integer = z.number().int().positive().max(2000000000);
