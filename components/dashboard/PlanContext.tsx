"use client";

import { createContext, useContext } from "react";

// The host's plan as the dashboard tools need it: how many properties it
// covers (profiles.property_limit), and a way to get to Billing to change it.
export type Plan = {
  propertyLimit: number;
  setPropertyLimit: (limit: number) => void;
  openBilling: () => void;
};

export const PlanContext = createContext<Plan | null>(null);

export function usePlan(): Plan {
  const plan = useContext(PlanContext);
  if (!plan) throw new Error("usePlan must be used inside the dashboard.");
  return plan;
}
