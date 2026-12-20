from datetime import datetime, timedelta

from custom_components.energiaxxi.binary_sensor import EnergiaxxiCheapHourBinarySensor

from tests.test_sensor import TZ, _FakePriceCoordinator


def _sensor(prices_by_dt, hours):
    sensor = EnergiaxxiCheapHourBinarySensor.__new__(EnergiaxxiCheapHourBinarySensor)
    sensor.coordinator = _FakePriceCoordinator(prices_by_dt)
    sensor._hours = hours
    return sensor


def _midnight():
    return datetime.now(TZ).replace(hour=0, minute=0, second=0, microsecond=0)


def _now_rank_prices(rank):
    """Today's prices where the current hour is the `rank`-th cheapest (1-based)."""
    now = datetime.now(TZ).replace(minute=0, second=0, microsecond=0)
    hours = sorted({_midnight() + timedelta(hours=h) for h in range(24)} | {now})
    others = [dt for dt in hours if dt != now]
    prices = {dt: 0.10 + i * 0.01 for i, dt in enumerate(others[: rank - 1])}
    prices[now] = 0.10 + (rank - 1) * 0.01
    prices.update({dt: 0.50 + i * 0.01 for i, dt in enumerate(others[rank - 1 :])})
    return prices


def test_on_when_current_hour_is_among_cheapest():
    sensor = _sensor(_now_rank_prices(3), hours=3)
    assert sensor.is_on is True
    assert sensor.extra_state_attributes["rank"] == 3


def test_off_when_current_hour_is_outside_cheapest():
    sensor = _sensor(_now_rank_prices(4), hours=3)
    assert sensor.is_on is False
    assert sensor.extra_state_attributes["rank"] == 4


def test_hours_attribute_is_chronological_and_today_only():
    midnight = _midnight()
    prices = {midnight + timedelta(hours=h): 0.30 - h * 0.01 for h in range(24)}
    prices[midnight - timedelta(hours=1)] = 0.0  # yesterday, ignored
    attrs = _sensor(prices, hours=2).extra_state_attributes

    assert attrs["cheap_hours"] == 2
    assert attrs["hours"] == [
        (midnight + timedelta(hours=22)).isoformat(),
        (midnight + timedelta(hours=23)).isoformat(),
    ]


def test_ties_keep_the_earlier_hour():
    midnight = _midnight()
    prices = {midnight + timedelta(hours=h): 0.20 for h in range(24)}
    attrs = _sensor(prices, hours=1).extra_state_attributes
    assert attrs["hours"] == [midnight.isoformat()]


def test_unknown_without_data():
    sensor = _sensor({}, hours=6)
    assert sensor.is_on is None
    assert sensor.extra_state_attributes == {}
