from typing import List, Optional
from decimal import Decimal
from pydantic import BaseModel


class BranchSummaryItem(BaseModel):
    workshop_id: int
    workshop_name: str
    city: Optional[str] = None
    is_active: bool
    total_jobs: int
    completed_jobs: int
    active_jobs: int
    invoiced_revenue: Decimal
    procurement_spend: Decimal
    provisional_operational_balance: Decimal
    low_stock_count: int
    staff_count: int


class DashboardOverview(BaseModel):
    role: str
    total_workshops: int = 0
    total_customers: int = 0
    total_vehicles: int = 0
    total_appointments: int = 0
    pending_appointments: int = 0
    active_jobs: int = 0
    completed_jobs: int = 0
    ready_for_billing_jobs: int = 0
    low_stock_alerts: int = 0
    total_invoiced_revenue: Decimal = Decimal("0.00")
    total_procurement_spend: Decimal = Decimal("0.00")
    provisional_operational_balance: Decimal = Decimal("0.00")
    branch_comparison: List[BranchSummaryItem] = []
    recent_jobs: list = []
    recent_appointments: list = []
