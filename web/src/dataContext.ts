import { createContext, useContext } from "react";
import type { Dataset } from "./data";

export const DataContext = createContext<Dataset | null>(null);

export function useDataset(): Dataset {
  const dataset = useContext(DataContext);
  if (!dataset) throw new Error("useDataset must be used inside DataProvider");
  return dataset;
}
