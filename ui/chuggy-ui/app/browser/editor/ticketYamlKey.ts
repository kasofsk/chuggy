export interface TicketYamlValue {
  readonly label: string;
  readonly detail?: string;
}

export interface TicketYamlKey {
  readonly key: string;
  readonly hint: string;
  readonly values: readonly TicketYamlValue[];
  readonly place?: "Stage" | "Workload" | "Finalization";
}
