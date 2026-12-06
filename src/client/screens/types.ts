import type { LocalDate } from "../../shared/types";
import type { useStore } from "../store";

export type Snapshot = ReturnType<typeof useStore>;

// what every tab screen gets from the shell.
export interface ScreenProps {
  state: Snapshot;
  today: LocalDate;
  wide: boolean;
  selected: string | null;
  tap: (taskId: string) => void;
  open: (taskId: string) => void;
}
