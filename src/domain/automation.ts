/** What n8n hears about. Each one is a moment when somebody outside the chat may want to act. */
export const AUTOMATION_TYPES = ["person_needed", "lead_qualified", "visit_booked", "order_drafted", "lead_won"] as const;
export type AutomationType = (typeof AUTOMATION_TYPES)[number];

export const AUTOMATION_LABELS: Record<AutomationType, string> = {
  person_needed: "A person is needed",
  lead_qualified: "Lead qualified",
  visit_booked: "Visit booked",
  order_drafted: "Order drafted",
  lead_won: "Lead won",
};
