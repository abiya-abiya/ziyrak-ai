from django.urls import path, re_path

from . import views

# market codes may hold a colon (auto:...); suffix routes come before the bare code
urlpatterns = [
    path("overview", views.OverviewView.as_view()),
    path("stats", views.StatsView.as_view()),
    path("scan", views.ScanView.as_view()),
    path("simulate", views.SimulateView.as_view()),
    path("sellers/<int:seller_id>", views.SellerView.as_view()),
    path("signals/<int:signal_id>/review", views.SignalReviewView.as_view()),
    path("signals/<int:signal_id>/laws", views.SignalLawsView.as_view()),
    re_path(r"^markets/(?P<code>[^/]+)/affiliations$", views.MarketAffiliationsView.as_view()),
    re_path(r"^markets/(?P<code>[^/]+)/memo\.docx$", views.MemoView.as_view()),
    re_path(r"^markets/(?P<code>[^/]+)/summary$", views.MarketSummaryView.as_view()),
    re_path(r"^markets/(?P<code>[^/]+)$", views.MarketView.as_view()),
]
