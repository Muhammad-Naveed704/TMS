import { redirect } from "next/navigation";

/** Maintenance lives in the workshop job cards (JC + MRER book); old work-order links land there. */
export default function Page() {
  redirect("/maintenance/workshop");
}
