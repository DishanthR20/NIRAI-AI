export interface User {
  email: string;
  role: string;
  district: string;
}
export interface Work {
  id: string;
  name: string;
  category: string;
  cost: number;
  priority: number;
  quantity: number;
  unit: string;
}
export interface ProjectData {
  village: string;
  agency: string;
  date: string;
  fy: string;
  description: string;
  households: number | null;
  local_budget: number;
  items: Work[];
  milestones?: {
    milestone: string;
    approval_reference: string;
    expenditure: number;
    actual_households: number | null;
    note: string;
    created: string;
  }[];
}
export interface Rule {
  id: string;
  fund: string;
  state: string;
  category: string;
  version: number;
  ceiling: number;
  status: string;
  data: {
    clause: string;
    page: number;
    end: string;
    start: string;
    text: string;
    evidence?: string;
    authority: string;
  };
}
export interface Check {
  item: string;
  fund: string;
  status: string;
  rule: Rule;
  checks: { check: string; status: string; fact: string }[];
  ceiling: number;
}
export interface Line {
  id: string;
  name: string;
  cost: number;
  allocations: Record<string, number>;
  gap: number;
  pending: number;
}
export interface PlanData {
  mode: string;
  local_only: boolean;
  lines: Line[];
  total: number;
  covered: number;
  gap: number;
  pending: number;
  checks: Check[];
  solver: string;
  snapshot: { project: Project; rules: Rule[] };
}
export interface Plan {
  id: string;
  created: string;
  data: PlanData;
}
export interface Evidence {
  id: string;
  kind: string;
  filename: string;
  status: string;
  author: string;
  data: { reason?: string; reviewer?: string };
}
export interface Audit {
  id: string;
  actor: string;
  action: string;
  created: string;
  detail: Record<string, unknown>;
}
export interface Project {
  id: string;
  name: string;
  state: string;
  district: string;
  status: string;
  version: number;
  owner: string;
  updated: string;
  data: ProjectData;
  latest?: PlanData | null;
  evidence?: Evidence[];
  plans?: Plan[];
  history?: Audit[];
  rules?: Rule[];
}
