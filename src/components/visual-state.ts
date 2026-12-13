import { createContext, useContext, useState } from "react";
import type { ChatMessage } from "@/lib/types";

type State = Record<string, number>;
export type VisualStore = {
  values?: ChatMessage["visuals"];
  save: (slot: string, value: import("@/lib/dil/expressions").Inputs) => void;
};
export const VisualContext = createContext<VisualStore | undefined>(undefined);

export function useCardState(slot: string): [State, (value: State) => void] {
  const store = useContext(VisualContext);
  const [local, setLocal] = useState<State>({});
  if (!store) return [local, setLocal];
  return [
    (store.values?.[slot] ?? {}) as State,
    (value) => store.save(slot, value),
  ];
}
