import { z } from "zod";

/** One password rule for every place a password is set (users, resets, platform admins). */
export const strongPassword = z.string()
  .min(10, "Password must be at least 10 characters")
  .max(200)
  .regex(/[A-Z]/, "Password needs an uppercase letter")
  .regex(/[a-z]/, "Password needs a lowercase letter")
  .regex(/[0-9]/, "Password needs a number");
