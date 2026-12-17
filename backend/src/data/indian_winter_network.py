"""Reference dataset for Indian winter fog rail corridors, stations, trains, and scenarios."""

from __future__ import annotations

from typing import Any

STATIONS: dict[str, dict[str, Any]] = {
    "NDLS": {
        "code": "NDLS",
        "name": "New Delhi",
        "city": "Delhi",
        "fog_zone": "severe",
        "default_fog_severity": 0.78,
        "platforms": 16,
        "base_transfer_min": 10,
        "fob_penalty_min": 9,
        "concourse_groups": {
            "1": 0, "2": 0, "3": 1, "4": 1, "5": 1, "6": 2, "7": 2, "8": 2,
            "9": 3, "10": 3, "11": 3, "12": 4, "13": 4, "14": 4, "15": 5, "16": 5,
        },
        "coordinates": [28.6429, 77.2191],
    },
    "CNB": {
        "code": "CNB",
        "name": "Kanpur Central",
        "city": "Kanpur",
        "fog_zone": "severe",
        "default_fog_severity": 0.85,
        "platforms": 10,
        "base_transfer_min": 8,
        "fob_penalty_min": 8,
        "concourse_groups": {
            "1": 0, "2": 1, "3": 1, "4": 2, "5": 2, "6": 3, "7": 3, "8": 4, "9": 4, "10": 5,
        },
        "coordinates": [26.4539, 80.3512],
    },
    "PRYJ": {
        "code": "PRYJ",
        "name": "Prayagraj Jn",
        "city": "Prayagraj",
        "fog_zone": "high",
        "default_fog_severity": 0.72,
        "platforms": 10,
        "base_transfer_min": 8,
        "fob_penalty_min": 7,
        "concourse_groups": {
            "1": 0, "2": 0, "3": 1, "4": 1, "5": 2, "6": 2, "7": 3, "8": 3, "9": 4, "10": 4,
        },
        "coordinates": [25.4461, 81.8256],
    },
    "DDU": {
        "code": "DDU",
        "name": "Pt. Deen Dayal Upadhyaya Jn",
        "city": "Mughalsarai",
        "fog_zone": "severe",
        "default_fog_severity": 0.82,
        "platforms": 8,
        "base_transfer_min": 7,
        "fob_penalty_min": 7,
        "concourse_groups": {
            "1": 0, "2": 0, "3": 1, "4": 1, "5": 2, "6": 2, "7": 3, "8": 3,
        },
        "coordinates": [25.2804, 83.1194],
    },
    "PNBE": {
        "code": "PNBE",
        "name": "Patna Jn",
        "city": "Patna",
        "fog_zone": "high",
        "default_fog_severity": 0.74,
        "platforms": 10,
        "base_transfer_min": 8,
        "fob_penalty_min": 8,
        "concourse_groups": {
            "1": 0, "2": 1, "3": 1, "4": 2, "5": 2, "6": 3, "7": 3, "8": 4, "9": 4, "10": 5,
        },
        "coordinates": [25.6030, 85.1376],
    },
    "HWH": {
        "code": "HWH",
        "name": "Howrah Jn",
        "city": "Kolkata",
        "fog_zone": "moderate",
        "default_fog_severity": 0.45,
        "platforms": 23,
        "base_transfer_min": 11,
        "fob_penalty_min": 8,
        "concourse_groups": {str(i): (i - 1) // 3 for i in range(1, 24)},
        "coordinates": [22.5839, 88.3426],
    },
    "ASR": {
        "code": "ASR",
        "name": "Amritsar Jn",
        "city": "Amritsar",
        "fog_zone": "severe",
        "default_fog_severity": 0.84,
        "platforms": 7,
        "base_transfer_min": 6,
        "fob_penalty_min": 6,
        "concourse_groups": {str(i): (i - 1) // 2 for i in range(1, 8)},
        "coordinates": [31.6331, 74.8673],
    },
    "UMB": {
        "code": "UMB",
        "name": "Ambala Cantt Jn",
        "city": "Ambala",
        "fog_zone": "severe",
        "default_fog_severity": 0.86,
        "platforms": 7,
        "base_transfer_min": 7,
        "fob_penalty_min": 7,
        "concourse_groups": {str(i): (i - 1) // 2 for i in range(1, 8)},
        "coordinates": [30.3385, 76.8266],
    },
    "LKO": {
        "code": "LKO",
        "name": "Lucknow Charbagh NR",
        "city": "Lucknow",
        "fog_zone": "severe",
        "default_fog_severity": 0.80,
        "platforms": 9,
        "base_transfer_min": 8,
        "fob_penalty_min": 7,
        "concourse_groups": {str(i): (i - 1) // 2 for i in range(1, 10)},
        "coordinates": [26.8317, 80.9218],
    },
    "BSB": {
        "code": "BSB",
        "name": "Varanasi Jn",
        "city": "Varanasi",
        "fog_zone": "high",
        "default_fog_severity": 0.76,
        "platforms": 9,
        "base_transfer_min": 8,
        "fob_penalty_min": 7,
        "concourse_groups": {str(i): (i - 1) // 2 for i in range(1, 10)},
        "coordinates": [25.3278, 82.9866],
    },
    "AGC": {
        "code": "AGC",
        "name": "Agra Cantt",
        "city": "Agra",
        "fog_zone": "high",
        "default_fog_severity": 0.75,
        "platforms": 6,
        "base_transfer_min": 7,
        "fob_penalty_min": 6,
        "concourse_groups": {str(i): (i - 1) // 2 for i in range(1, 7)},
        "coordinates": [27.1585, 77.9896],
    },
    "BPL": {
        "code": "BPL",
        "name": "Bhopal Jn",
        "city": "Bhopal",
        "fog_zone": "low",
        "default_fog_severity": 0.30,
        "platforms": 6,
        "base_transfer_min": 7,
        "fob_penalty_min": 6,
        "concourse_groups": {str(i): (i - 1) // 2 for i in range(1, 7)},
        "coordinates": [23.2683, 77.4133],
    },
}

# Realistic winter schedule catalog of connecting and primary trains.
# Times are represented as minutes from midnight of trip start day (can exceed 1440 for Day+1).
TRAIN_SERVICES: list[dict[str, Any]] = [
    # Leg 1 candidates: NDLS -> CNB / LKO / PRYJ / AGC
    {
        "train_number": "12302",
        "train_name": "Howrah Rajdhani Express",
        "origin": "NDLS",
        "destination": "CNB",
        "scheduled_dep_min": 1010,  # 16:50 Day 0
        "scheduled_arr_min": 1300,  # 21:40 Day 0
        "default_platform": "3",
        "corridor": "NDLS-CNB",
        "fog_reliability": 0.62,
        "train_class": "Rajdhani",
    },
    {
        "train_number": "12004",
        "train_name": "Lucknow Swarna Shatabdi",
        "origin": "NDLS",
        "destination": "CNB",
        "scheduled_dep_min": 370,   # 06:10 Day 0
        "scheduled_arr_min": 680,   # 11:20 Day 0
        "default_platform": "1",
        "corridor": "NDLS-CNB",
        "fog_reliability": 0.71,
        "train_class": "Shatabdi",
    },
    {
        "train_number": "12420",
        "train_name": "Gomti Express",
        "origin": "NDLS",
        "destination": "LKO",
        "scheduled_dep_min": 745,   # 12:25 Day 0
        "scheduled_arr_min": 1290,  # 21:30 Day 0
        "default_platform": "7",
        "corridor": "NDLS-LKO",
        "fog_reliability": 0.52,
        "train_class": "Superfast",
    },
    {
        "train_number": "12014",
        "train_name": "Amritsar Shatabdi Express",
        "origin": "ASR",
        "destination": "UMB",
        "scheduled_dep_min": 295,   # 04:55 Day 0
        "scheduled_arr_min": 490,   # 08:10 Day 0
        "default_platform": "2",
        "corridor": "ASR-UMB",
        "fog_reliability": 0.68,
        "train_class": "Shatabdi",
    },
    {
        "train_number": "12926",
        "train_name": "Paschim Express",
        "origin": "ASR",
        "destination": "NDLS",
        "scheduled_dep_min": 450,   # 07:30 Day 0
        "scheduled_arr_min": 990,   # 16:30 Day 0
        "default_platform": "5",
        "corridor": "ASR-NDLS",
        "fog_reliability": 0.55,
        "train_class": "Superfast",
    },
    {
        "train_number": "12002",
        "train_name": "Rani Kamalapati Shatabdi",
        "origin": "NDLS",
        "destination": "AGC",
        "scheduled_dep_min": 360,   # 06:00 Day 0
        "scheduled_arr_min": 478,   # 07:58 Day 0
        "default_platform": "1",
        "corridor": "NDLS-AGC",
        "fog_reliability": 0.74,
        "train_class": "Shatabdi",
    },
    # Leg 2 & Fallback services from CNB -> PRYJ / DDU / PNBE / HWH / BSB
    {
        "train_number": "12310",
        "train_name": "Rajendra Nagar Tejas Rajdhani",
        "origin": "CNB",
        "destination": "PNBE",
        "scheduled_dep_min": 1355,  # 22:35 Day 0 (55 min after 12302 arrives)
        "scheduled_arr_min": 1730,  # 04:50 Day 1
        "default_platform": "6",
        "corridor": "CNB-PNBE",
        "fog_reliability": 0.66,
        "train_class": "Rajdhani",
        "duration_min": 375,
        "seat_hint": "2A / 3A available",
    },
    {
        "train_number": "12424",
        "train_name": "Dibrugarh Rajdhani Express",
        "origin": "CNB",
        "destination": "PNBE",
        "scheduled_dep_min": 1390,  # 23:10 Day 0
        "scheduled_arr_min": 1765,
        "default_platform": "4",
        "corridor": "CNB-PNBE",
        "fog_reliability": 0.70,
        "train_class": "Rajdhani",
        "duration_min": 375,
        "seat_hint": "3A RAC / PQWL",
    },
    {
        "train_number": "12368",
        "train_name": "Vikramshila Express",
        "origin": "CNB",
        "destination": "PNBE",
        "scheduled_dep_min": 1455,  # 00:15 Day 1
        "scheduled_arr_min": 1885,
        "default_platform": "8",
        "corridor": "CNB-PNBE",
        "fog_reliability": 0.58,
        "train_class": "Superfast",
        "duration_min": 430,
        "seat_hint": "SL / 3E available",
    },
    {
        "train_number": "12394",
        "train_name": "Sampoorna Kranti Express",
        "origin": "CNB",
        "destination": "PNBE",
        "scheduled_dep_min": 1530,  # 01:30 Day 1
        "scheduled_arr_min": 1935,
        "default_platform": "2",
        "corridor": "CNB-PNBE",
        "fog_reliability": 0.64,
        "train_class": "Superfast",
        "duration_min": 405,
        "seat_hint": "3A / SL Tatkal open",
    },
    {
        "train_number": "22436",
        "train_name": "Varanasi Vande Bharat",
        "origin": "CNB",
        "destination": "BSB",
        "scheduled_dep_min": 715,   # 11:55 Day 0 (connects from 12004)
        "scheduled_arr_min": 920,
        "default_platform": "2",
        "corridor": "CNB-BSB",
        "fog_reliability": 0.79,
        "train_class": "Vande Bharat",
        "duration_min": 205,
        "seat_hint": "CC available",
    },
    {
        "train_number": "12562",
        "train_name": "Swatantrata Senani Express",
        "origin": "CNB",
        "destination": "BSB",
        "scheduled_dep_min": 785,   # 13:05 Day 0
        "scheduled_arr_min": 1030,
        "default_platform": "7",
        "corridor": "CNB-BSB",
        "fog_reliability": 0.54,
        "train_class": "Superfast",
        "duration_min": 245,
        "seat_hint": "3A / SL available",
    },
    {
        "train_number": "15004",
        "train_name": "Chauri Chaura Express",
        "origin": "CNB",
        "destination": "BSB",
        "scheduled_dep_min": 870,   # 14:30 Day 0
        "scheduled_arr_min": 1150,
        "default_platform": "5",
        "corridor": "CNB-BSB",
        "fog_reliability": 0.50,
        "train_class": "Express",
        "duration_min": 280,
        "seat_hint": "2S / SL available",
    },
    # Leg 2 & Fallbacks from UMB -> NDLS
    {
        "train_number": "12046",
        "train_name": "Chandigarh-NDLS Shatabdi",
        "origin": "UMB",
        "destination": "NDLS",
        "scheduled_dep_min": 525,   # 08:45 Day 0 (35 min after 12014)
        "scheduled_arr_min": 680,
        "default_platform": "5",
        "corridor": "UMB-NDLS",
        "fog_reliability": 0.72,
        "train_class": "Shatabdi",
        "duration_min": 155,
        "seat_hint": "CC available",
    },
    {
        "train_number": "12058",
        "train_name": "Una Himachal Jan Shatabdi",
        "origin": "UMB",
        "destination": "NDLS",
        "scheduled_dep_min": 570,   # 09:30 Day 0
        "scheduled_arr_min": 745,
        "default_platform": "3",
        "corridor": "UMB-NDLS",
        "fog_reliability": 0.67,
        "train_class": "Jan Shatabdi",
        "duration_min": 175,
        "seat_hint": "2S / CC available",
    },
    {
        "train_number": "12450",
        "train_name": "Goa Sampark Kranti",
        "origin": "UMB",
        "destination": "NDLS",
        "scheduled_dep_min": 630,   # 10:30 Day 0
        "scheduled_arr_min": 810,
        "default_platform": "1",
        "corridor": "UMB-NDLS",
        "fog_reliability": 0.60,
        "train_class": "Superfast",
        "duration_min": 180,
        "seat_hint": "SL / 3A available",
    },
    # Leg 2 & Fallbacks from LKO -> BSB
    {
        "train_number": "14204",
        "train_name": "Lucknow-Varanasi Intercity",
        "origin": "LKO",
        "destination": "BSB",
        "scheduled_dep_min": 1335,  # 22:15 Day 0
        "scheduled_arr_min": 1650,
        "default_platform": "2",
        "corridor": "LKO-BSB",
        "fog_reliability": 0.61,
        "train_class": "Intercity",
        "duration_min": 315,
        "seat_hint": "CC / 2S available",
    },
    {
        "train_number": "13006",
        "train_name": "Amritsar-Howrah Mail",
        "origin": "LKO",
        "destination": "BSB",
        "scheduled_dep_min": 1410,  # 23:30 Day 0
        "scheduled_arr_min": 1745,
        "default_platform": "6",
        "corridor": "LKO-BSB",
        "fog_reliability": 0.56,
        "train_class": "Mail",
        "duration_min": 335,
        "seat_hint": "SL / 3A available",
    },
    {
        "train_number": "14220",
        "train_name": "Varanasi Morning Express",
        "origin": "LKO",
        "destination": "BSB",
        "scheduled_dep_min": 1500,  # 01:00 Day 1
        "scheduled_arr_min": 1840,
        "default_platform": "4",
        "corridor": "LKO-BSB",
        "fog_reliability": 0.69,
        "train_class": "Express",
        "duration_min": 340,
        "seat_hint": "2S / SL available",
    },
    # Leg 2 & Fallbacks from AGC -> BPL
    {
        "train_number": "20172",
        "train_name": "Rani Kamalapati Vande Bharat",
        "origin": "AGC",
        "destination": "BPL",
        "scheduled_dep_min": 515,   # 08:35 Day 0
        "scheduled_arr_min": 845,
        "default_platform": "3",
        "corridor": "AGC-BPL",
        "fog_reliability": 0.84,
        "train_class": "Vande Bharat",
        "duration_min": 330,
        "seat_hint": "CC / EC available",
    },
    {
        "train_number": "12156",
        "train_name": "Shaan-e-Bhopal Express",
        "origin": "AGC",
        "destination": "BPL",
        "scheduled_dep_min": 585,   # 09:45 Day 0
        "scheduled_arr_min": 965,
        "default_platform": "1",
        "corridor": "AGC-BPL",
        "fog_reliability": 0.78,
        "train_class": "Superfast",
        "duration_min": 380,
        "seat_hint": "3A / SL available",
    },
]

DEMO_SCENARIOS: list[dict[str, Any]] = [
    {
        "scenario_id": "kanpur-fog-blackout",
        "title": "Dense Fog Blackout at Kanpur (12302 → 12310)",
        "subtitle": "Patchy 46-min GPS blackout on Howrah Rajdhani + cross-concourse FOB hop at CNB",
        "trip": {
            "passenger_name": "Aarav Sharma",
            "origin": "NDLS",
            "junction": "CNB",
            "destination": "PNBE",
            "mobility_profile": "heavy_luggage",
            "leg1": {
                "train_number": "12302",
                "train_name": "Howrah Rajdhani Express",
                "scheduled_dep_min": 1010,
                "scheduled_arr_min": 1300,
                "arrival_platform": "2",
            },
            "leg2": {
                "train_number": "12310",
                "train_name": "Rajendra Nagar Tejas Rajdhani",
                "scheduled_dep_min": 1355,
                "scheduled_arr_min": 1730,
                "departure_platform": "6",
            },
        },
        "telemetry": {
            "leg1": {
                "reported_delay_min": 24,
                "minutes_since_update": 46,
                "fog_severity": 0.88,
                "signal_quality": "patchy",
                "last_station": "Tundla Jn (TDL)",
            },
            "leg2": {
                "reported_delay_min": 6,
                "minutes_since_update": 12,
                "fog_severity": 0.72,
                "signal_quality": "good",
                "last_station": "Kanpur Originating Yard",
            },
        },
    },
    {
        "scenario_id": "ambala-tight-hop",
        "title": "Tight 35-Min Ambala Transfer (12014 → 12046)",
        "subtitle": "Amritsar Shatabdi creeping through Punjab morning fog; elderly passenger transfer",
        "trip": {
            "passenger_name": "Harpreet Kaur",
            "origin": "ASR",
            "junction": "UMB",
            "destination": "NDLS",
            "mobility_profile": "elderly_assisted",
            "leg1": {
                "train_number": "12014",
                "train_name": "Amritsar Shatabdi Express",
                "scheduled_dep_min": 295,
                "scheduled_arr_min": 490,
                "arrival_platform": "1",
            },
            "leg2": {
                "train_number": "12046",
                "train_name": "Chandigarh-NDLS Shatabdi",
                "scheduled_dep_min": 525,
                "scheduled_arr_min": 680,
                "departure_platform": "5",
            },
        },
        "telemetry": {
            "leg1": {
                "reported_delay_min": 12,
                "minutes_since_update": 28,
                "fog_severity": 0.86,
                "signal_quality": "patchy",
                "last_station": "Ludhiana Jn (LDH)",
            },
            "leg2": {
                "reported_delay_min": 5,
                "minutes_since_update": 7,
                "fog_severity": 0.65,
                "signal_quality": "good",
                "last_station": "Chandigarh (CDG)",
            },
        },
    },
    {
        "scenario_id": "safe-both-delayed",
        "title": "False-Alarm Prevention: Both Trains Delayed (12004 → 22436)",
        "subtitle": "Leg 1 is 25m late, but Leg 2 Vande Bharat is also delayed 20m — hysteresis prevents panic",
        "trip": {
            "passenger_name": "Meera Nair",
            "origin": "NDLS",
            "junction": "CNB",
            "destination": "BSB",
            "mobility_profile": "standard",
            "leg1": {
                "train_number": "12004",
                "train_name": "Lucknow Swarna Shatabdi",
                "scheduled_dep_min": 370,
                "scheduled_arr_min": 680,
                "arrival_platform": "1",
            },
            "leg2": {
                "train_number": "22436",
                "train_name": "Varanasi Vande Bharat",
                "scheduled_dep_min": 715,
                "scheduled_arr_min": 920,
                "departure_platform": "2",
            },
        },
        "telemetry": {
            "leg1": {
                "reported_delay_min": 22,
                "minutes_since_update": 6,
                "fog_severity": 0.55,
                "signal_quality": "good",
                "last_station": "Etawah Jn (ETW)",
            },
            "leg2": {
                "reported_delay_min": 20,
                "minutes_since_update": 5,
                "fog_severity": 0.50,
                "signal_quality": "good",
                "last_station": "Kanpur Yard",
            },
        },
    },
]


def get_station(code: str) -> dict[str, Any]:
    """Return station metadata with safe fallback for unknown station codes."""
    upper = (code or "").strip().upper()
    if upper in STATIONS:
        return STATIONS[upper]
    return {
        "code": upper or "JCT",
        "name": f"{upper or 'Junction'} Station",
        "city": upper or "India",
        "fog_zone": "moderate",
        "default_fog_severity": 0.55,
        "platforms": 6,
        "base_transfer_min": 8,
        "fob_penalty_min": 6,
        "concourse_groups": {"1": 0, "2": 0, "3": 1, "4": 1, "5": 2, "6": 2},
        "coordinates": [26.8, 80.9],
    }


def format_minutes_ist(total_min: float) -> str:
    """Format minutes-from-midnight into HH:MM (+Nd) string."""
    rounded = int(round(total_min))
    day_offset = rounded // 1440
    clock_min = rounded % 1440
    hours = clock_min // 60
    mins = clock_min % 60
    suffix = f" (+{day_offset}d)" if day_offset > 0 else ""
    return f"{hours:02d}:{mins:02d}{suffix}"
