// client routes as plain data. the week's picked day lives in the url
// (`?day=`), so opening and leaving a form keeps it (issue 0002).
import { isLocalDate } from "../../shared/time";
import type { LocalDate } from "../../shared/types";

export const TABS = ["week", "upcoming", "pending", "someday"] as const;
export type Tab = (typeof TABS)[number];

// form: null when closed, { id: null } for a new task, { id } to edit one.
export type Route =
  | { screen: Tab; day: LocalDate | null; form: { id: string | null } | null }
  | { screen: "settings" }
  | { screen: "who"; add: boolean };

export type TabRoute = Extract<Route, { screen: Tab }>;

// a malformed escape (`/week/task/%`) is no task, not a crash.
function decode(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
}

export function parseRoute(pathname: string, search = ""): Route {
  const parts = pathname.split("/").filter(Boolean);
  const head = parts[0] ?? "week";
  if (head === "settings") return { screen: "settings" };
  if (head === "who") return { screen: "who", add: parts[1] === "new" };
  const screen = (TABS as readonly string[]).includes(head) ? (head as Tab) : "week";
  const day = new URLSearchParams(search).get("day");
  const id = parts[1] === "task" && parts[2] ? decode(parts[2]) : null;
  const form = parts[1] === "new" ? { id: null } : id ? { id } : null;
  return { screen, day: screen === "week" && isLocalDate(day) ? day : null, form };
}

export function formatRoute(route: Route): string {
  if (route.screen === "settings") return "/settings";
  if (route.screen === "who") return route.add ? "/who/new" : "/who";
  const form = route.form === null ? "" : route.form.id === null ? "/new" : `/task/${encodeURIComponent(route.form.id)}`;
  const day = route.screen === "week" && route.day ? `?day=${route.day}` : "";
  return `/${route.screen}${form}${day}`;
}

export function openForm(route: TabRoute, id: string | null): TabRoute {
  return { ...route, form: { id } };
}

export function closeForm(route: TabRoute): TabRoute {
  return { ...route, form: null };
}

// the picked day, or today when the url names none.
export function pickedDay(route: TabRoute, today: LocalDate): LocalDate {
  return route.day ?? today;
}

// picking today drops the param so the url stays clean.
export function withDay(route: TabRoute, day: LocalDate, today: LocalDate): TabRoute {
  return { ...route, day: day === today ? null : day };
}
