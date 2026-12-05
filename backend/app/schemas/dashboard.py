from typing import List, Optional
from decimal import Decimal
from pydantic import BaseModel, Field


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


class StockSignalItem(BaseModel):
    item_id: int
    item_name: str
    workshop_name: str
    quantity_on_hand: int
    reorder_threshold: int
    avg_daily_usage: Optional[float] = None
    estimated_days_remaining: Optional[int] = None
    estimated_days_min: Optional[int] = None
    estimated_days_max: Optional[int] = None
    lead_time_days: int = 5
    evidence_status: str  # "sufficient" | "insufficient_evidence"
    recommendation: str


class ForecastHistoryPoint(BaseModel):
    label: str
    sales: Decimal


class SalesForecastSummary(BaseModel):
    horizon_days: int = 14
    forecast_start_date: Optional[str] = None
    forecast_end_date: Optional[str] = None
    recent_period_sales: Decimal
    projected_next_period_sales: Decimal
    naive_baseline_sales: Decimal = Decimal("0.00")
    baseline_method: str
    validation_mae: Optional[Decimal] = None
    naive_validation_mae: Optional[Decimal] = None
    validation_smape_pct: Optional[float] = None
    history_points: List[ForecastHistoryPoint] = []
    is_low_data: bool
    warning: Optional[str] = None


class BranchAnalyticsDetail(BaseModel):
    workshop_id: int
    workshop_name: str
    city: Optional[str] = None
    is_active: bool
    staff_count: int
    vehicles_received: int
    jobs_opened: int
    jobs_completed: int
    vehicles_released: int
    cancellations: int
    invoiced_sales: Decimal
    discounts_given: Decimal
    procurement_spend: Decimal
    provisional_operational_balance: Decimal
    low_stock_count: int
    is_low_data: bool = False


class OwnerAnalyticsResponse(BaseModel):
    period: str
    period_label: str
    service_category: str = "all"
    total_branches: int
    active_branches: int
    total_staff: int
    vehicles_received: int
    jobs_opened: int
    jobs_completed: int
    vehicles_released: int
    new_customers: int
    returning_customers: int
    repeat_vehicles: int
    repeat_customers: int
    invoiced_sales: Decimal
    discounts_given: Decimal
    cancellations: int
    procurement_spend: Decimal
    provisional_operational_balance: Decimal
    balance_disclaimer: str
    branches: List[BranchAnalyticsDetail] = []
    sales_forecast: SalesForecastSummary
    stock_signals: List[StockSignalItem] = []


class AssistantQueryRequest(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    workshop_id: Optional[int] = None


class AssistantQueryResponse(BaseModel):
    supported: bool
    intent: str
    answer: str
    metrics: Optional[dict] = None
    suggestions: List[str] = []
