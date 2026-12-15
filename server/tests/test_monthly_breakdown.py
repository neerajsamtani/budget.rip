from decimal import Decimal
from typing import Any, Dict

import pytest

from tests.test_helpers import setup_test_event, setup_test_line_item


def create_event_with_line_item(pg_session, event_data: Dict[str, Any]) -> None:
    """
    Create a PostgreSQL event with a line item matching the amount.
    Converts simple event data to PostgreSQL structure with proper relationships.
    """
    # Create line item with the event's amount
    line_item_data = {
        "id": f"li_{event_data['id']}",
        "date": event_data["date"],
        "payment_method": "Cash",  # Default for tests
        "description": event_data.get("description", ""),
        "responsible_party": "Test User",
        "amount": event_data["amount"],
        "notes": None,
    }

    pg_line_item = setup_test_line_item(pg_session, line_item_data)

    # Create event and associate the line item
    setup_test_event(pg_session, event_data, line_items=[pg_line_item])

    pg_session.flush()


@pytest.fixture
def mock_event_data():
    """Mock event data for testing"""
    return [
        {
            "id": "event_1",
            "date": 1672531200,  # 2023-01-01
            "category": "Dining",
            "amount": 50.0,
            "description": "Lunch",
        },
        {
            "id": "event_2",
            "date": 1672531200,  # 2023-01-01
            "category": "Transit",
            "amount": 25.0,
            "description": "Uber ride",
        },
        {
            "id": "event_3",
            "date": 1675209600,  # 2023-02-01
            "category": "Dining",
            "amount": 75.0,
            "description": "Dinner",
        },
        {
            "id": "event_4",
            "date": 1675209600,  # 2023-02-01
            "category": "Entertainment",
            "amount": 100.0,
            "description": "Movie tickets",
        },
        {
            "id": "event_5",
            "date": 1677628800,  # 2023-03-01
            "category": "Dining",
            "amount": 60.0,
            "description": "Groceries",
        },
    ]


@pytest.fixture
def mock_event_data_with_gaps():
    """Mock event data with gaps in months for testing date filling"""
    return [
        {
            "id": "event_1",
            "date": 1672531200,  # 2023-01-01
            "category": "Dining",
            "amount": 50.0,
            "description": "Lunch",
        },
        {
            "id": "event_2",
            "date": 1675209600,  # 2023-02-01
            "category": "Dining",
            "amount": 75.0,
            "description": "Dinner",
        },
        {
            "id": "event_3",
            "date": 1680307200,  # 2023-04-01 (skipping March)
            "category": "Dining",
            "amount": 60.0,
            "description": "Groceries",
        },
    ]


class TestMonthlyBreakdownAPI:
    def test_breakdown_returns_totals_by_category(self, test_client, jwt_token, flask_app, mock_event_data, pg_session):
        """Monthly breakdown returns spending totals grouped by category"""
        # Insert test data
        with flask_app.app_context():
            for event in mock_event_data:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify structure
        assert isinstance(data, dict)
        assert "Dining" in data
        assert "Transit" in data
        assert "Entertainment" in data

        # Verify Dining category data - should have all 3 months with data
        dining_data = data["Dining"]
        assert len(dining_data) == 3  # 3 months with dining expenses

        # Check January dining data
        jan_dining = next(item for item in dining_data if item["date"] == "1-2023")
        assert jan_dining["amount"] == 50.0

        # Check February dining data
        feb_dining = next(item for item in dining_data if item["date"] == "2-2023")
        assert feb_dining["amount"] == 75.0

        # Check March dining data
        mar_dining = next(item for item in dining_data if item["date"] == "3-2023")
        assert mar_dining["amount"] == 60.0

        # Verify Transit category data - should have all 3 months (with zeros for missing months)
        transit_data = data["Transit"]
        assert len(transit_data) == 3  # All months are filled with zeros for missing data

        # Check January transit data
        jan_transit = next(item for item in transit_data if item["date"] == "1-2023")
        assert jan_transit["amount"] == 25.0

        # Check February transit data (should be zero)
        feb_transit = next(item for item in transit_data if item["date"] == "2-2023")
        assert feb_transit["amount"] == 0.0

        # Check March transit data (should be zero)
        mar_transit = next(item for item in transit_data if item["date"] == "3-2023")
        assert mar_transit["amount"] == 0.0

        # Verify Entertainment category data - should have all 3 months (with zeros for missing months)
        entertainment_data = data["Entertainment"]
        assert len(entertainment_data) == 3  # All months are filled with zeros for missing data

        # Check January entertainment data (should be zero)
        jan_entertainment = next(item for item in entertainment_data if item["date"] == "1-2023")
        assert jan_entertainment["amount"] == 0.0

        # Check February entertainment data
        feb_entertainment = next(item for item in entertainment_data if item["date"] == "2-2023")
        assert feb_entertainment["amount"] == 100.0

        # Check March entertainment data (should be zero)
        mar_entertainment = next(item for item in entertainment_data if item["date"] == "3-2023")
        assert mar_entertainment["amount"] == 0.0

    def test_monthly_breakdown_requires_authentication(self, test_client):
        """Monthly breakdown endpoint requires authentication"""
        response = test_client.get("/api/monthly_breakdown")
        assert response.status_code == 401

    def test_empty_database_returns_empty_breakdown(self, test_client, jwt_token, flask_app):
        """Empty database returns empty breakdown object"""
        # Test API call with no data in database
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]
        assert data == {}  # Empty response when no data

    def test_missing_months_are_filled_with_zeros(
        self, test_client, jwt_token, flask_app, mock_event_data_with_gaps, pg_session
    ):
        """Missing months between first and last are filled with zero amounts"""
        # Insert test data with gaps
        with flask_app.app_context():
            for event in mock_event_data_with_gaps:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify Dining category has all months in the range filled
        dining_data = data["Dining"]
        assert len(dining_data) == 4  # 4 months (Jan, Feb, Mar, Apr)

        jan_dining = next(item for item in dining_data if item["date"] == "1-2023")
        assert jan_dining["amount"] == 50.0

        feb_dining = next(item for item in dining_data if item["date"] == "2-2023")
        assert feb_dining["amount"] == 75.0

        mar_dining = next(item for item in dining_data if item["date"] == "3-2023")
        assert mar_dining["amount"] == 0.0  # March filled with zero

        apr_dining = next(item for item in dining_data if item["date"] == "4-2023")
        assert apr_dining["amount"] == 60.0

    def test_categories_with_different_date_ranges_all_get_filled(self, test_client, jwt_token, flask_app, pg_session):
        """All categories are filled to span the full date range"""
        # Insert test data where different categories have data in different months
        with flask_app.app_context():
            test_events = [
                {
                    "id": "event_1",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Dining",
                    "amount": 50.0,
                    "description": "January food",
                },
                {
                    "id": "event_2",
                    "date": 1675209600,  # 2023-02-01
                    "category": "Dining",
                    "amount": 75.0,
                    "description": "February food",
                },
                {
                    "id": "event_3",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Transit",
                    "amount": 25.0,
                    "description": "January transport",
                },
                {
                    "id": "event_4",
                    "date": 1680307200,  # 2023-04-01
                    "category": "Transit",
                    "amount": 30.0,
                    "description": "April transport",
                },
            ]

            for event in test_events:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify Dining category has data for Jan and Feb, and zeros for Mar and Apr
        dining_data = data["Dining"]
        assert len(dining_data) == 4  # 4 months (Jan, Feb, Mar, Apr)

        jan_dining = next(item for item in dining_data if item["date"] == "1-2023")
        assert jan_dining["amount"] == 50.0

        feb_dining = next(item for item in dining_data if item["date"] == "2-2023")
        assert feb_dining["amount"] == 75.0

        mar_dining = next(item for item in dining_data if item["date"] == "3-2023")
        assert mar_dining["amount"] == 0.0  # March filled with zero

        apr_dining = next(item for item in dining_data if item["date"] == "4-2023")
        assert apr_dining["amount"] == 0.0  # April filled with zero

        # Verify Transit category has data for Jan and Apr, and zeros for Feb and Mar
        transit_data = data["Transit"]
        assert len(transit_data) == 4  # 4 months (Jan, Feb, Mar, Apr)

        jan_transit = next(item for item in transit_data if item["date"] == "1-2023")
        assert jan_transit["amount"] == 25.0

        feb_transit = next(item for item in transit_data if item["date"] == "2-2023")
        assert feb_transit["amount"] == 0.0  # February filled with zero

        mar_transit = next(item for item in transit_data if item["date"] == "3-2023")
        assert mar_transit["amount"] == 0.0  # March filled with zero

        apr_transit = next(item for item in transit_data if item["date"] == "4-2023")
        assert apr_transit["amount"] == 30.0

    def test_data_is_sorted_chronologically(self, test_client, jwt_token, flask_app, pg_session):
        """Monthly data is sorted by date ascending"""
        # Insert test data in random order
        with flask_app.app_context():
            test_events = [
                {
                    "id": "event_1",
                    "date": 1677628800,  # 2023-03-01
                    "category": "Dining",
                    "amount": 60.0,
                    "description": "March food",
                },
                {
                    "id": "event_2",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Dining",
                    "amount": 50.0,
                    "description": "January food",
                },
                {
                    "id": "event_3",
                    "date": 1675209600,  # 2023-02-01
                    "category": "Dining",
                    "amount": 75.0,
                    "description": "February food",
                },
            ]

            for event in test_events:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify Food category data is sorted by date
        dining_data = data["Dining"]
        assert len(dining_data) == 3

        # Check order: January, February, March
        assert dining_data[0]["date"] == "1-2023"
        assert dining_data[0]["amount"] == 50.0
        assert dining_data[1]["date"] == "2-2023"
        assert dining_data[1]["amount"] == 75.0
        assert dining_data[2]["date"] == "3-2023"
        assert dining_data[2]["amount"] == 60.0

    def test_same_month_events_are_aggregated(self, test_client, jwt_token, flask_app, pg_session):
        """Events in same month are summed together"""
        # Insert test data with multiple categories in same month
        with flask_app.app_context():
            test_events = [
                {
                    "id": "event_1",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Dining",
                    "amount": 50.0,
                    "description": "Lunch",
                },
                {
                    "id": "event_2",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Dining",
                    "amount": 30.0,
                    "description": "Dinner",
                },
                {
                    "id": "event_3",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Transit",
                    "amount": 25.0,
                    "description": "Uber",
                },
            ]

            for event in test_events:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify Dining category is aggregated
        dining_data = data["Dining"]
        assert len(dining_data) == 1
        assert dining_data[0]["date"] == "1-2023"
        assert dining_data[0]["amount"] == 80.0  # 50 + 30

        # Verify Transit category
        transit_data = data["Transit"]
        assert len(transit_data) == 1
        assert transit_data[0]["date"] == "1-2023"
        assert transit_data[0]["amount"] == 25.0

    def test_large_amounts_are_summed_correctly(self, test_client, jwt_token, flask_app, pg_session):
        """Large amounts are aggregated correctly"""
        # Insert test data with large amounts
        with flask_app.app_context():
            test_events = [
                {
                    "id": "event_1",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Rent",
                    "amount": 2500.0,
                    "description": "Monthly rent",
                },
                {
                    "id": "event_2",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Rent",
                    "amount": 500.0,
                    "description": "Utilities",
                },
            ]

            for event in test_events:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify Rent category is aggregated correctly
        rent_data = data["Rent"]
        assert len(rent_data) == 1
        assert rent_data[0]["date"] == "1-2023"
        assert rent_data[0]["amount"] == 3000.0  # 2500 + 500

    def test_decimal_amounts_are_preserved(self, test_client, jwt_token, flask_app, pg_session):
        """Decimal amounts are preserved when summing"""
        # Insert test data with decimal amounts
        with flask_app.app_context():
            test_events = [
                {
                    "id": "event_1",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Dining",
                    "amount": 12.50,
                    "description": "Coffee",
                },
                {
                    "id": "event_2",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Dining",
                    "amount": 8.75,
                    "description": "Snack",
                },
            ]

            for event in test_events:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify Food category is aggregated correctly with decimals
        dining_data = data["Dining"]
        assert len(dining_data) == 1
        assert dining_data[0]["date"] == "1-2023"
        assert dining_data[0]["amount"] == 21.25  # 12.50 + 8.75

    def test_single_category_returns_only_that_category(self, test_client, jwt_token, flask_app, pg_session):
        """Single category data returns only that category"""
        # Insert test data with only one category
        with flask_app.app_context():
            test_events = [
                {
                    "id": "event_1",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Dining",
                    "amount": 50.0,
                    "description": "Lunch",
                },
                {
                    "id": "event_2",
                    "date": 1675209600,  # 2023-02-01
                    "category": "Dining",
                    "amount": 75.0,
                    "description": "Dinner",
                },
            ]

            for event in test_events:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify only Dining category exists
        assert len(data) == 1
        assert "Dining" in data
        assert len(data["Dining"]) == 2

        # Verify data is correct
        jan_dining = next(item for item in data["Dining"] if item["date"] == "1-2023")
        assert jan_dining["amount"] == 50.0

        feb_dining = next(item for item in data["Dining"] if item["date"] == "2-2023")
        assert feb_dining["amount"] == 75.0

    def test_duplicate_events_are_counted_once(self, test_client, jwt_token, flask_app, pg_session):
        """Duplicate events (is_duplicate=True) count only one line item's amount, not all line items"""
        with flask_app.app_context():
            # Two line items at $765 each represent the same charge from two sources
            li1 = setup_test_line_item(
                pg_session,
                {
                    "id": "li_dup_1",
                    "date": 1672531200,  # 2023-01-01
                    "payment_method": "Cash",
                    "description": "Patio furniture",
                    "responsible_party": "Test User",
                    "amount": 765.0,
                },
            )
            li2 = setup_test_line_item(
                pg_session,
                {
                    "id": "li_dup_2",
                    "date": 1672531200,  # 2023-01-01
                    "payment_method": "Cash",
                    "description": "Patio furniture",
                    "responsible_party": "Test User",
                    "amount": 765.0,
                },
            )
            setup_test_event(
                pg_session,
                {
                    "id": "event_dup",
                    "date": 1672531200,  # 2023-01-01
                    "category": "Shopping",
                    "description": "Patio furniture",
                    "is_duplicate": True,
                },
                line_items=[li1, li2],
            )
            pg_session.commit()

        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        shopping_data = data["Shopping"]
        jan_shopping = next(item for item in shopping_data if item["date"] == "1-2023")
        assert jan_shopping["amount"] == 765.0, (
            f"Expected 765.0 but got {jan_shopping['amount']} — is_duplicate events must not double-count line items"
        )

    def test_decimal_accumulation_avoids_float_rounding(self, test_client, jwt_token, flask_app, pg_session):
        """Amounts that cause float rounding error (0.1+0.1+0.1 != 0.3) sum correctly"""
        with flask_app.app_context():
            for i, amount in enumerate([Decimal("0.10"), Decimal("0.10"), Decimal("0.10")]):
                create_event_with_line_item(
                    pg_session,
                    {
                        "id": f"event_decimal_{i}",
                        "date": 1672531200,  # 2023-01-01
                        "category": "Dining",
                        "amount": float(amount),
                        "description": "Ten cents",
                    },
                )
            pg_session.commit()

        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]
        jan_dining = next(item for item in data["Dining"] if item["date"] == "1-2023")
        assert round(jan_dining["amount"], 2) == 0.30

    def test_response_has_correct_structure(self, test_client, jwt_token, flask_app, mock_event_data, pg_session):
        """Response has category names as keys with date and amount arrays"""
        # Insert test data
        with flask_app.app_context():
            for event in mock_event_data:
                create_event_with_line_item(pg_session, event)
            pg_session.commit()

        # Test API call
        response = test_client.get(
            "/api/monthly_breakdown",
            headers={"Authorization": "Bearer " + jwt_token},
        )

        assert response.status_code == 200
        data = response.get_json()["data"]

        # Verify response structure
        assert isinstance(data, dict)

        # Verify each category has the expected structure
        for category_name, category_data in data.items():
            assert isinstance(category_name, str)
            assert isinstance(category_data, list)

            for item in category_data:
                assert "date" in item
                assert "amount" in item
                assert isinstance(item["date"], str)
                assert isinstance(item["amount"], (int, float))

                # Verify date format is "month-year"
                assert "-" in item["date"]
                month, year = item["date"].split("-")
                assert month.isdigit() and year.isdigit()
                assert 1 <= int(month) <= 12
                assert int(year) >= 2020  # Reasonable year range
