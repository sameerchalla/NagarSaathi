export interface AdminContractorRecord {
  id: string;
  business_name: string;
  license_number: string;
  status: string;
  trade_category_name: string;
  preferred_zones: string[];
  rejection_reason: string | null;
  created_at: string;
  approved_at: string | null;
}

export function formatAdminContractorsList(all: any[]): AdminContractorRecord[] {
  return (all || []).map((c: any) => ({
    id: c.id,
    business_name: c.business_name,
    license_number: c.license_number,
    status: c.status,
    trade_category_name: c.categories?.name || c.trade_category_name || "General Works",
    preferred_zones: c.preferred_zones || [],
    rejection_reason: c.rejection_reason ?? null,
    created_at: c.created_at,
    approved_at: c.approved_at ?? null,
  }));
}
